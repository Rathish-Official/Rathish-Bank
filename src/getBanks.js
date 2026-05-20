import { collection, getDocs } from "firebase/firestore";
import { hubDb } from "./firebaseHub";

export const fetchNetworkBanks = async () => {
  const snapshot = await getDocs(collection(hubDb, "banks"));
  return snapshot.docs.map(doc => doc.data());
};