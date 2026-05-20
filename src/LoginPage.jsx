import { useState } from "react";
import { loginUser } from "./auth";
import { signInToHub } from "./hubAuth";

const BANK_NAME = import.meta.env.VITE_BANK_NAME;
const BANK_ID   = import.meta.env.VITE_BANK_ID;

export default function LoginPage({ onLogin, onRegister }) {
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState("");

  const handleLogin = async () => {
    if (!email || !password) { setError("Please enter your email and password."); return; }
    setLoading(true);
    setError("");
    try {
      const user = await loginUser(email, password);

      // Block pending users from logging in
      if (user.role === "pending") {
        setError("Your application is under review. You'll be notified once approved.");
        setLoading(false);
        return;
      }

      await signInToHub();
      onLogin(user);
    } catch (err) {
      if (err.code === "auth/invalid-credential" || err.code === "auth/wrong-password" || err.code === "auth/user-not-found") {
        setError("Invalid email or password.");
      } else {
        setError(err.message);
      }
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => { if (e.key === "Enter") handleLogin(); };

  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(135deg, #1a237e 0%, #0d1757 100%)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'DM Sans', 'Segoe UI', sans-serif", padding: 20 }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;800&family=DM+Sans:wght@400;500;600;700&display=swap');
        * { box-sizing: border-box; }
        input:focus { border-color: #1a237e !important; background: #fff !important; outline: none; }
        button:active { transform: scale(0.98); }
      `}</style>

      <div style={{ width: "100%", maxWidth: 420 }}>

        {/* Logo */}
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ fontSize: 44, marginBottom: 12 }}>🏦</div>
          <div style={{ color: "#fff", fontSize: 28, fontWeight: 800, fontFamily: "'Playfair Display', serif" }}></div>
          <div style={{ color: "rgba(255,255,255,0.45)", fontSize: 12, letterSpacing: 2, textTransform: "uppercase", marginTop: 4 }}>{BANK_NAME}</div>
        </div>

        {/* Card */}
        <div style={{ background: "#fff", borderRadius: 24, padding: "36px 36px 28px", boxShadow: "0 32px 80px rgba(0,0,0,0.3)" }}>
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#1a1a2e", fontFamily: "'Playfair Display', serif", marginBottom: 4 }}>Welcome back</div>
            <div style={{ fontSize: 13, color: "#aaa" }}>Sign in to your {BANK_NAME} account</div>
          </div>

          {/* Email */}
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: "#666", letterSpacing: 0.8, textTransform: "uppercase", display: "block", marginBottom: 7 }}>Email Address</label>
            <input
              type="email" value={email} onChange={e => { setEmail(e.target.value); setError(""); }}
              onKeyDown={handleKeyDown} placeholder="you@example.com"
              style={{ width: "100%", padding: "12px 14px", border: "1.5px solid #e0e0e0", borderRadius: 10, fontSize: 14, background: "#fafafa", fontFamily: "'DM Sans', sans-serif", transition: "border-color 0.2s" }}
            />
          </div>

          {/* Password */}
          <div style={{ marginBottom: 20 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: "#666", letterSpacing: 0.8, textTransform: "uppercase", display: "block", marginBottom: 7 }}>Password</label>
            <input
              type="password" value={password} onChange={e => { setPassword(e.target.value); setError(""); }}
              onKeyDown={handleKeyDown} placeholder="Your password"
              style={{ width: "100%", padding: "12px 14px", border: "1.5px solid #e0e0e0", borderRadius: 10, fontSize: 14, background: "#fafafa", fontFamily: "'DM Sans', sans-serif", transition: "border-color 0.2s" }}
            />
          </div>

          {/* Error */}
          {error && (
            <div style={{ background: "#ffebee", color: "#c62828", padding: "10px 14px", borderRadius: 8, fontSize: 13, marginBottom: 16, display: "flex", alignItems: "flex-start", gap: 8 }}>
              <span style={{ flexShrink: 0 }}>⚠</span> {error}
            </div>
          )}

          {/* Login button */}
          <button onClick={handleLogin} disabled={loading}
            style={{ width: "100%", padding: "13px", background: loading ? "#7986cb" : "#1a237e", color: "#fff", border: "none", borderRadius: 10, fontSize: 15, fontWeight: 700, cursor: loading ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, transition: "background 0.2s", marginBottom: 16 }}>
            {loading ? <><span style={{ animation: "spin 1s linear infinite", display: "inline-block" }}>↻</span> Signing in...</> : "Sign In →"}
          </button>

          {/* Divider */}
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
            <div style={{ flex: 1, height: 1, background: "#eee" }} />
            <div style={{ fontSize: 11, color: "#ccc", fontWeight: 600 }}>NEW TO {BANK_NAME.toUpperCase()}?</div>
            <div style={{ flex: 1, height: 1, background: "#eee" }} />
          </div>

          {/* Register button */}
          <button onClick={onRegister}
            style={{ width: "100%", padding: "12px", background: "#f5f5f5", color: "#1a237e", border: "1.5px solid #e8eaf6", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer", transition: "all 0.2s" }}
            onMouseEnter={e => { e.currentTarget.style.background = "#e8eaf6"; }}
            onMouseLeave={e => { e.currentTarget.style.background = "#f5f5f5"; }}>
            Open an Account →
          </button>
        </div>

        {/* Footer */}
        <div style={{ textAlign: "center", marginTop: 20, color: "rgba(255,255,255,0.3)", fontSize: 11, letterSpacing: 0.5 }}>
          Rathish Bank · {BANK_ID} · Secured
        </div>
      </div>

      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}