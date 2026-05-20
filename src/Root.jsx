import { useState, useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { privateAuth, privateDb } from "./firebasePrivate";
import { logoutUser } from "./auth";
import LoginPage from "./LoginPage";
import RegisterPage from "./RegisterPage";
import BMSBankingApp from "./App";

export default function Root() {
  const [user, setUser]             = useState(null);
  const [checking, setChecking]     = useState(true);
  const [showRegister, setShowRegister] = useState(false);

  // Restore session if already logged in
  useEffect(() => {
    const unsub = onAuthStateChanged(privateAuth, async (firebaseUser) => {
      if (firebaseUser) {
        const snap = await getDoc(doc(privateDb, "users", firebaseUser.uid));
        if (snap.exists()) {
          const data = snap.data();
          // Only restore session for approved roles (admin or customer)
          // "pending" users are not allowed in yet
          if (data.role === "admin" || data.role === "customer") {
            setUser({
              uid:       firebaseUser.uid,
              email:     firebaseUser.email,
              name:      data.name ?? firebaseUser.email,
              role:      data.role,
              accountId: data.accountId ?? null,
            });
          }
          // If role is "pending", fall through to login page with a message
        }
      }
      setChecking(false);
    });
    return unsub;
  }, []);

  if (checking) {
    return (
      <div style={{ minHeight: "100vh", background: "#1a237e", display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16 }}>
        <div style={{ fontSize: 36 }}>🏦</div>
        <div style={{ color: "#fff", fontSize: 16, opacity: 0.7 }}>Loading...</div>
      </div>
    );
  }

  if (showRegister) {
    return <RegisterPage onBack={() => setShowRegister(false)} />;
  }

  if (!user) {
    return <LoginPage onLogin={setUser} onRegister={() => setShowRegister(true)} />;
  }

  return (
    <BMSBankingApp
      user={user}
      onLogout={() => { logoutUser(); setUser(null); }}
    />
  );
}