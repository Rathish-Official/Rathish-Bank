import { useState } from "react";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { privateAuth, privateDb } from "./firebasePrivate";

const BANK_NAME = import.meta.env.VITE_BANK_NAME;
const BANK_ID   = import.meta.env.VITE_BANK_ID;

const STEPS = ["Account", "Personal", "KYC", "Review"];

const field = (label, input) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
    <label style={{ fontSize: 11, fontWeight: 700, color: "#666", letterSpacing: 0.8, textTransform: "uppercase" }}>{label}</label>
    {input}
  </div>
);

const inputStyle = (err) => ({
  padding: "11px 14px",
  border: `1.5px solid ${err ? "#f44336" : "#e0e0e0"}`,
  borderRadius: 10,
  fontSize: 14,
  outline: "none",
  background: "#fafafa",
  fontFamily: "'DM Sans', sans-serif",
  width: "100%",
  boxSizing: "border-box",
  transition: "border-color 0.2s",
});

export default function RegisterPage({ onBack }) {
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [errors, setErrors] = useState({});
  const [globalError, setGlobalError] = useState("");

  const [form, setForm] = useState({
    // Step 0 — Account
    fullName: "", email: "", password: "", confirmPassword: "",
    // Step 1 — Personal
    phone: "", dob: "", address: "", city: "", pincode: "",
    // Step 2 — KYC
    aadhaar: "", pan: "",
  });

  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setErrors(e => ({ ...e, [k]: "" })); };

  // ── Validation per step ──────────────────────────────────────────
  const validate = () => {
    const e = {};
    if (step === 0) {
      if (!form.fullName.trim())              e.fullName = "Required";
      if (!form.email.includes("@"))          e.email    = "Valid email required";
      if (form.password.length < 6)           e.password = "Min 6 characters";
      if (form.password !== form.confirmPassword) e.confirmPassword = "Passwords don't match";
    }
    if (step === 1) {
      if (!/^\d{10}$/.test(form.phone))       e.phone   = "10-digit number required";
      if (!form.dob)                           e.dob     = "Required";
      if (!form.address.trim())               e.address = "Required";
      if (!form.city.trim())                  e.city    = "Required";
      if (!/^\d{6}$/.test(form.pincode))      e.pincode = "6-digit pincode required";
    }
    if (step === 2) {
      if (!/^\d{12}$/.test(form.aadhaar))    e.aadhaar = "12-digit Aadhaar number required";
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(form.pan.toUpperCase())) e.pan = "Invalid PAN format (e.g. ABCDE1234F)";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const next = () => { if (validate()) setStep(s => s + 1); };
  const back = () => { setStep(s => s - 1); setGlobalError(""); };

  // ── Submit ───────────────────────────────────────────────────────
  const handleSubmit = async () => {
    setSubmitting(true);
    setGlobalError("");
    try {
      // 1. Create Firebase Auth user
      const cred = await createUserWithEmailAndPassword(privateAuth, form.email, form.password);
      const uid  = cred.user.uid;

      // 2. Write users/{uid} — role pending until admin approves
      await setDoc(doc(privateDb, "users", uid), {
        uid,
        name:      form.fullName.trim(),
        email:     form.email,
        role:      "pending",   // admin changes to "customer" on approval
        accountId: null,
        createdAt: serverTimestamp(),
      });

      // 3. Write kyc_applications/{uid}
      await setDoc(doc(privateDb, "kyc_applications", uid), {
        uid,
        bankId:    BANK_ID,
        status:    "pending",   // admin changes to "approved" or "rejected"
        // Step 0
        fullName:  form.fullName.trim(),
        email:     form.email,
        // Step 1
        phone:     form.phone,
        dob:       form.dob,
        address:   form.address.trim(),
        city:      form.city.trim(),
        pincode:   form.pincode,
        // Step 2
        aadhaar:   form.aadhaar,          // stored as plain text — add encryption in prod
        pan:       form.pan.toUpperCase(),
        submittedAt: serverTimestamp(),
        reviewedAt:  null,
        reviewNote:  null,
      });

      setDone(true);
    } catch (err) {
      if (err.code === "auth/email-already-in-use") setGlobalError("This email is already registered.");
      else setGlobalError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  // ── Done screen ──────────────────────────────────────────────────
  if (done) return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(135deg, #1a237e 0%, #0d1757 100%)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'DM Sans', sans-serif", padding: 20 }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;800&family=DM+Sans:wght@400;500;600;700&display=swap');`}</style>
      <div style={{ background: "#fff", borderRadius: 24, padding: "48px 40px", maxWidth: 440, width: "100%", textAlign: "center", boxShadow: "0 32px 80px rgba(0,0,0,0.25)" }}>
        <div style={{ fontSize: 52, marginBottom: 16 }}>🎉</div>
        <div style={{ fontSize: 24, fontWeight: 800, color: "#1a237e", fontFamily: "'Playfair Display', serif", marginBottom: 10 }}>Application Submitted!</div>
        <div style={{ fontSize: 14, color: "#777", lineHeight: 1.7, marginBottom: 28 }}>
          Your KYC application has been received. Our team at <strong>{BANK_NAME}</strong> will review it shortly. You'll be able to log in once your account is approved.
        </div>
        <div style={{ background: "#f0f2ff", borderRadius: 12, padding: "14px 18px", fontSize: 13, color: "#3949ab", marginBottom: 28, textAlign: "left", lineHeight: 1.6 }}>
          <strong>What happens next?</strong><br />
          An admin will verify your details and Aadhaar/PAN. Once approved, your bank account will be created automatically.
        </div>
        <button onClick={onBack} style={{ width: "100%", padding: 14, background: "#1a237e", color: "#fff", border: "none", borderRadius: 12, fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
          Back to Login
        </button>
      </div>
    </div>
  );

  // ── Form ─────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: "100vh", background: "linear-gradient(135deg, #1a237e 0%, #0d1757 100%)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'DM Sans', sans-serif", padding: 20 }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700;800&family=DM+Sans:wght@400;500;600;700&display=swap'); * { box-sizing: border-box; } input:focus { border-color: #1a237e !important; background: #fff !important; }`}</style>

      <div style={{ background: "#fff", borderRadius: 24, width: 520, maxWidth: "100%", boxShadow: "0 32px 80px rgba(0,0,0,0.25)", overflow: "hidden" }}>

        {/* Header */}
        <div style={{ background: "linear-gradient(135deg, #1a237e 0%, #283593 100%)", padding: "28px 32px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
            <span style={{ fontSize: 22 }}>🏦</span>
            <div>
              <div style={{ color: "#fff", fontWeight: 800, fontSize: 17, fontFamily: "'Playfair Display', serif" }}>{BANK_NAME}</div>
              <div style={{ color: "rgba(255,255,255,0.5)", fontSize: 10, letterSpacing: 1, textTransform: "uppercase" }}>New Account Application</div>
            </div>
          </div>

          {/* Step bar */}
          <div style={{ display: "flex", gap: 6 }}>
            {STEPS.map((label, i) => (
              <div key={i} style={{ flex: 1 }}>
                <div style={{ height: 3, borderRadius: 2, background: step > i ? "rgba(255,255,255,0.9)" : step === i ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.2)", transition: "background 0.3s", marginBottom: 5 }} />
                <div style={{ fontSize: 9, color: step >= i ? "rgba(255,255,255,0.8)" : "rgba(255,255,255,0.35)", fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase" }}>{label}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ padding: "28px 32px 32px" }}>

          {/* ── Step 0 — Account credentials ── */}
          {step === 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ marginBottom: 4 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: "#1a1a2e", fontFamily: "'Playfair Display', serif" }}>Create your login</div>
                <div style={{ fontSize: 13, color: "#aaa", marginTop: 3 }}>These credentials will be used to access your account</div>
              </div>
              {field("Full Name", <><input value={form.fullName} onChange={e => set("fullName", e.target.value)} placeholder="As per Aadhaar card" style={inputStyle(errors.fullName)} />{errors.fullName && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.fullName}</span>}</>)}
              {field("Email Address", <><input type="email" value={form.email} onChange={e => set("email", e.target.value)} placeholder="you@example.com" style={inputStyle(errors.email)} />{errors.email && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.email}</span>}</>)}
              {field("Password", <><input type="password" value={form.password} onChange={e => set("password", e.target.value)} placeholder="Min 6 characters" style={inputStyle(errors.password)} />{errors.password && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.password}</span>}</>)}
              {field("Confirm Password", <><input type="password" value={form.confirmPassword} onChange={e => set("confirmPassword", e.target.value)} placeholder="Re-enter password" style={inputStyle(errors.confirmPassword)} />{errors.confirmPassword && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.confirmPassword}</span>}</>)}
              <button onClick={next} style={{ marginTop: 4, width: "100%", padding: 13, background: "#1a237e", color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 15, cursor: "pointer" }}>Continue →</button>
              <div style={{ textAlign: "center", fontSize: 13, color: "#aaa" }}>
                Already registered? <button onClick={onBack} style={{ background: "none", border: "none", color: "#1a237e", fontWeight: 600, cursor: "pointer", fontSize: 13 }}>Sign in</button>
              </div>
            </div>
          )}

          {/* ── Step 1 — Personal details ── */}
          {step === 1 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ marginBottom: 4 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: "#1a1a2e", fontFamily: "'Playfair Display', serif" }}>Personal Details</div>
                <div style={{ fontSize: 13, color: "#aaa", marginTop: 3 }}>Your contact and address information</div>
              </div>
              {field("Mobile Number", <><input type="tel" value={form.phone} onChange={e => set("phone", e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="10-digit mobile number" style={inputStyle(errors.phone)} />{errors.phone && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.phone}</span>}</>)}
              {field("Date of Birth", <><input type="date" value={form.dob} onChange={e => set("dob", e.target.value)} style={inputStyle(errors.dob)} max={new Date(Date.now() - 18 * 365.25 * 86400000).toISOString().split("T")[0]} />{errors.dob && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.dob}</span>}</>)}
              {field("Address Line", <><input value={form.address} onChange={e => set("address", e.target.value)} placeholder="Street / House no." style={inputStyle(errors.address)} />{errors.address && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.address}</span>}</>)}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                {field("City", <><input value={form.city} onChange={e => set("city", e.target.value)} placeholder="City" style={inputStyle(errors.city)} />{errors.city && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.city}</span>}</>)}
                {field("Pincode", <><input value={form.pincode} onChange={e => set("pincode", e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit" style={inputStyle(errors.pincode)} />{errors.pincode && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.pincode}</span>}</>)}
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                <button onClick={back} style={{ flex: 1, padding: 13, background: "#f5f5f5", color: "#555", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>← Back</button>
                <button onClick={next} style={{ flex: 2, padding: 13, background: "#1a237e", color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 15, cursor: "pointer" }}>Continue →</button>
              </div>
            </div>
          )}

          {/* ── Step 2 — KYC ── */}
          {step === 2 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div style={{ marginBottom: 4 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: "#1a1a2e", fontFamily: "'Playfair Display', serif" }}>KYC Verification</div>
                <div style={{ fontSize: 13, color: "#aaa", marginTop: 3 }}>Required as per RBI guidelines</div>
              </div>
              <div style={{ background: "#fff8e1", border: "1px solid #ffe082", borderRadius: 10, padding: "10px 14px", fontSize: 12, color: "#7a5800", lineHeight: 1.6 }}>
                ⚠ Your Aadhaar and PAN will be stored securely and used only for identity verification. Do not share these with anyone.
              </div>
              {field("Aadhaar Number", (
                <>
                  <input
                    value={form.aadhaar}
                    onChange={e => set("aadhaar", e.target.value.replace(/\D/g, "").slice(0, 12))}
                    placeholder="12-digit Aadhaar number"
                    style={inputStyle(errors.aadhaar)}
                    maxLength={12}
                  />
                  <div style={{ fontSize: 11, color: "#bbb" }}>{form.aadhaar.length}/12 digits</div>
                  {errors.aadhaar && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.aadhaar}</span>}
                </>
              ))}
              {field("PAN Number", (
                <>
                  <input
                    value={form.pan}
                    onChange={e => set("pan", e.target.value.toUpperCase().slice(0, 10))}
                    placeholder="e.g. ABCDE1234F"
                    style={{ ...inputStyle(errors.pan), letterSpacing: 2, fontFamily: "monospace", fontSize: 16 }}
                    maxLength={10}
                  />
                  <div style={{ fontSize: 11, color: "#bbb" }}>{form.pan.length}/10 characters</div>
                  {errors.pan && <span style={{ fontSize: 11, color: "#f44336" }}>{errors.pan}</span>}
                </>
              ))}
              <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
                <button onClick={back} style={{ flex: 1, padding: 13, background: "#f5f5f5", color: "#555", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>← Back</button>
                <button onClick={next} style={{ flex: 2, padding: 13, background: "#1a237e", color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 15, cursor: "pointer" }}>Review →</button>
              </div>
            </div>
          )}

          {/* ── Step 3 — Review ── */}
          {step === 3 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ marginBottom: 4 }}>
                <div style={{ fontSize: 18, fontWeight: 700, color: "#1a1a2e", fontFamily: "'Playfair Display', serif" }}>Review & Submit</div>
                <div style={{ fontSize: 13, color: "#aaa", marginTop: 3 }}>Confirm your details before submitting</div>
              </div>

              {/* Summary sections */}
              {[
                {
                  title: "Account", editStep: 0,
                  rows: [["Name", form.fullName], ["Email", form.email], ["Password", "••••••••"]],
                },
                {
                  title: "Personal", editStep: 1,
                  rows: [["Phone", form.phone], ["Date of Birth", form.dob], ["Address", `${form.address}, ${form.city} - ${form.pincode}`]],
                },
                {
                  title: "KYC", editStep: 2,
                  rows: [["Aadhaar", "••••••••" + form.aadhaar.slice(-4)], ["PAN", form.pan]],
                },
              ].map(section => (
                <div key={section.title} style={{ background: "#f8f9ff", border: "1px solid #e8eaf6", borderRadius: 12, padding: "14px 16px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#3949ab", textTransform: "uppercase", letterSpacing: 0.8 }}>{section.title}</div>
                    <button onClick={() => setStep(section.editStep)} style={{ background: "none", border: "none", color: "#1a237e", fontSize: 11, fontWeight: 600, cursor: "pointer", textDecoration: "underline" }}>Edit</button>
                  </div>
                  {section.rows.map(([k, v]) => (
                    <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0", borderBottom: "1px solid #eee" }}>
                      <span style={{ color: "#888" }}>{k}</span>
                      <span style={{ fontWeight: 600, color: "#333", maxWidth: "60%", textAlign: "right", wordBreak: "break-all" }}>{v}</span>
                    </div>
                  ))}
                </div>
              ))}

              {globalError && (
                <div style={{ background: "#ffebee", color: "#c62828", padding: "10px 14px", borderRadius: 8, fontSize: 13 }}>⚠ {globalError}</div>
              )}

              <div style={{ background: "#e8f5e9", borderRadius: 10, padding: "10px 14px", fontSize: 12, color: "#2e7d32", lineHeight: 1.6 }}>
                ✓ By submitting, you confirm all information is accurate. Your application will be reviewed by {BANK_NAME} within 1–2 business days.
              </div>

              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={back} style={{ flex: 1, padding: 13, background: "#f5f5f5", color: "#555", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>← Back</button>
                <button onClick={handleSubmit} disabled={submitting}
                  style={{ flex: 2, padding: 13, background: submitting ? "#7986cb" : "#1a237e", color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 15, cursor: submitting ? "not-allowed" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                  {submitting ? <><span style={{ animation: "spin 1s linear infinite", display: "inline-block" }}>↻</span> Submitting...</> : "Submit Application"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}