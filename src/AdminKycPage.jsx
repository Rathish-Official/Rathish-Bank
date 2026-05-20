import { useState, useEffect } from "react";
import {
  collection, onSnapshot, query, where,
  doc, updateDoc, setDoc, serverTimestamp, getDoc,
} from "firebase/firestore";
import { privateDb } from "./firebasePrivate";
import { hubDb } from "./firebaseHub";
import {  increment } from "firebase/firestore";

const BANK_ID   = import.meta.env.VITE_BANK_ID;
const IFSC_CODE = import.meta.env.VITE_IFSC_CODE;
const BANK_NAME = import.meta.env.VITE_BANK_NAME;

// ── Helpers ──────────────────────────────────────────────────────────
const formatDate = (ts) => {
  if (!ts) return "—";
  const d = ts?.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const handleFundAccount = async (accountId, amountRupees) => {
  const amountPaise = Math.round(parseFloat(amountRupees) * 100);
  await updateDoc(doc(privateDb, "accounts", accountId), {
    balance:   increment(amountPaise),  // Firestore atomic increment
    updatedAt: serverTimestamp(),
  });
};

// Generate a random 10-digit account number using IFSC prefix
const generateAccountNumber = () => {
  const prefix = IFSC_CODE.replace(/\D/g, "").slice(0, 4) || "0001";
  const random = Math.floor(Math.random() * 1_000_000).toString().padStart(6, "0");
  return prefix + random;
};

const INITIAL_BALANCE_PAISE = 0; // ₹0 opening balance

// ── Status pill ──────────────────────────────────────────────────────
const StatusPill = ({ status }) => {
  const map = {
    pending:  { bg: "#fff8e1", color: "#f57f17", dot: "#ffc107", label: "Pending Review" },
    approved: { bg: "#e8f5e9", color: "#2e7d32", dot: "#4caf50", label: "Approved" },
    rejected: { bg: "#ffebee", color: "#c62828", dot: "#f44336", label: "Rejected" },
  };
  const s = map[status] || map.pending;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, background: s.bg, color: s.color, padding: "4px 12px", borderRadius: 20, fontSize: 12, fontWeight: 700 }}>
      <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.dot }} />
      {s.label}
    </span>
  );
};

// ── Detail drawer ────────────────────────────────────────────────────
const KycDrawer = ({ app, onClose, onApprove, onReject, processing }) => {
  const [rejectNote, setRejectNote] = useState("");
  const [showRejectInput, setShowRejectInput] = useState(false);

  const rows = [
    ["Full Name",    app.fullName],
    ["Email",        app.email],
    ["Phone",        app.phone],
    ["Date of Birth", app.dob],
    ["Address",      `${app.address}, ${app.city} - ${app.pincode}`],
    ["Aadhaar",      "••••••••" + (app.aadhaar?.slice(-4) ?? "????")],
    ["PAN",          app.pan],
    ["Bank ID",      app.bankId],
    ["Submitted",    formatDate(app.submittedAt)],
  ];

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", justifyContent: "flex-end", backdropFilter: "blur(3px)" }}>
      <div style={{ background: "#fff", width: 480, maxWidth: "95vw", height: "100%", overflowY: "auto", boxShadow: "-8px 0 40px rgba(0,0,0,0.15)", display: "flex", flexDirection: "column" }}>

        {/* Header */}
        <div style={{ background: "linear-gradient(135deg, #1a237e 0%, #283593 100%)", padding: "24px 28px", color: "#fff" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div>
              <div style={{ fontSize: 11, opacity: 0.6, letterSpacing: 1.5, textTransform: "uppercase", marginBottom: 4 }}>KYC Application</div>
              <div style={{ fontSize: 20, fontWeight: 800, fontFamily: "'Playfair Display', serif" }}>{app.fullName}</div>
              <div style={{ marginTop: 8 }}><StatusPill status={app.status} /></div>
            </div>
            <button onClick={onClose} style={{ background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", width: 36, height: 36, borderRadius: "50%", cursor: "pointer", fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center" }}>×</button>
          </div>
        </div>

        {/* Details */}
        <div style={{ padding: "24px 28px", flex: 1 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#bbb", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 14 }}>Applicant Details</div>
          <div style={{ background: "#f8f9ff", borderRadius: 12, overflow: "hidden", border: "1px solid #e8eaf6" }}>
            {rows.map(([k, v], i) => (
              <div key={k} style={{ display: "flex", padding: "11px 16px", borderBottom: i < rows.length - 1 ? "1px solid #eee" : "none", gap: 12 }}>
                <span style={{ fontSize: 13, color: "#888", width: 120, flexShrink: 0 }}>{k}</span>
                <span style={{ fontSize: 13, fontWeight: 600, color: "#1a1a2e", wordBreak: "break-all", fontFamily: k === "PAN" || k === "Aadhaar" ? "monospace" : "inherit", letterSpacing: k === "PAN" ? 1.5 : 0 }}>{v || "—"}</span>
              </div>
            ))}
          </div>

          {/* Reviewed info */}
          {app.status !== "pending" && (
            <div style={{ marginTop: 16, background: app.status === "approved" ? "#e8f5e9" : "#ffebee", borderRadius: 10, padding: "12px 16px" }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: app.status === "approved" ? "#2e7d32" : "#c62828", marginBottom: 4 }}>
                {app.status === "approved" ? "✓ Approved" : "✗ Rejected"}
              </div>
              <div style={{ fontSize: 12, color: "#666" }}>Reviewed: {formatDate(app.reviewedAt)}</div>
              {app.reviewNote && <div style={{ fontSize: 12, color: "#555", marginTop: 4 }}>Note: {app.reviewNote}</div>}
            </div>
          )}
        </div>

        {/* Actions */}
        {app.status === "pending" && (
          <div style={{ padding: "20px 28px", borderTop: "1px solid #f0f0f0", background: "#fafafa" }}>
            {showRejectInput ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#666", textTransform: "uppercase", letterSpacing: 0.5 }}>Rejection Reason (optional)</label>
                <textarea
                  value={rejectNote}
                  onChange={e => setRejectNote(e.target.value)}
                  placeholder="e.g. Aadhaar number mismatch, invalid PAN..."
                  rows={3}
                  style={{ padding: "10px 12px", border: "1.5px solid #e0e0e0", borderRadius: 10, fontSize: 13, fontFamily: "'DM Sans', sans-serif", resize: "none", outline: "none" }}
                />
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => setShowRejectInput(false)} style={{ flex: 1, padding: 11, background: "#f5f5f5", color: "#555", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer" }}>Cancel</button>
                  <button onClick={() => onReject(app, rejectNote)} disabled={processing}
                    style={{ flex: 2, padding: 11, background: processing ? "#ef9a9a" : "#c62828", color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                    {processing ? <><span style={{ animation: "spin 1s linear infinite", display: "inline-block" }}>↻</span> Rejecting...</> : "✗ Confirm Reject"}
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setShowRejectInput(true)} disabled={processing}
                  style={{ flex: 1, padding: 13, background: "#ffebee", color: "#c62828", border: "1.5px solid #ffcdd2", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
                  ✗ Reject
                </button>
                <button onClick={() => onApprove(app)} disabled={processing}
                  style={{ flex: 2, padding: 13, background: processing ? "#81c784" : "#2e7d32", color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                  {processing ? <><span style={{ animation: "spin 1s linear infinite", display: "inline-block" }}>↻</span> Approving...</> : "✓ Approve & Create Account"}
                </button>
              </div>
            )}
            <div style={{ fontSize: 11, color: "#bbb", textAlign: "center", marginTop: 10 }}>
              Approving will create a bank account and register it on the BMS hub.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ── Main page ────────────────────────────────────────────────────────
export default function AdminKycPage() {
  const [apps, setApps]         = useState([]);
  const [loading, setLoading]   = useState(true);
  const [selected, setSelected] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [filter, setFilter]     = useState("pending");
  const [toast, setToast]       = useState(null);

  const showToast = (msg, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    const q = query(collection(privateDb, "kyc_applications"), where("bankId", "==", BANK_ID));
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.submittedAt?.toMillis?.() ?? 0) - (a.submittedAt?.toMillis?.() ?? 0));
      setApps(list);
      setLoading(false);
    });
    return unsub;
  }, []);

  // ── Approve ──────────────────────────────────────────────────────
  const handleApprove = async (app) => {
    setProcessing(true);
    try {
      const accountNumber = generateAccountNumber();
      const accountId     = `acc_${app.uid.slice(0, 8)}_${Date.now()}`;
      const now           = serverTimestamp();

      // 1. Write accounts/{accountId} in private DB
      await setDoc(doc(privateDb, "accounts", accountId), {
        accountId,
        bankId:        BANK_ID,
        accountNumber,
        balance:       INITIAL_BALANCE_PAISE,
        ownerName:     app.fullName,
        ownerUid:      app.uid,
        ifscCode:      IFSC_CODE,
        phone:         app.phone,
        dob:           app.dob,
        address:       app.address,
        city:          app.city,
        pincode:       app.pincode,
        createdAt:     now,
        updatedAt:     now,
      });

      // 2. Update users/{uid} — set role to "customer", link accountId
      await updateDoc(doc(privateDb, "users", app.uid), {
        role:      "customer",
        accountId,
        updatedAt: now,
      });

      // 3. Update kyc_applications/{uid} — mark approved
      await updateDoc(doc(privateDb, "kyc_applications", app.uid), {
        status:     "approved",
        accountId,
        reviewedAt: now,
        reviewNote: null,
      });

      // 4. Write public_accounts/{accountId} to hub Firestore
      await setDoc(doc(hubDb, "public_accounts", accountId), {
        accountId,
        bankId:              BANK_ID,
        bankName:            BANK_NAME,
        maskedAccountNumber: "••••" + accountNumber.slice(-4),
        ifscCode:            IFSC_CODE,
        isActive:            true,
        registeredAt:        now,
      });

      showToast(`✓ Account created for ${app.fullName}`, true);
      setSelected(null);
    } catch (err) {
      console.error("Approve failed:", err);
      showToast(`Error: ${err.message}`, false);
    } finally {
      setProcessing(false);
    }
  };

  // ── Reject ───────────────────────────────────────────────────────
  const handleReject = async (app, note) => {
    setProcessing(true);
    try {
      await updateDoc(doc(privateDb, "kyc_applications", app.uid), {
        status:     "rejected",
        reviewedAt: serverTimestamp(),
        reviewNote: note || null,
      });
      // Keep users/{uid} with role: "pending" — they can reapply or admin can re-review
      showToast(`Application rejected`, true);
      setSelected(null);
    } catch (err) {
      showToast(`Error: ${err.message}`, false);
    } finally {
      setProcessing(false);
    }
  };

  const filtered = filter === "all" ? apps : apps.filter(a => a.status === filter);
  const counts   = {
    all:      apps.length,
    pending:  apps.filter(a => a.status === "pending").length,
    approved: apps.filter(a => a.status === "approved").length,
    rejected: apps.filter(a => a.status === "rejected").length,
  };

  if (loading) return (
    <div style={{ padding: 48, textAlign: "center", color: "#aaa", fontSize: 14 }}>Loading KYC applications...</div>
  );

  return (
    <div style={{ fontFamily: "'DM Sans', sans-serif" }}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } } @keyframes slideUp { from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }`}</style>

      {/* Summary cards */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 16, marginBottom: 24 }}>
        {[
          { label: "Total",    value: counts.all,      bg: "#e3f2fd", color: "#1565c0", icon: "📋" },
          { label: "Pending",  value: counts.pending,  bg: "#fff8e1", color: "#f57f17", icon: "⏳" },
          { label: "Approved", value: counts.approved, bg: "#e8f5e9", color: "#2e7d32", icon: "✓" },
          { label: "Rejected", value: counts.rejected, bg: "#ffebee", color: "#c62828", icon: "✗" },
        ].map(s => (
          <div key={s.label} style={{ background: "#fff", borderRadius: 16, padding: "18px 20px", boxShadow: "0 2px 8px rgba(0,0,0,0.06)", border: "1px solid #f0f0f0", display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 42, height: 42, borderRadius: 12, background: s.bg, color: s.color, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, flexShrink: 0 }}>{s.icon}</div>
            <div>
              <div style={{ fontSize: 11, color: "#999", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 3 }}>{s.label}</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: "#1a1a2e", fontFamily: "'Playfair Display', serif" }}>{s.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Table */}
      <div style={{ background: "#fff", borderRadius: 16, boxShadow: "0 2px 8px rgba(0,0,0,0.06)", border: "1px solid #f0f0f0", overflow: "hidden" }}>
        {/* Filter tabs */}
        <div style={{ padding: "16px 24px", borderBottom: "1px solid #f5f5f5", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 8 }}>
            {["pending", "approved", "rejected", "all"].map(f => (
              <button key={f} onClick={() => setFilter(f)}
                style={{ padding: "6px 16px", borderRadius: 20, border: "1.5px solid", borderColor: filter === f ? "#1a237e" : "#e0e0e0", background: filter === f ? "#1a237e" : "#fff", color: filter === f ? "#fff" : "#666", fontSize: 12, fontWeight: 600, cursor: "pointer", textTransform: "capitalize" }}>
                {f} ({counts[f]})
              </button>
            ))}
          </div>
          <div style={{ fontSize: 12, color: "#aaa" }}>Click any row to review</div>
        </div>

        {/* Column headers */}
        {filtered.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "2fr 2fr 1.5fr 1fr 1fr", gap: 12, padding: "10px 24px", background: "#fafafa", borderBottom: "1px solid #f0f0f0" }}>
            {["Applicant", "Email", "Submitted", "KYC", "Status"].map(h => (
              <div key={h} style={{ fontSize: 11, fontWeight: 700, color: "#bbb", textTransform: "uppercase", letterSpacing: 0.5 }}>{h}</div>
            ))}
          </div>
        )}

        {filtered.length === 0 && (
          <div style={{ padding: 48, textAlign: "center", color: "#ccc", fontSize: 14 }}>
            {filter === "pending" ? "No pending applications 🎉" : `No ${filter} applications`}
          </div>
        )}

        {filtered.map((app, i) => (
          <div key={app.id}
            onClick={() => setSelected(app)}
            style={{ display: "grid", gridTemplateColumns: "2fr 2fr 1.5fr 1fr 1fr", gap: 12, padding: "16px 24px", borderBottom: i < filtered.length - 1 ? "1px solid #f8f8f8" : "none", alignItems: "center", cursor: "pointer", transition: "background 0.15s" }}
            onMouseEnter={e => e.currentTarget.style.background = "#f8f9ff"}
            onMouseLeave={e => e.currentTarget.style.background = "#fff"}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14, color: "#1a1a2e" }}>{app.fullName}</div>
              <div style={{ fontSize: 11, color: "#bbb", marginTop: 2 }}>UID: {app.uid?.slice(0, 10)}…</div>
            </div>
            <div style={{ fontSize: 13, color: "#555" }}>{app.email}</div>
            <div style={{ fontSize: 12, color: "#888" }}>{formatDate(app.submittedAt)}</div>
            <div style={{ fontSize: 12, color: "#3949ab", fontWeight: 600 }}>
              {app.aadhaar ? "••••" + app.aadhaar.slice(-4) : "—"}
            </div>
            <StatusPill status={app.status} />
          </div>
        ))}
      </div>

      {/* Drawer */}
      {selected && (
        <KycDrawer
          app={selected}
          onClose={() => setSelected(null)}
          onApprove={handleApprove}
          onReject={handleReject}
          processing={processing}
        />
      )}

      {/* Toast */}
      {toast && (
        <div style={{ position: "fixed", bottom: 32, right: 32, background: toast.ok ? "#1b5e20" : "#b71c1c", color: "#fff", padding: "14px 20px", borderRadius: 14, boxShadow: "0 8px 32px rgba(0,0,0,0.2)", display: "flex", alignItems: "center", gap: 12, zIndex: 2000, fontSize: 14, fontWeight: 500, animation: "slideUp 0.3s ease", maxWidth: 360 }}>
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}