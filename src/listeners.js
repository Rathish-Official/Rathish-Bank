import { collection, query, where, onSnapshot, doc, getDocs,
         getDoc, updateDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { hubDb } from "./firebaseHub";
import { privateDb } from "./firebasePrivate";

const BANK_ID = import.meta.env.VITE_BANK_ID;

export const startIncomingListener = (onSuccess, onError) => {
  const q = query(
    collection(hubDb, "interbank_transfers"),
    where("toBankId", "==", BANK_ID),
    where("status", "==", "pending")          // ✅ FIX: only listen to pending — avoids re-processing on startup
  );

  return onSnapshot(q, async (snapshot) => {
    for (const change of snapshot.docChanges()) {
      if (change.type !== "added" && change.type !== "modified") continue;
      const transfer = { id: change.doc.id, ...change.doc.data() };
      await processIncoming(transfer, onSuccess).catch(err => onError?.(transfer, err));
    }
  });
};

const processIncoming = async (transfer, onSuccess) => {
  // ✅ FIX: safely resolve transferId regardless of what field name the sender used
  const transferId  = transfer.transferId ?? transfer.transactionId ?? transfer.id;
  const { fromBankId, amount } = transfer;

  // ✅ FIX: the account number could be in toAccountNumber OR toAccountId
  const accountNumber = transfer.toAccountNumber ?? transfer.toAccountId;

  const hubRef   = doc(hubDb,     "interbank_transfers", transferId);
  const localRef = doc(privateDb, "transactions",        transferId);

  // Find the local account by account number
  const snap = await getDocs(
    query(collection(privateDb, "accounts"), where("accountNumber", "==", accountNumber))
  );

  if (snap.empty) {
    console.error(`[Incoming] Account not found for number: ${accountNumber}`);
    await updateDoc(hubRef, {
      status:        "failed",
      failureReason: `Account ${accountNumber} not found in ${BANK_ID}`,
      completedAt:   serverTimestamp(),
    });
    return;
  }

  const accountDoc = snap.docs[0];
  const toRef      = doc(privateDb, "accounts", accountDoc.id);

  try {
    await runTransaction(privateDb, async (txn) => {
      const toSnap    = await txn.get(toRef);
      const localSnap = await txn.get(localRef);

      if (localSnap.exists()) throw new Error("DUPLICATE");  // already processed
      if (!toSnap.exists())   throw new Error("Account document missing.");

      const currentBalance = toSnap.data().balance ?? 0;

      txn.update(toRef, {
        balance:   currentBalance + amount,   // amount is in paise
        updatedAt: serverTimestamp(),
      });

      txn.set(localRef, {
        transactionId: transferId,
        direction:     "credit",
        fromBankId,
        toBankId:      BANK_ID,
        toAccountId:   accountDoc.id,
        amount,
        currency:      "INR",
        status:        "completed",
        mode:          transfer.mode ?? "imps",
        createdAt:     serverTimestamp(),
        completedAt:   serverTimestamp(),
      });
    });

    // ✅ Mark completed on hub AFTER local transaction succeeds
    await updateDoc(hubRef, { status: "completed", completedAt: serverTimestamp() });
    onSuccess?.({ ...transfer, transferId });

  } catch (err) {
    if (err.message === "DUPLICATE") {
      console.log(`[Incoming] Skipping duplicate: ${transferId}`);
      return;
    }
    console.error(`[Incoming] Failed: ${transferId}`, err);
    await updateDoc(hubRef, {
      status:        "failed",
      failureReason: err.message,
      completedAt:   serverTimestamp(),
    });
  }
};

export const startStatusListener = (onStatusChange) => {
  const q = query(
    collection(hubDb, "interbank_transfers"),
    where("fromBankId", "==", BANK_ID)
  );

  return onSnapshot(q, async (snapshot) => {
    for (const change of snapshot.docChanges()) {
      if (change.type !== "added" && change.type !== "modified") continue;
      const transfer = { id: change.doc.id, ...change.doc.data() };
      if (transfer.status === "pending") continue;

      // ✅ FIX: same transferId safety here too
      const transferId = transfer.transferId ?? transfer.transactionId ?? transfer.id;
      const localRef   = doc(privateDb, "transactions", transferId);
      const localSnap  = await getDoc(localRef);

      if (localSnap.exists() && localSnap.data().direction === "debit") {
        await updateDoc(localRef, {
          status:        transfer.status,
          completedAt:   serverTimestamp(),
          failureReason: transfer.failureReason ?? null,
        });
        onStatusChange?.(transfer);
      }
    }
  });
};

