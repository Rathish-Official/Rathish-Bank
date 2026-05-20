import { doc, collection, runTransaction, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { privateDb } from "./firebasePrivate";
import { hubDb } from "./firebaseHub";

const BANK_ID = import.meta.env.VITE_BANK_ID;

export const initiateInterbankTransfer = async ({ fromAccountId, toAccountId, toBankId, amountPaise, mode }) => {
  const transferRef = doc(collection(privateDb, "transactions"));
  const transferId  = transferRef.id;
  const fromRef     = doc(privateDb, "accounts", fromAccountId);

  // Phase 1 — deduct balance in your private DB
  await runTransaction(privateDb, async (txn) => {
    const fromSnap = await txn.get(fromRef);
    if (!fromSnap.exists())                    throw new Error("Account not found.");
    if (fromSnap.data().balance < amountPaise) throw new Error("Insufficient balance.");

    txn.update(fromRef, { balance: fromSnap.data().balance - amountPaise, updatedAt: serverTimestamp() });
    txn.set(transferRef, {
      transactionId: transferId, direction: "debit",
      fromAccountId, toAccountId, fromBankId: BANK_ID, toBankId,
      amount: amountPaise, currency: "INR", status: "pending", mode,
      createdAt: serverTimestamp(),
    });
  });

  // Phase 2 — write to hub
  try {
    await setDoc(doc(hubDb, "interbank_transfers", transferId), {
      transferId, fromBankId: BANK_ID, toBankId,
      fromAccountId, toAccountId,
      amount: amountPaise, currency: "INR", mode,
      status: "pending", createdAt: serverTimestamp(),
      completedAt: null, failureReason: null,
    });
  } catch (err) {
    await updateDoc(transferRef, { status: "failed", failureReason: "Hub write failed: " + err.message });
    throw new Error("Transfer failed. Contact support.");
  }

  return transferId;
};