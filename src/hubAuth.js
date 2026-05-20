import { signInWithEmailAndPassword } from "firebase/auth";
import { hubAuth } from "./firebaseHub";

export const signInToHub = async () => {
  try {
    await signInWithEmailAndPassword(
      hubAuth,
      import.meta.env.VITE_HUB_BANK_EMAIL,
      import.meta.env.VITE_HUB_BANK_PASSWORD
    );
    console.log("[HUB AUTH] Signed in successfully");
  } catch (err) {
    console.warn("[HUB AUTH] Failed:", err.message);
  }
};