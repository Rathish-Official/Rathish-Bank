import { useState, useEffect, useCallback } from "react";
import { signInToHub } from "./hubAuth";
import AdminKycPage from "./AdminKycPage";
import { startIncomingListener, startStatusListener } from "./listeners";
import { initiateInterbankTransfer } from "./transfer";
import { fetchNetworkBanks } from "./getBanks";
import {
  collection,
  onSnapshot,
  query,
  where,
  doc,
  getDoc,
  getDocs,
  orderBy,
  addDoc,
  updateDoc,
  serverTimestamp,
  runTransaction,
} from "firebase/firestore";
import { privateDb } from "./firebasePrivate";
import "./App.css";

const BANK_ID = import.meta.env.VITE_BANK_ID;
const BANK_NAME = import.meta.env.VITE_BANK_NAME;
const IFSC_CODE = import.meta.env.VITE_IFSC_CODE;

const fmt = (paise) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(paise / 100);

const fmtTime = (date) => {
  if (!date) return "";
  const d = date?.toDate ? date.toDate() : new Date(date);
  const now = new Date();
  const diff = now - d;
  if (diff < 60000) return "Just now";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

// ── StatusBadge ───────────────────────────────────────────────────────
const StatusBadge = ({ status }) => {
  const map = {
    completed: "completed",
    approved: "completed",
    pending: "pending",
    failed: "failed",
    rejected: "failed",
  };
  const cls = map[status] || "pending";
  const label =
    {
      completed: "Completed",
      approved: "Approved",
      pending: "Pending",
      failed: "Failed",
      rejected: "Rejected",
    }[status] ?? status;
  return (
    <span className={`status-badge ${cls}`}>
      <span className="status-badge-dot" />
      {label}
    </span>
  );
};

// ── TransferModal ─────────────────────────────────────────────────────
// ── TransferModal ─────────────────────────────────────────────────────
const TransferModal = ({ banks, onClose, onSend, onSendIntra }) => {
  const [transferType, setTransferType] = useState(""); // "intra" | "inter"
  const [form, setForm] = useState({ toBankId: "", toAccountNumber: "", amount: "", mode: "imps" });
  const [step, setStep] = useState(1);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const handleSend = async () => {
    setSending(true); setError("");
    try {
      if (transferType === "intra") {
        await onSendIntra({ ...form, amountPaise: Math.round(parseFloat(form.amount) * 100) });
      } else {
        await onSend({ ...form, amountPaise: Math.round(parseFloat(form.amount) * 100) });
      }
    } catch (err) { setError(err.message); setSending(false); }
  };

  

  const selBank = transferType === "intra"
    ? { bankName: BANK_NAME }
    : banks.find((b) => b.bankId === form.toBankId);

  // Step 0 — pick transfer type
  if (!transferType) return (
    <div className="modal-overlay">
      <div className="modal-box">
        <div className="modal-header">
          <div className="modal-eyebrow">Send Money</div>
          <div className="modal-title">
            Choose Transfer Type
            <button className="modal-close" onClick={onClose}>×</button>
          </div>
        </div>
        <div className="modal-body">
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <button className="btn-full-primary" onClick={() => setTransferType("intra")}>
              🏦 Within {BANK_NAME}
              <div style={{ fontSize: 11, fontWeight: 400, opacity: 0.7, marginTop: 3 }}>Transfer to another account in your bank</div>
            </button>
            <button className="btn-full-primary" onClick={() => setTransferType("inter")}>
              🌐 Other Bank
              <div style={{ fontSize: 11, fontWeight: 400, opacity: 0.7, marginTop: 3 }}>Send via IMPS / NEFT / RTGS to another bank</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="modal-overlay">
      <div className="modal-box">
        <div className="modal-header">
          <div className="modal-eyebrow">
            {transferType === "intra" ? `Within ${BANK_NAME}` : "Interbank Wire Transfer"}
          </div>
          <div className="modal-title">
            Send Money
            <button className="modal-close" onClick={onClose}>×</button>
          </div>
          <div className="step-progress">
            {[1, 2, 3].map((s) => (
              <div key={s} className={`step-bar ${step >= s ? "done" : "pending"}`} />
            ))}
          </div>
        </div>

        <div className="modal-body">
          {step === 1 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {transferType === "inter" && (
                <div className="form-group">
                  <label className="form-label">Destination Bank</label>
                  <select className="form-select" value={form.toBankId}
                    onChange={(e) => setForm({ ...form, toBankId: e.target.value })}>
                    <option value="">Select bank...</option>
                    {banks.filter((b) => b.bankId !== BANK_ID).map((b) => (
                      <option key={b.bankId} value={b.bankId}>{b.bankName} — {b.bankId}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Beneficiary Account Number</label>
                <input className="form-input" value={form.toAccountNumber}
                  onChange={(e) => setForm({ ...form, toAccountNumber: e.target.value })}
                  placeholder="Enter account number" />
              </div>
              <button className="btn-full-primary" onClick={() => setStep(2)}
                disabled={(!form.toBankId && transferType === "inter") || !form.toAccountNumber}
                style={{ opacity: (transferType === "intra" || form.toBankId) && form.toAccountNumber ? 1 : 0.4 }}>
                Continue →
              </button>
              <button className="btn-back" onClick={() => setTransferType("")}>← Change type</button>
            </div>
          )}

          {step === 2 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="destination-pill">
                → <strong>{selBank?.bankName}</strong> · {form.toAccountNumber}
              </div>
              <div className="form-group">
                <label className="form-label">Amount (₹)</label>
                <input type="number" className="form-input form-input-large" value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" />
              </div>
              {transferType === "inter" && (
                <div className="form-group">
                  <label className="form-label">Transfer Mode</label>
                  <div className="mode-selector">
                    {["imps", "neft", "rtgs"].map((m) => (
                      <button key={m} className={`mode-btn ${form.mode === m ? "active" : ""}`}
                        onClick={() => setForm({ ...form, mode: m })}>{m}</button>
                    ))}
                  </div>
                  <div className="mode-hint">
                    {form.mode === "imps" ? "⚡ Instant · 24×7" : form.mode === "neft" ? "🏛 Next settlement" : "🔰 Same day · ₹2L+"}
                  </div>
                </div>
              )}
              <div className="modal-actions">
                <button className="btn-back" onClick={() => setStep(1)}>← Back</button>
                <button className="btn-primary" onClick={() => setStep(3)}
                  disabled={!form.amount || parseFloat(form.amount) <= 0}
                  style={{ opacity: form.amount && parseFloat(form.amount) > 0 ? 1 : 0.4 }}>
                  Review →
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="review-box">
                <div className="review-amount-label">Transfer Amount</div>
                <div className="review-amount">
                  ₹{parseFloat(form.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </div>
                {[
                  ["To Bank",  selBank?.bankName],
                  ["Account",  form.toAccountNumber],
                  ["Mode",     transferType === "intra" ? "INTERNAL" : form.mode.toUpperCase()],
                  ["Charges",  "₹0.00 (Free)"],
                ].map(([k, v]) => (
                  <div key={k} className="review-line">
                    <span className="review-key">{k}</span>
                    <span className="review-val">{v}</span>
                  </div>
                ))}
              </div>
              {error && <div className="modal-error">⚠ {error}</div>}
              <div className="modal-actions">
                <button className="btn-back" onClick={() => setStep(2)}>← Back</button>
                <button className="btn-primary" onClick={handleSend} disabled={sending}>
                  {sending ? <><span className="spin-icon">↻</span> Processing...</> : "Confirm & Send"}
                </button>
              </div>
              <div className="modal-footer">🔒 End-to-end encrypted · BMS Network</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ── LoanModal ─────────────────────────────────────────────────────────
const LoanModal = ({ account, user, onClose }) => {
  const [form, setForm] = useState({
    amount: "",
    tenure: "12",
    purpose: "Personal",
  });
  const [step, setStep] = useState(1);
  const [sending, setSend] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const purposes = [
    "Personal",
    "Home Renovation",
    "Education",
    "Business",
    "Medical",
    "Vehicle",
    "Other",
  ];
  const tenures = ["6", "12", "24", "36", "60"];

  const emi =
    form.amount && form.tenure
      ? Math.round(
          (parseFloat(form.amount) *
            100 *
            (1 + (0.12 * parseInt(form.tenure)) / 12)) /
            parseInt(form.tenure),
        )
      : 0;

  const handleSubmit = async () => {
    setSend(true);
    setError("");
    try {
      await addDoc(collection(privateDb, "loan_requests"), {
        userId: user.uid,
        userName: user.name,
        userEmail: user.email,
        accountId: account.id,
        accountNumber: account.accountNumber,
        bankId: BANK_ID,
        amountPaise: Math.round(parseFloat(form.amount) * 100),
        tenureMonths: parseInt(form.tenure),
        purpose: form.purpose,
        status: "pending",
        submittedAt: serverTimestamp(),
        reviewedAt: null,
        reviewNote: null,
      });
      setDone(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSend(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-box">
        <div className="modal-header">
          <div className="modal-eyebrow">Loan Services</div>
          <div className="modal-title">
            Apply for Loan
            <button className="modal-close" onClick={onClose}>
              ×
            </button>
          </div>
          {!done && (
            <div className="step-progress">
              {[1, 2].map((s) => (
                <div
                  key={s}
                  className={`step-bar ${step >= s ? "done" : "pending"}`}
                />
              ))}
            </div>
          )}
        </div>

        <div className="modal-body">
          {done ? (
            <div style={{ textAlign: "center", padding: "20px 0" }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
              <div
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: 22,
                  fontStyle: "italic",
                  color: "var(--platinum)",
                  marginBottom: 8,
                }}
              >
                Application Submitted
              </div>
              <div
                style={{
                  fontSize: 13,
                  color: "var(--platinum-faint)",
                  marginBottom: 24,
                  lineHeight: 1.6,
                }}
              >
                Your loan request is under review. You'll be notified once
                approved.
              </div>
              <button className="btn-full-primary" onClick={onClose}>
                Done
              </button>
            </div>
          ) : step === 1 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="form-group">
                <label className="form-label">Loan Amount (₹)</label>
                <input
                  type="number"
                  className="form-input form-input-large"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  placeholder="Enter amount"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Tenure</label>
                <div className="mode-selector" style={{ flexWrap: "wrap" }}>
                  {tenures.map((t) => (
                    <button
                      key={t}
                      className={`mode-btn ${form.tenure === t ? "active" : ""}`}
                      onClick={() => setForm({ ...form, tenure: t })}
                    >
                      {t}M
                    </button>
                  ))}
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Purpose</label>
                <select
                  className="form-select"
                  value={form.purpose}
                  onChange={(e) =>
                    setForm({ ...form, purpose: e.target.value })
                  }
                >
                  {purposes.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </div>
              {form.amount && parseFloat(form.amount) > 0 && (
                <div className="review-box">
                  <div className="review-line">
                    <span className="review-key">Est. Monthly EMI</span>
                    <span
                      className="review-val"
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: 16,
                        fontStyle: "italic",
                      }}
                    >
                      {fmt(emi)}
                    </span>
                  </div>
                  <div className="review-line">
                    <span className="review-key">Interest Rate</span>
                    <span className="review-val">12% p.a.</span>
                  </div>
                </div>
              )}
              {error && <div className="modal-error">⚠ {error}</div>}
              <button
                className="btn-full-primary"
                onClick={() => setStep(2)}
                disabled={!form.amount || parseFloat(form.amount) <= 0}
                style={{
                  opacity: form.amount && parseFloat(form.amount) > 0 ? 1 : 0.4,
                }}
              >
                Review Application →
              </button>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div className="review-box">
                <div className="review-amount-label">Loan Amount Requested</div>
                <div className="review-amount">
                  ₹{parseFloat(form.amount).toLocaleString("en-IN")}
                </div>
                {[
                  ["Tenure", `${form.tenure} Months`],
                  ["Purpose", form.purpose],
                  ["Est. EMI", fmt(emi)],
                  ["Rate", "12% p.a."],
                ].map(([k, v]) => (
                  <div key={k} className="review-line">
                    <span className="review-key">{k}</span>
                    <span className="review-val">{v}</span>
                  </div>
                ))}
              </div>
              <div className="modal-actions">
                <button className="btn-back" onClick={() => setStep(1)}>
                  ← Edit
                </button>
                <button
                  className="btn-primary"
                  onClick={handleSubmit}
                  disabled={sending}
                >
                  {sending ? (
                    <>
                      <span className="spin-icon">↻</span> Submitting...
                    </>
                  ) : (
                    "Submit Application"
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ── Toast ─────────────────────────────────────────────────────────────
const Toast = ({ msg, type = "success", onClose }) => (
  <div
    className="success-toast"
    style={
      type === "error"
        ? {
            borderColor: "rgba(245,101,101,0.3)",
            boxShadow:
              "0 8px 40px rgba(0,0,0,0.5), 0 0 30px rgba(245,101,101,0.1)",
          }
        : {}
    }
  >
    <div
      className="toast-icon"
      style={
        type === "error"
          ? { background: "var(--red-bg)", color: "var(--red)" }
          : {}
      }
    >
      {type === "error" ? "⚠" : "✓"}
    </div>
    <span style={{ flex: 1 }}>{msg}</span>
    <button className="toast-close" onClick={onClose}>
      ×
    </button>
  </div>
);

// ── ADMIN: All Accounts ───────────────────────────────────────────────
const AdminAccountsPage = () => {
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDocs(collection(privateDb, "accounts")).then((snap) => {
      setAccounts(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
  }, []);

  if (loading) return <div className="empty-state">Loading accounts...</div>;

  const totalBal = accounts.reduce((a, ac) => a + (ac.balance ?? 0), 0);

  return (
    <div className="fade-up">
      <div className="summary-strip">
        {[
          { label: "Total Accounts", value: accounts.length, icon: "🪪" },
          { label: "Total Deposits", value: fmt(totalBal), icon: "₹" },
          {
            label: "Avg Balance",
            value: accounts.length
              ? fmt(Math.round(totalBal / accounts.length))
              : "—",
            icon: "≈",
          },
        ].map((s) => (
          <div key={s.label} className="summary-card">
            <div
              className="summary-icon"
              style={{
                background: "var(--bg-elevated)",
                color: "var(--accent-primary)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              {s.icon}
            </div>
            <div>
              <div className="summary-label">{s.label}</div>
              <div className="summary-value">{s.value}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="data-panel">
        <div className="data-panel-header">
          <span className="data-panel-title">All Accounts</span>
          <span className="data-panel-meta">{accounts.length} TOTAL</span>
        </div>
        {accounts.length === 0 && (
          <div className="empty-state">No accounts yet</div>
        )}
        {accounts.length > 0 && (
          <div className="table-header accounts-grid">
            {["Account Holder", "Account No.", "Balance", "IFSC"].map((h) => (
              <div key={h} className="table-header-cell">
                {h}
              </div>
            ))}
          </div>
        )}
        {accounts.map((acc, i) => (
          <div
            key={acc.id}
            className="txn-row data-row"
            style={{
              display: "grid",
              gridTemplateColumns: "2fr 1.5fr 2fr 1.5fr",
              gap: 12,
              alignItems: "center",
            }}
          >
            <div
              style={{
                fontWeight: 500,
                fontSize: 13,
                color: "var(--platinum)",
              }}
            >
              {acc.ownerName ?? "—"}
            </div>
            <div className="masked-account">{acc.accountNumber ?? "—"}</div>
            <div
              style={{
                fontFamily: "var(--font-display)",
                fontStyle: "italic",
                fontSize: 15,
                color: "var(--platinum)",
              }}
            >
              {fmt(acc.balance ?? 0)}
            </div>
            <div
              className="mono-text"
              style={{ fontSize: 12, color: "var(--platinum-faint)" }}
            >
              {acc.ifscCode ?? IFSC_CODE}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ── ADMIN: Customers ──────────────────────────────────────────────────
const AdminCustomersPage = () => {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDocs(
      query(collection(privateDb, "users"), where("role", "==", "customer")),
    ).then((snap) => {
      setCustomers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
  }, []);

  if (loading) return <div className="empty-state">Loading...</div>;

  return (
    <div className="fade-up">
      <div className="data-panel">
        <div className="data-panel-header">
          <span className="data-panel-title">Registered Customers</span>
          <span className="data-panel-meta">{customers.length} CUSTOMERS</span>
        </div>
        {customers.length > 0 && (
          <div className="table-header customers-grid">
            {["Name", "Email", "Status"].map((h) => (
              <div key={h} className="table-header-cell">
                {h}
              </div>
            ))}
          </div>
        )}
        {customers.map((u) => (
          <div
            key={u.id}
            className="txn-row data-row"
            style={{
              display: "grid",
              gridTemplateColumns: "2fr 2fr 1fr",
              gap: 12,
              alignItems: "center",
            }}
          >
            <div
              style={{
                fontWeight: 500,
                fontSize: 13,
                color: "var(--platinum)",
              }}
            >
              {u.name ?? "—"}
            </div>
            <div
              style={{
                fontSize: 12,
                color: "var(--platinum-faint)",
                fontFamily: "var(--font-mono)",
              }}
            >
              {u.email ?? "—"}
            </div>
            <div>
              <span
                className={`bank-tag ${u.accountId ? "account-tag-active" : "account-tag-pending"}`}
              >
                {u.accountId ? "Active" : "Pending"}
              </span>
            </div>
          </div>
        ))}
        {customers.length === 0 && (
          <div className="empty-state">No customers yet</div>
        )}
      </div>
    </div>
  );
};

// ── ADMIN: Loan Requests ──────────────────────────────────────────────
const AdminLoansPage = () => {
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProc] = useState(null);
  const [toast, setToast] = useState(null);
  const [filter, setFilter] = useState("pending");

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    const q = query(
      collection(privateDb, "loan_requests"),
      where("bankId", "==", BANK_ID),
    );
    return onSnapshot(q, (snap) => {
      setLoans(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort(
            (a, b) =>
              (b.submittedAt?.toMillis?.() ?? 0) -
              (a.submittedAt?.toMillis?.() ?? 0),
          ),
      );
      setLoading(false);
    });
  }, []);

  const handleApprove = async (loan) => {
    setProc(loan.id);
    try {
      const accountRef = doc(privateDb, "accounts", loan.accountId);
      await runTransaction(privateDb, async (txn) => {
        const snap = await txn.get(accountRef);
        if (!snap.exists()) throw new Error("Account not found");
        txn.update(accountRef, {
          balance: snap.data().balance + loan.amountPaise,
          updatedAt: serverTimestamp(),
        });
        txn.update(doc(privateDb, "loan_requests", loan.id), {
          status: "approved",
          reviewedAt: serverTimestamp(),
        });
      });
      showToast(
        `Loan approved & ₹${(loan.amountPaise / 100).toLocaleString("en-IN")} credited to ${loan.userName}`,
      );
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setProc(null);
    }
  };

  const handleReject = async (loan) => {
    setProc(loan.id);
    try {
      await updateDoc(doc(privateDb, "loan_requests", loan.id), {
        status: "rejected",
        reviewedAt: serverTimestamp(),
      });
      showToast("Loan application rejected");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setProc(null);
    }
  };

  const filtered =
    filter === "all" ? loans : loans.filter((l) => l.status === filter);
  const counts = {
    all: loans.length,
    pending: loans.filter((l) => l.status === "pending").length,
    approved: loans.filter((l) => l.status === "approved").length,
    rejected: loans.filter((l) => l.status === "rejected").length,
  };

  if (loading)
    return <div className="empty-state">Loading loan requests...</div>;

  return (
    <div className="fade-up">
      {/* Summary */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4,1fr)",
          gap: 14,
          marginBottom: 20,
        }}
      >
        {[
          { label: "Total", value: counts.all, accent: "" },
          { label: "Pending", value: counts.pending, accent: "amber" },
          { label: "Approved", value: counts.approved, accent: "green" },
          { label: "Rejected", value: counts.rejected, accent: "red" },
        ].map((s) => (
          <div key={s.label} className="stat-card">
            <div className="stat-header">
              <span className="stat-label">{s.label}</span>
            </div>
            <div className="stat-value">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="data-panel">
        <div className="data-panel-header">
          <div className="filter-tabs">
            {["pending", "approved", "rejected", "all"].map((f) => (
              <button
                key={f}
                className={`filter-tab ${filter === f ? "active" : ""}`}
                onClick={() => setFilter(f)}
              >
                {f} ({counts[f]})
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 && (
          <div className="empty-state">No {filter} loan requests</div>
        )}

        {filtered.map((loan, i) => (
          <div
            key={loan.id}
            className="txn-row data-row"
            style={{
              flexDirection: "column",
              alignItems: "stretch",
              padding: "18px 24px",
              gap: 10,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
              }}
            >
              <div>
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 14,
                    color: "var(--platinum)",
                    marginBottom: 2,
                  }}
                >
                  {loan.userName}
                </div>
                <div
                  style={{
                    fontSize: 11,
                    color: "var(--platinum-faint)",
                    fontFamily: "var(--font-mono)",
                    marginBottom: 8,
                  }}
                >
                  {loan.userEmail} · Acc: {loan.accountNumber}
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: 16,
                    fontSize: 12,
                    color: "var(--platinum-faint)",
                  }}
                >
                  <span>
                    Purpose:{" "}
                    <strong style={{ color: "var(--platinum-dim)" }}>
                      {loan.purpose}
                    </strong>
                  </span>
                  <span>
                    Tenure:{" "}
                    <strong style={{ color: "var(--platinum-dim)" }}>
                      {loan.tenureMonths}M
                    </strong>
                  </span>
                  <span>
                    Applied:{" "}
                    <strong style={{ color: "var(--platinum-dim)" }}>
                      {fmtTime(loan.submittedAt)}
                    </strong>
                  </span>
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontStyle: "italic",
                    fontSize: 20,
                    color: "var(--platinum)",
                    marginBottom: 8,
                  }}
                >
                  {fmt(loan.amountPaise)}
                </div>
                <StatusBadge status={loan.status} />
              </div>
            </div>
            {loan.status === "pending" && (
              <div className="modal-actions" style={{ marginTop: 6 }}>
                <button
                  className="btn-back"
                  onClick={() => handleReject(loan)}
                  disabled={processing === loan.id}
                  style={{
                    color: "var(--red)",
                    borderColor: "rgba(245,101,101,0.3)",
                  }}
                >
                  ✗ Reject
                </button>
                <button
                  className="btn-primary"
                  onClick={() => handleApprove(loan)}
                  disabled={processing === loan.id}
                >
                  {processing === loan.id ? (
                    <>
                      <span className="spin-icon">↻</span> Processing...
                    </>
                  ) : (
                    "✓ Approve & Credit"
                  )}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {toast && (
        <Toast
          msg={toast.msg}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
};

// ── ADMIN: Staff Page ─────────────────────────────────────────────────
const AdminStaffPage = () => {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    role: "Teller",
    department: "Operations",
    phone: "",
    joinDate: "",
  });
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  const ROLES = [
    "Manager",
    "Assistant Manager",
    "Teller",
    "Loan Officer",
    "KYC Officer",
    "IT Support",
    "Security",
    "HR",
  ];
  const DEPTS = [
    "Operations",
    "Loans",
    "Compliance",
    "Technology",
    "Human Resources",
    "Security",
  ];

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    const q = query(
      collection(privateDb, "staff"),
      where("bankId", "==", BANK_ID),
    );
    return onSnapshot(q, (snap) => {
      setStaff(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
    });
  }, []);

  const handleAdd = async () => {
    if (!form.name || !form.email) return;
    setSaving(true);
    try {
      await addDoc(collection(privateDb, "staff"), {
        ...form,
        bankId: BANK_ID,
        status: "active",
        addedAt: serverTimestamp(),
      });
      setForm({
        name: "",
        email: "",
        role: "Teller",
        department: "Operations",
        phone: "",
        joinDate: "",
      });
      setShowAdd(false);
      showToast(`${form.name} added to staff`);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="empty-state">Loading staff...</div>;

  return (
    <div className="fade-up">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <span className="data-panel-meta">{staff.length} STAFF MEMBERS</span>
        <button className="nav-cta" onClick={() => setShowAdd(!showAdd)}>
          {showAdd ? "Cancel" : "+ Add Staff"}
        </button>
      </div>

      {showAdd && (
        <div
          className="card fade-up"
          style={{
            padding: 24,
            marginBottom: 20,
            borderColor: "var(--border-mid)",
          }}
        >
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "var(--platinum)",
              marginBottom: 18,
            }}
          >
            New Staff Member
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 14,
              marginBottom: 14,
            }}
          >
            {[
              {
                label: "Full Name *",
                key: "name",
                type: "text",
                ph: "e.g. Rajan Kumar",
              },
              {
                label: "Email *",
                key: "email",
                type: "email",
                ph: "staff@bank.com",
              },
              {
                label: "Phone",
                key: "phone",
                type: "text",
                ph: "+91 00000 00000",
              },
              { label: "Join Date", key: "joinDate", type: "date", ph: "" },
            ].map((f) => (
              <div
                key={f.key}
                className="form-group"
                style={{ marginBottom: 0 }}
              >
                <label className="form-label">{f.label}</label>
                <input
                  type={f.type}
                  className="form-input"
                  value={form[f.key]}
                  onChange={(e) =>
                    setForm({ ...form, [f.key]: e.target.value })
                  }
                  placeholder={f.ph}
                />
              </div>
            ))}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Role</label>
              <select
                className="form-select"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
              >
                {ROLES.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Department</label>
              <select
                className="form-select"
                value={form.department}
                onChange={(e) =>
                  setForm({ ...form, department: e.target.value })
                }
              >
                {DEPTS.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>
          <button
            className="btn-primary"
            onClick={handleAdd}
            disabled={saving || !form.name || !form.email}
            style={{
              flex: "none",
              width: "auto",
              padding: "10px 24px",
              opacity: form.name && form.email ? 1 : 0.4,
            }}
          >
            {saving ? "Adding..." : "Add Staff Member"}
          </button>
        </div>
      )}

      {staff.length === 0 && !showAdd && (
        <div className="empty-state">No staff members added yet</div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(280px,1fr))",
          gap: 16,
        }}
      >
        {staff.map((s) => (
          <div key={s.id} className="card" style={{ padding: 20 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: "50%",
                  background: "var(--bg-elevated)",
                  border: "1px solid var(--border-mid)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 14,
                  fontWeight: 700,
                  color: "var(--accent-primary)",
                  flexShrink: 0,
                }}
              >
                {s.name
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .slice(0, 2)}
              </div>
              <div>
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 14,
                    color: "var(--platinum)",
                  }}
                >
                  {s.name}
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: "var(--platinum-faint)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {s.role}
                </div>
              </div>
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                borderTop: "1px solid var(--border-subtle)",
                paddingTop: 14,
              }}
            >
              {[
                ["Dept", s.department],
                ["Email", s.email],
                ["Phone", s.phone || "—"],
                ["Joined", s.joinDate || "—"],
              ].map(([k, v]) => (
                <div
                  key={k}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 12,
                  }}
                >
                  <span style={{ color: "var(--platinum-faint)" }}>{k}</span>
                  <span
                    style={{
                      color: "var(--platinum-dim)",
                      fontFamily: "var(--font-mono)",
                      fontSize: 11,
                    }}
                  >
                    {v}
                  </span>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 14 }}>
              <span className="status-badge completed">
                <span className="status-badge-dot" />
                {s.status ?? "active"}
              </span>
            </div>
          </div>
        ))}
      </div>
      {toast && (
        <Toast
          msg={toast.msg}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
};

// ── MAIN APP ──────────────────────────────────────────────────────────
export default function BMSBankingApp({ user, onLogout }) {
  const isAdmin = user.role === "admin";
  const isCustomer = user.role === "customer";

  const [page, setPage] = useState("dashboard");
  const [showTransfer, setShowTransfer] = useState(false);
  const [showLoan, setShowLoan] = useState(false);
  const [banks, setBanks] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [account, setAccount] = useState(null);
  const [loans, setLoans] = useState([]);
  const [toast, setToast] = useState(null);
  const [filterStatus, setFilterStatus] = useState("all");
  const [hubStatus, setHubStatus] = useState("connecting");
  const [listenerActive, setListenerActive] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  // ── Browser back/forward navigation ──
  const navigate = useCallback((newPage) => {
    setPage(newPage);
    setMobileMenuOpen(false);
    window.history.pushState({ page: newPage }, "", `#${newPage}`);
  }, []);

  useEffect(() => {
    window.history.replaceState({ page: "dashboard" }, "", "#dashboard");
    const handlePopState = (e) => {
      setPage(e.state?.page ?? "dashboard");
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    signInToHub()
      .then(() => setHubStatus("connected"))
      .catch(() => setHubStatus("error"));
    fetchNetworkBanks().then(setBanks);

    let unsubAccount = () => {};
    if (isAdmin) {
      const q = query(
        collection(privateDb, "accounts"),
        where("bankId", "==", BANK_ID),
      );
      unsubAccount = onSnapshot(q, (snap) => {
        if (!snap.empty)
          setAccount({ id: snap.docs[0].id, ...snap.docs[0].data() });
        setLoading(false);
      });
    } else if (isCustomer && user.accountId) {
      unsubAccount = onSnapshot(
        doc(privateDb, "accounts", user.accountId),
        (snap) => {
          if (snap.exists()) setAccount({ id: snap.id, ...snap.data() });
          else setAccount(null);
          setLoading(false);
        },
      );
    } else {
      setLoading(false);
    }

    let unsubTxnOut = () => {},
      unsubTxnIn = () => {};
    if (isAdmin) {
      unsubTxnOut = onSnapshot(
        query(
          collection(privateDb, "transactions"),
          where("fromBankId", "==", BANK_ID),
        ),
        (snap) => {
          const out = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setTransactions((prev) =>
            [...out, ...prev.filter((t) => t.direction === "credit")].sort(
              sortByDate,
            ),
          );
        },
      );
      unsubTxnIn = onSnapshot(
        query(
          collection(privateDb, "transactions"),
          where("toBankId", "==", BANK_ID),
        ),
        (snap) => {
          const inn = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setTransactions((prev) =>
            [...prev.filter((t) => t.direction === "debit"), ...inn].sort(
              sortByDate,
            ),
          );
        },
      );
    } else if (isCustomer && user.accountId) {
      unsubTxnOut = onSnapshot(
        query(
          collection(privateDb, "transactions"),
          where("fromAccountId", "==", user.accountId),
        ),
        (snap) => {
          const out = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setTransactions((prev) =>
            [...out, ...prev.filter((t) => t.direction === "credit")].sort(
              sortByDate,
            ),
          );
        },
      );
      unsubTxnIn = onSnapshot(
        query(
          collection(privateDb, "transactions"),
          where("toAccountId", "==", user.accountId),
        ),
        (snap) => {
          const inn = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setTransactions((prev) =>
            [...prev.filter((t) => t.direction === "debit"), ...inn].sort(
              sortByDate,
            ),
          );
        },
      );
    }

    let unsubLoans = () => {};
    if (isCustomer && user.uid) {
      unsubLoans = onSnapshot(
        query(
          collection(privateDb, "loan_requests"),
          where("userId", "==", user.uid),
        ),
        (snap) => {
          setLoans(
            snap.docs
              .map((d) => ({ id: d.id, ...d.data() }))
              .sort(
                (a, b) =>
                  (b.submittedAt?.toMillis?.() ?? 0) -
                  (a.submittedAt?.toMillis?.() ?? 0),
              ),
          );
        },
      );
    }

    const unsubIncoming = startIncomingListener(
      (t) => showToast(`Received ${fmt(t.amount)} from ${t.fromBankId}`),
      (t, err) => console.error("Incoming failed:", err),
    );
    const unsubStatus = startStatusListener((t) => {
      if (t.status === "completed") showToast("Transfer completed ✓");
      else showToast(`Transfer failed: ${t.failureReason}`, "error");
    });
    setListenerActive(true);

    return () => {
      unsubAccount();
      unsubTxnOut();
      unsubTxnIn();
      unsubLoans();
      unsubIncoming();
      unsubStatus();
    };
  }, []);

  const sortByDate = (a, b) => {
    const aT = a.createdAt?.toDate?.() ?? new Date(a.createdAt ?? 0);
    const bT = b.createdAt?.toDate?.() ?? new Date(b.createdAt ?? 0);
    return bT - aT;
  };

  const handleSend = useCallback(
    async (form) => {
      if (!account) throw new Error("Account not loaded.");
      await initiateInterbankTransfer({
        fromAccountId: account.id,
        toAccountId: form.toAccountNumber,
        toBankId: form.toBankId,
        amountPaise: form.amountPaise,
        mode: form.mode,
      });
      setShowTransfer(false);
      const dest = banks.find((b) => b.bankId === form.toBankId);
      showToast(
        `${fmt(form.amountPaise)} sent to ${dest?.bankName ?? form.toBankId}`,
      );
    },
    [account, banks],
  );

  const handleSendIntra = useCallback(async (form) => {
  if (!account) throw new Error("Account not loaded.");
  const amountPaise = form.amountPaise;

  // Find destination account by account number in privateDb
  const snap = await getDocs(query(
    collection(privateDb, "accounts"),
    where("accountNumber", "==", form.toAccountNumber)
  ));
  if (snap.empty) throw new Error("Account number not found in this bank.");
  const destDoc = snap.docs[0];
  const destAcc = destDoc.data();
  if (destDoc.id === account.id) throw new Error("Cannot transfer to your own account.");
  if (account.balance < amountPaise) throw new Error("Insufficient balance.");

  await runTransaction(privateDb, async (tx) => {
    const srcRef  = doc(privateDb, "accounts", account.id);
    const destRef = doc(privateDb, "accounts", destDoc.id);
    const srcSnap  = await tx.get(srcRef);
    const destSnap = await tx.get(destRef);
    tx.update(srcRef,  { balance: srcSnap.data().balance  - amountPaise });
    tx.update(destRef, { balance: destSnap.data().balance + amountPaise });
    const txRef = doc(collection(privateDb, "transactions"));
    tx.set(txRef, {
      transactionId:   txRef.id,
      type:            "intrabank",
      fromAccountId:   account.id,
      toAccountId:     destDoc.id,
      fromBankId:      BANK_ID,
      toBankId:        BANK_ID,
      amount:          amountPaise,
      mode:            "internal",
      status:          "completed",
      direction:       "debit",
      createdAt:       serverTimestamp(),
    });
  });

  setShowTransfer(false);
  showToast(`${fmt(amountPaise)} sent to ${destAcc.ownerName ?? form.toAccountNumber}`);
}, [account]);

  const copyAccount = () => {
    if (account?.accountNumber)
      navigator.clipboard.writeText(account.accountNumber);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const filteredTxns =
    filterStatus === "all"
      ? transactions
      : transactions.filter((t) => t.status === filterStatus);
  const totalCredit = transactions
    .filter((t) => t.direction === "credit" && t.status === "completed")
    .reduce((a, t) => a + t.amount, 0);
  const totalDebit = transactions
    .filter((t) => t.direction === "debit" && t.status === "completed")
    .reduce((a, t) => a + t.amount, 0);
  const balance = account?.balance ?? 0;
  const displayName = user.name;
  const initials = displayName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const maskedAccount = account?.accountNumber
    ? "•••• •••• " + String(account.accountNumber).slice(-4)
    : "––––";

  const NAV_ADMIN = [
    { id: "dashboard", icon: "▣", label: "Overview" },
    { id: "accounts", icon: "◫", label: "Accounts" },
    { id: "customers", icon: "◉", label: "Customers" },
    { id: "kyc", icon: "◈", label: "KYC Applications" },
    { id: "loans_admin", icon: "◎", label: "Loan Requests" },
    { id: "staff", icon: "◑", label: "Staff" },
    { id: "transactions", icon: "⊟", label: "Transactions" },
    { id: "network", icon: "⊕", label: "Network" },
  ];
  const NAV_CUSTOMER = [
    { id: "dashboard", icon: "▣", label: "Overview" },
    { id: "transactions", icon: "⊟", label: "Transactions" },
    { id: "loans", icon: "◎", label: "My Loans" },
    { id: "network", icon: "⊕", label: "Network" },
  ];
  const navItems = isAdmin ? NAV_ADMIN : NAV_CUSTOMER;

  const PAGE_TITLE = {
    dashboard: isAdmin
      ? "Bank Overview"
      : `Welcome, ${displayName.split(" ")[0]}`,
    accounts: "All Accounts",
    customers: "Customers",
    kyc: "KYC Applications",
    loans_admin: "Loan Requests",
    staff: "Staff Directory",
    transactions: isAdmin ? "All Transactions" : "My Transactions",
    network: "Network Status",
    loans: "My Loans",
  };

  if (loading)
    return (
      <div className="loading-screen">
        <div className="loading-icon">◈</div>
        <div className="loading-name">{BANK_NAME}</div>
        <div className="loading-shimmer" />
      </div>
    );

  return (
    <div className="bms-app">
      {/* ── Top Navigation Bar ── */}
      <nav className="topnav">
        {/* Brand */}
        <div className="topnav-brand">
          <div className="topnav-brand-icon">◈</div>
          <div>
            <div className="topnav-brand-name">{BANK_NAME}</div>
            <div className="topnav-brand-sub">Private Banking</div>
          </div>
        </div>

        <div className="topnav-divider" />

        {/* Nav links */}
        <div className="topnav-links">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`nav-link ${page === item.id ? "active" : ""}`}
              onClick={() => navigate(item.id)}
            >
              <span className="nav-link-icon">{item.icon}</span>
              {item.label}
            </button>
          ))}

          {/* Send Money CTA */}
          <button className="nav-cta" onClick={() => setShowTransfer(true)}>
            ↗ Send Money
          </button>
        </div>

        {/* Right cluster */}
        <div className="topnav-right">
          {/* Hub status */}
          <div className="status-pill">
            <span
              className={`status-dot ${hubStatus === "connected" ? "online" : hubStatus === "connecting" ? "pulse" : "offline"}`}
            />
            Hub {hubStatus}
          </div>

          {/* Admin badge */}
          {isAdmin && <span className="admin-badge">Admin</span>}

          {/* Loan button for customers */}
          {isCustomer && (
            <button className="signout-btn" onClick={() => setShowLoan(true)}>
              Apply Loan
            </button>
          )}

          {/* Avatar */}
          <button className="avatar-btn" title={displayName}>
            {initials}
          </button>

          {/* Sign out */}
          <button className="signout-btn" onClick={onLogout}>
            Sign Out
          </button>
        </div>

        {/* Hamburger — mobile only */}
        <button
          className={`nav-hamburger ${mobileMenuOpen ? "open" : ""}`}
          onClick={() => setMobileMenuOpen(o => !o)}
          aria-label="Menu"
        >
          <span /><span /><span />
        </button>
      </nav>

      {/* ── Mobile Menu ── */}
      <div className={`mobile-menu ${mobileMenuOpen ? "open" : ""}`}>
        <div className="mobile-menu-meta">
          <div className="mobile-meta-avatar">{initials}</div>
          <div>
            <div className="mobile-meta-name">{displayName}</div>
            <div className="mobile-meta-role">{user.role}</div>
          </div>
        </div>
        <div className="mobile-menu-links">
          {navItems.map(item => (
            <button
              key={item.id}
              className={`mobile-nav-link ${page === item.id ? "active" : ""}`}
              onClick={() => navigate(item.id)}
            >
              <span className="nav-link-icon">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
        <div className="mobile-menu-divider" />
        <div className="mobile-menu-actions">
          <div className="status-pill" style={{ marginBottom: 8 }}>
            <span className={`status-dot ${hubStatus === "connected" ? "online" : hubStatus === "connecting" ? "pulse" : "offline"}`} />
            Hub {hubStatus}
          </div>
          <button className="mobile-menu-cta" onClick={() => { setShowTransfer(true); setMobileMenuOpen(false); }}>
            ↗ Send Money
          </button>
          {isCustomer && (
            <button className="mobile-menu-cta" style={{ background: "#4338ca" }} onClick={() => { setShowLoan(true); setMobileMenuOpen(false); }}>
              Apply for Loan
            </button>
          )}
          <button className="mobile-menu-signout" onClick={onLogout}>Sign Out</button>
        </div>
      </div>

      {/* ── Main Content ── */}
      <main className="bms-main">
        <div className="bms-content">
          {/* Page Header */}
          <div className="page-header">
            <div className="page-header-left">
              <div className="page-eyebrow">
                {BANK_NAME} · {user.role.toUpperCase()}
              </div>
              <h1 className="page-title">{PAGE_TITLE[page] ?? "Dashboard"}</h1>
            </div>
          </div>

          {/* ── Dashboard ── */}
          {page === "dashboard" && (
            <div className="fade-up">
              {isCustomer && !user.accountId && (
                <div className="info-banner warning">
                  ⚠ Your account is pending assignment. Contact your bank
                  administrator.
                </div>
              )}

              {/* Balance card */}
              <div className="balance-card">
                <div className="balance-card-glow" />
                <div className="balance-card-glow-2" />
                <div className="balance-card-grid" />
                <div className="balance-content">
                  {isAdmin ? (
                    <>
                      <div className="balance-label">Bank Identity</div>
                      <div className="balance-amount">{BANK_NAME}</div>
                      <div className="balance-available">
                        BMS Network · {hubStatus === "connected" ? "✓ Hub Connected" : "⚠ Hub " + hubStatus}
                      </div>
                      <div className="balance-meta">
                        <div className="balance-meta-item">
                          <div className="balance-meta-label">Bank ID</div>
                          <div className="balance-meta-value">{BANK_ID}</div>
                        </div>
                        <div className="balance-meta-item">
                          <div className="balance-meta-label">IFSC Code</div>
                          <div className="balance-meta-value">{IFSC_CODE}</div>
                        </div>
                        <div className="balance-meta-item">
                          <div className="balance-meta-label">Network Banks</div>
                          <div className="balance-meta-value">{banks.length} connected</div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="balance-label">Available Balance</div>
                      <div className="balance-amount">{account ? fmt(balance) : "—"}</div>
                      {account && (
                        <div className="balance-available">
                          Minimum reserve: {fmt(500000)} · Available: {fmt(Math.max(0, balance - 500000))}
                        </div>
                      )}
                      <div className="balance-meta">
                        <div className="balance-meta-item">
                          <div className="balance-meta-label">Account</div>
                          <div className="balance-meta-value">
                            {maskedAccount}
                            {account && (
                              <button className="copy-btn" onClick={copyAccount}>
                                {copied ? "✓" : "Copy"}
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="balance-meta-item">
                          <div className="balance-meta-label">IFSC</div>
                          <div className="balance-meta-value">{account?.ifscCode ?? IFSC_CODE}</div>
                        </div>
                        <div className="balance-meta-item">
                          <div className="balance-meta-label">Bank ID</div>
                          <div className="balance-meta-value">{BANK_ID}</div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Stats grid */}
              <div className="stats-grid">
                {[
                  {
                    label: "Total In",
                    value: fmt(totalCredit),
                    icon: "↙",
                    accent: "green",
                  },
                  {
                    label: "Total Out",
                    value: fmt(totalDebit),
                    icon: "↗",
                    accent: "red",
                  },
                  {
                    label: "Transactions",
                    value: transactions.length,
                    icon: "⊟",
                    accent: "blue",
                  },
                  {
                    label: "Pending",
                    value: transactions.filter((t) => t.status === "pending")
                      .length,
                    icon: "◷",
                    accent: "amber",
                  },
                ].map((s) => (
                  <div key={s.label} className={`stat-card ${s.accent}`}>
                    <div className="stat-header">
                      <span className="stat-label">{s.label}</span>
                      <span className={`stat-icon ${s.accent}`}>{s.icon}</span>
                    </div>
                    <div className="stat-value">{s.value}</div>
                  </div>
                ))}
              </div>

              {/* Recent activity */}
              <div className="data-panel">
                <div className="data-panel-header">
                  <span className="data-panel-title">Recent Activity</span>
                  <button
                    className="view-all-btn"
                    onClick={() => navigate("transactions")}
                  >
                    View all
                  </button>
                </div>
                {transactions.length === 0 && (
                  <div className="empty-state">No transactions yet</div>
                )}
                {transactions.slice(0, 5).map((txn) => (
                  <div key={txn.id} className="txn-row">
                    <div className={`txn-icon ${txn.direction}`}>
                      {txn.direction === "credit" ? "↙" : "↗"}
                    </div>
                    <div className="txn-info">
                      <div className="txn-title">
                        {txn.direction === "credit"
                          ? `From ${txn.fromBankId}`
                          : `To ${txn.toBankId}`}
                      </div>
                      <div className="txn-sub">
                        <span className="mono-text" style={{ fontSize: 10 }}>
                          {txn.transactionId ?? txn.id}
                        </span>
                        <span className="txn-mode-tag">{txn.mode}</span>
                        <span>{fmtTime(txn.createdAt)}</span>
                      </div>
                    </div>
                    <div className="txn-amount">
                      <div className={`txn-amount-value ${txn.direction}`}>
                        {txn.direction === "credit" ? "+" : "-"}
                        {fmt(txn.amount)}
                      </div>
                    </div>
                    <StatusBadge status={txn.status} />
                  </div>
                ))}
              </div>

              {/* Admin quick links */}
              {isAdmin && (
                <div className="quick-links-grid" style={{ marginTop: 20 }}>
                  {[
                    {
                      label: "KYC Applications",
                      desc: "Review pending identity verifications",
                      icon: "◈",
                      page: "kyc",
                    },
                    {
                      label: "Loan Requests",
                      desc: "Approve or reject loan applications",
                      icon: "◎",
                      page: "loans_admin",
                    },
                    {
                      label: "Staff Directory",
                      desc: "Manage bank staff and departments",
                      icon: "◑",
                      page: "staff",
                    },
                  ].map((item) => (
                    <button
                      key={item.page}
                      className="quick-link-card"
                      onClick={() => navigate(item.page)}
                    >
                      <div className="quick-link-icon">{item.icon}</div>
                      <div>
                        <div className="quick-link-title">{item.label}</div>
                        <div className="quick-link-desc">{item.desc}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ── Admin pages ── */}
          {page === "accounts" && isAdmin && <AdminAccountsPage />}
          {page === "customers" && isAdmin && <AdminCustomersPage />}
          {page === "kyc" && isAdmin && <AdminKycPage />}
          {page === "loans_admin" && isAdmin && <AdminLoansPage />}
          {page === "staff" && isAdmin && <AdminStaffPage />}

          {/* ── Transactions ── */}
          {page === "transactions" && (
            <div className="fade-up">
              <div className="data-panel">
                <div className="data-panel-header">
                  <div className="filter-tabs">
                    {["all", "completed", "pending", "failed"].map((f) => (
                      <button
                        key={f}
                        className={`filter-tab ${filterStatus === f ? "active" : ""}`}
                        onClick={() => setFilterStatus(f)}
                      >
                        {f === "all" ? `All (${transactions.length})` : f}
                      </button>
                    ))}
                  </div>
                </div>
                {filteredTxns.map((txn) => (
                  <div key={txn.id} className="txn-row">
                    <div className={`txn-icon ${txn.direction}`}>
                      {txn.direction === "credit" ? "↙" : "↗"}
                    </div>
                    <div className="txn-info">
                      <div className="txn-title">
                        {txn.direction === "credit"
                          ? `Received from ${txn.fromBankId}`
                          : `Sent to ${txn.toBankId}`}
                      </div>
                      <div className="txn-sub">
                        <span className="mono-text" style={{ fontSize: 10 }}>
                          {txn.transactionId ?? txn.id}
                        </span>
                        <span className="txn-mode-tag">{txn.mode}</span>
                        <span>{fmtTime(txn.createdAt)}</span>
                      </div>
                      {txn.failureReason && (
                        <div className="txn-failure">⚠ {txn.failureReason}</div>
                      )}
                    </div>
                    <div className="txn-amount">
                      <div className={`txn-amount-value ${txn.direction}`}>
                        {txn.direction === "credit" ? "+" : "-"}
                        {fmt(txn.amount)}
                      </div>
                    </div>
                    <StatusBadge status={txn.status} />
                  </div>
                ))}
                {filteredTxns.length === 0 && (
                  <div className="empty-state">No transactions found</div>
                )}
              </div>
            </div>
          )}

          {/* ── Customer: My Loans ── */}
          {page === "loans" && isCustomer && (
            <div className="fade-up">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 20,
                }}
              >
                <span className="data-panel-meta">
                  {loans.length} LOAN APPLICATION{loans.length !== 1 ? "S" : ""}
                </span>
                <button className="nav-cta" onClick={() => setShowLoan(true)}>
                  + Apply for Loan
                </button>
              </div>
              {loans.length === 0 && (
                <div
                  className="card"
                  style={{ padding: 52, textAlign: "center" }}
                >
                  <div style={{ fontSize: 32, marginBottom: 12 }}>◎</div>
                  <div
                    style={{
                      fontFamily: "var(--font-display)",
                      fontStyle: "italic",
                      fontSize: 18,
                      color: "var(--platinum)",
                      marginBottom: 6,
                    }}
                  >
                    No loan applications
                  </div>
                  <div className="data-panel-meta">
                    Apply for a personal, home, or business loan above.
                  </div>
                </div>
              )}
              {loans.map((loan) => (
                <div
                  key={loan.id}
                  className="card"
                  style={{ padding: 22, marginBottom: 12 }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontFamily: "var(--font-display)",
                          fontStyle: "italic",
                          fontSize: 22,
                          color: "var(--platinum)",
                          marginBottom: 4,
                        }}
                      >
                        {fmt(loan.amountPaise)}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--platinum-faint)",
                          fontFamily: "var(--font-mono)",
                          marginBottom: 6,
                        }}
                      >
                        {loan.purpose} · {loan.tenureMonths} months · 12% p.a.
                      </div>
                      <div
                        style={{ fontSize: 11, color: "var(--platinum-faint)" }}
                      >
                        Applied {fmtTime(loan.submittedAt)}
                      </div>
                    </div>
                    <StatusBadge status={loan.status} />
                  </div>
                  {loan.status === "approved" && (
                    <div
                      style={{
                        marginTop: 14,
                        paddingTop: 14,
                        borderTop: "1px solid var(--border-subtle)",
                        fontSize: 12,
                        color: "var(--green)",
                        fontWeight: 500,
                      }}
                    >
                      ✓ Loan amount has been credited to your account
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* ── Network ── */}
          {page === "network" && (
            <div className="fade-up">
              <div className="network-grid">
                <div className="card" style={{ padding: 22 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: "var(--platinum)",
                      marginBottom: 16,
                    }}
                  >
                    Hub Connection
                  </div>
                  {[
                    {
                      label: "Hub Auth",
                      value:
                        hubStatus === "connected" ? "Authenticated" : hubStatus,
                      ok: hubStatus === "connected",
                    },
                    { label: "Bank ID", value: BANK_ID, ok: true },
                    {
                      label: "Incoming Listener",
                      value: listenerActive ? "Active" : "Off",
                      ok: listenerActive,
                    },
                    {
                      label: "Status Listener",
                      value: listenerActive ? "Active" : "Off",
                      ok: listenerActive,
                    },
                  ].map((item) => (
                    <div key={item.label} className="network-item">
                      <span className="network-item-label">{item.label}</span>
                      <span
                        className={`network-item-value ${item.ok ? "ok" : "error"}`}
                      >
                        <span
                          className="network-dot"
                          style={{
                            background: item.ok ? "var(--green)" : "var(--red)",
                          }}
                        />
                        {item.value}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="card" style={{ padding: 22 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: "var(--platinum)",
                      marginBottom: 16,
                    }}
                  >
                    Network Banks ({banks.length})
                  </div>
                  {banks.length === 0 && (
                    <div className="empty-state" style={{ padding: 16 }}>
                      No banks registered
                    </div>
                  )}
                  {banks.map((bank) => (
                    <div key={bank.bankId} className="network-item">
                      <div>
                        <div
                          style={{
                            fontWeight: 500,
                            fontSize: 13,
                            color: "var(--platinum)",
                          }}
                        >
                          {bank.bankName}
                        </div>
                        <div
                          className="mono-text"
                          style={{
                            fontSize: 10,
                            color: "var(--platinum-faint)",
                          }}
                        >
                          {bank.bankId}
                        </div>
                      </div>
                      <span
                        className={`bank-tag ${bank.bankId === BANK_ID ? "account-tag-you" : "account-tag-active"}`}
                      >
                        {bank.bankId === BANK_ID ? "YOU" : "ACTIVE"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="arch-panel">
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: "var(--platinum-faint)",
                    letterSpacing: 2,
                    textTransform: "uppercase",
                    marginBottom: 18,
                  }}
                >
                  Architecture
                </div>
                <div className="arch-grid">
                  {[
                    {
                      icon: "▣",
                      title: "Private DB",
                      desc: "Customers, balances, KYC — fully isolated",
                    },
                    {
                      icon: "⊕",
                      title: "BMS Hub",
                      desc: "Message relay only — no sensitive data stored",
                    },
                    {
                      icon: "◉",
                      title: "Partner Banks",
                      desc: "Independent private DBs via shared hub",
                    },
                  ].map((item) => (
                    <div key={item.title} className="arch-item">
                      <div
                        className="arch-item-icon"
                        style={{ color: "var(--accent-primary)" }}
                      >
                        {item.icon}
                      </div>
                      <div className="arch-item-title">{item.title}</div>
                      <div className="arch-item-desc">{item.desc}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
      
      {showTransfer && (
  <TransferModal
    banks={banks}
    onClose={() => setShowTransfer(false)}
    onSend={handleSend}
    onSendIntra={handleSendIntra}
  />
)}
      {showLoan && account && (
        <LoanModal
          account={account}
          user={user}
          onClose={() => setShowLoan(false)}
        />
      )}
      {toast && (
        <Toast
          msg={toast.msg}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}