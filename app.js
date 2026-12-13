/**
 * Thandanani Day Care (uThando_dayCare) Client Application
 *
 * Security & Resilience:
 *  - Uses `document.createElement` + `textContent` exclusively (zero raw `innerHTML`
 *    interpolation of user-provided strings) to prevent stored XSS.
 *  - Connects to the local Node/JSON API (`/api/enrollments`, `/api/auth/login`)
 *    when running via `npm start`, and transparently falls back to `localStorage`
 *    in static GitHub Pages / offline demo mode.
 *  - Protects the Admin Panel behind staff authentication before rendering records.
 */
(() => {
  const domain = window.DayCareDomain;
  const STORAGE_KEY = "thandanani_enrollments_v2";
  const LEGACY_KEY = "children";
  const SESSION_KEY = "thandanani_admin_session_v1";

  function safeReadLocalRecords() {
    try {
      const current = localStorage.getItem(STORAGE_KEY);
      if (current) {
        const parsed = JSON.parse(current);
        if (Array.isArray(parsed)) return parsed;
      }
      // Migrate legacy records safely if present
      const legacy = localStorage.getItem(LEGACY_KEY);
      if (legacy) {
        const parsedLegacy = JSON.parse(legacy);
        if (Array.isArray(parsedLegacy)) {
          return parsedLegacy.map((item, idx) => ({
            id: item.id || `LEGACY-${idx + 1}`,
            name: String(item.name || ""),
            age: Number(item.age) || 2,
            gender: String(item.gender || "Other"),
            guardianName: String(item.guardianName || "Parent/Guardian"),
            parentEmail: String(item.parentEmail || ""),
            contact: String(item.contact || ""),
            emergencyContact: String(item.emergencyContact || item.contact || ""),
            allergies: String(item.allergies || "None"),
            startDate: String(item.startDate || ""),
            price: Number(item.price) || domain.calculateMonthlyFee(item.age),
            status: domain.VALID_STATUSES.includes(item.status) ? item.status : "Pending",
          }));
        }
      }
    } catch {
      return [];
    }
    return [];
  }

  function safeWriteLocalRecords(records) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    } catch {
      // Ignore storage quota errors
    }
  }

  function getStoredSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setStoredSession(session) {
    try {
      if (!session) sessionStorage.removeItem(SESSION_KEY);
      else sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      // Ignore sessionStorage errors
    }
  }

  async function detectApiAvailable() {
    if (window.location.protocol === "file:") return false;
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      return res.ok;
    } catch {
      return false;
    }
  }

  function setBanner(el, message, type) {
    if (!el) return;
    el.textContent = message;
    el.className = `status-banner status-${type}`;
    el.hidden = !message;
  }

  /* ========================= Registration Page ========================= */
  function initRegisterPage() {
    const form = document.getElementById("registerForm");
    if (!form) return;

    const ageSelect = document.getElementById("age");
    const feePreview = document.getElementById("liveFeePreview");
    const feedback = document.getElementById("formFeedback");
    const termsBtn = document.getElementById("openTermsBtn");
    const termsDialog = document.getElementById("termsModal");
    const closeTermsBtn = document.getElementById("closeTermsBtn");

    const updateFeePreview = () => {
      if (!feePreview || !ageSelect) return;
      const fee = domain.calculateMonthlyFee(ageSelect.value);
      feePreview.textContent = fee > 0
        ? `Estimated Monthly Fee: ${domain.formatZar(fee)} / month`
        : "Select child's age to calculate the monthly ZAR fee.";
    };

    ageSelect?.addEventListener("change", updateFeePreview);
    updateFeePreview();

    if (termsBtn && termsDialog) {
      termsBtn.addEventListener("click", () => {
        if (typeof termsDialog.showModal === "function") termsDialog.showModal();
        else termsDialog.setAttribute("open", "true");
      });
      closeTermsBtn?.addEventListener("click", () => {
        if (typeof termsDialog.close === "function") termsDialog.close();
        else termsDialog.removeAttribute("open");
      });
    }

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const checkedGender = document.querySelector("input[name='gender']:checked");
      const payload = {
        childName: document.getElementById("childName")?.value || "",
        age: document.getElementById("age")?.value || "",
        gender: checkedGender ? checkedGender.value : "",
        guardianName: document.getElementById("guardianName")?.value || "",
        parentEmail: document.getElementById("parentEmail")?.value || "",
        parentContact: document.getElementById("parentContact")?.value || "",
        emergencyContact: document.getElementById("emergencyContact")?.value || "",
        allergies: document.getElementById("allergies")?.value || "",
        startDate: document.getElementById("startDate")?.value || "",
        agreed: Boolean(document.getElementById("agree")?.checked),
      };

      const validation = domain.validateEnrollment(payload);
      if (!validation.valid) {
        setBanner(feedback, validation.errors[0], "error");
        return;
      }

      const apiUp = await detectApiAvailable();
      if (apiUp) {
        try {
          const res = await fetch("/api/enrollments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          if (!res.ok) {
            setBanner(feedback, (data.errors && data.errors[0]) || data.error || "Failed to save registration.", "error");
            return;
          }
          setBanner(
            feedback,
            `Registration saved for ${data.record.name} (${domain.formatZar(data.record.price)}/month). Ref: ${data.record.id}`,
            "success",
          );
          form.reset();
          updateFeePreview();
          return;
        } catch {
          // Fall through to localStorage backup
        }
      }

      const existing = safeReadLocalRecords();
      existing.unshift(validation.record);
      safeWriteLocalRecords(existing);
      setBanner(
        feedback,
        `Registration saved locally (offline mode) for ${validation.record.name} (${domain.formatZar(validation.record.price)}/month).`,
        "success",
      );
      form.reset();
      updateFeePreview();
    });
  }

  /* ========================= Admin Panel Page ========================= */
  function initAdminPage() {
    const loginSection = document.getElementById("adminLoginSection");
    const dashboardSection = document.getElementById("adminDashboard");
    const loginForm = document.getElementById("adminLoginForm");
    const loginFeedback = document.getElementById("loginFeedback");
    const logoutBtn = document.getElementById("logoutBtn");
    const modeBadge = document.getElementById("storageModeBadge");
    const tableBody = document.querySelector("#recordsTable tbody");
    const emptyState = document.getElementById("emptyState");
    const searchInput = document.getElementById("searchInput");
    const ageFilter = document.getElementById("ageFilter");
    const statusFilter = document.getElementById("statusFilter");
    const exportCsvBtn = document.getElementById("exportCsvBtn");
    const totalCountEl = document.getElementById("statTotal");
    const monthlyRevEl = document.getElementById("statRevenue");

    if (!loginSection || !dashboardSection || !tableBody) return;

    let apiAvailable = false;
    let allRecords = [];

    function renderRows() {
      const query = (searchInput?.value || "").trim().toLowerCase();
      const ageVal = ageFilter?.value || "all";
      const statusVal = statusFilter?.value || "all";

      const filtered = allRecords.filter((r) => {
        const matchesQuery =
          !query ||
          String(r.name).toLowerCase().includes(query) ||
          String(r.guardianName || "").toLowerCase().includes(query) ||
          String(r.contact).toLowerCase().includes(query);
        const ageNum = Number(r.age);
        const matchesAge =
          ageVal === "all" ||
          (ageVal === "2-3" && ageNum <= 3) ||
          (ageVal === "4-5" && ageNum >= 4 && ageNum <= 5) ||
          (ageVal === "6+" && ageNum >= 6);
        const matchesStatus = statusVal === "all" || (r.status || "Pending") === statusVal;
        return matchesQuery && matchesAge && matchesStatus;
      });

      if (totalCountEl) totalCountEl.textContent = String(filtered.length);
      if (monthlyRevEl) {
        const rev = filtered.reduce((sum, r) => sum + (Number(r.price) || 0), 0);
        monthlyRevEl.textContent = domain.formatZar(rev);
      }

      // Clear tbody safely without innerHTML
      while (tableBody.firstChild) {
        tableBody.removeChild(tableBody.firstChild);
      }

      if (emptyState) {
        emptyState.hidden = filtered.length > 0;
      }

      filtered.forEach((record) => {
        const tr = document.createElement("tr");

        const cells = [
          record.name,
          String(record.age),
          record.gender,
          record.guardianName || "—",
          record.contact,
          record.allergies || "None",
          domain.formatZar(record.price),
        ];

        cells.forEach((value) => {
          const td = document.createElement("td");
          td.textContent = value;
          tr.appendChild(td);
        });

        // Status dropdown cell
        const statusTd = document.createElement("td");
        const statusSelect = document.createElement("select");
        statusSelect.className = "table-select";
        statusSelect.setAttribute("aria-label", `Status for ${record.name}`);
        domain.VALID_STATUSES.forEach((st) => {
          const opt = document.createElement("option");
          opt.value = st;
          opt.textContent = st;
          if ((record.status || "Pending") === st) opt.selected = true;
          statusSelect.appendChild(opt);
        });
        statusSelect.addEventListener("change", () => handleStatusUpdate(record.id, statusSelect.value));
        statusTd.appendChild(statusSelect);
        tr.appendChild(statusTd);

        // Actions cell
        const actionTd = document.createElement("td");
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn-danger-sm";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", () => handleDeleteRecord(record.id));
        actionTd.appendChild(delBtn);
        tr.appendChild(actionTd);

        tableBody.appendChild(tr);
      });
    }

    async function loadRecords() {
      const session = getStoredSession();
      if (!session) return;

      if (apiAvailable && session.mode === "api") {
        const res = await fetch("/api/enrollments", {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        if (res.status === 401) {
          setStoredSession(null);
          showLogin();
          return;
        }
        const data = await res.json();
        allRecords = Array.isArray(data.records) ? data.records : [];
      } else {
        allRecords = safeReadLocalRecords();
      }
      renderRows();
    }

    async function handleStatusUpdate(id, nextStatus) {
      const session = getStoredSession();
      if (apiAvailable && session?.mode === "api") {
        await fetch(`/api/enrollments/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify({ status: nextStatus }),
        });
      }
      allRecords = allRecords.map((r) => (r.id === id ? { ...r, status: nextStatus } : r));
      if (!apiAvailable || session?.mode !== "api") {
        safeWriteLocalRecords(allRecords);
      }
      renderRows();
    }

    async function handleDeleteRecord(id) {
      const session = getStoredSession();
      if (apiAvailable && session?.mode === "api") {
        await fetch(`/api/enrollments/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${session.token}` },
        });
      }
      allRecords = allRecords.filter((r) => r.id !== id);
      if (!apiAvailable || session?.mode !== "api") {
        safeWriteLocalRecords(allRecords);
      }
      renderRows();
    }

    function showLogin() {
      loginSection.hidden = false;
      dashboardSection.hidden = true;
    }

    async function showDashboard() {
      loginSection.hidden = true;
      dashboardSection.hidden = false;
      if (modeBadge) {
        const session = getStoredSession();
        modeBadge.textContent =
          session?.mode === "api" ? "Live Server API + JSON Store" : "Offline Browser Sandbox";
      }
      await loadRecords();
    }

    loginForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = (document.getElementById("adminUsername")?.value || "").trim();
      const password = document.getElementById("adminPassword")?.value || "";

      if (apiAvailable) {
        try {
          const res = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username, password }),
          });
          const data = await res.json();
          if (!res.ok) {
            setBanner(loginFeedback, data.error || "Invalid staff credentials.", "error");
            return;
          }
          setStoredSession({ mode: "api", token: data.token, username: data.username });
          setBanner(loginFeedback, "", "info");
          await showDashboard();
          return;
        } catch {
          // Fall through to sandbox login check
        }
      }

      if (username === "admin" && password === "thandanani2026") {
        setStoredSession({ mode: "local", username });
        setBanner(loginFeedback, "", "info");
        await showDashboard();
      } else {
        setBanner(
          loginFeedback,
          "Invalid credentials. Demo staff login: admin / thandanani2026",
          "error",
        );
      }
    });

    logoutBtn?.addEventListener("click", async () => {
      const session = getStoredSession();
      if (apiAvailable && session?.token) {
        await fetch("/api/auth/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${session.token}` },
        }).catch(() => {});
      }
      setStoredSession(null);
      showLogin();
    });

    searchInput?.addEventListener("input", renderRows);
    ageFilter?.addEventListener("change", renderRows);
    statusFilter?.addEventListener("change", renderRows);

    exportCsvBtn?.addEventListener("click", () => {
      const csv = domain.recordsToCsv(allRecords);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "thandanani-enrollments.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });

    detectApiAvailable().then((up) => {
      apiAvailable = up;
      if (getStoredSession()) {
        showDashboard();
      } else {
        showLogin();
      }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initRegisterPage();
    initAdminPage();
  });
})();
