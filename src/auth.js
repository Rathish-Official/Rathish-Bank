import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { privateAuth, privateDb } from "./firebasePrivate";

export const loginUser = async (email, password) => {
  const cred     = await signInWithEmailAndPassword(privateAuth, email, password);
  const userSnap = await getDoc(doc(privateDb, "users", cred.user.uid));

  if (!userSnap.exists()) throw new Error("User profile not found in Firestore.");

  const userData = userSnap.data();
  if (!userData.role) throw new Error("User has no role assigned.");

  return {
    uid:       cred.user.uid,
    email:     cred.user.email,
    name:      userData.name ?? email,
    role:      userData.role,       // "admin" or "customer"
    accountId: userData.accountId ?? null,
  };
};

export const logoutUser = () => signOut(privateAuth);