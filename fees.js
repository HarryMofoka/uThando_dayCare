/**
 * Shared domain logic for Thandanani Day Care (uThando_dayCare).
 * Loaded as a classic script in the browser (attaching `window.DayCareDomain`)
 * and imported/evaluated in Node.js automated tests.
 */
(function initDayCareDomain(globalScope) {
  const FEE_TIERS = [
    { id: "toddlers", label: "Toddlers (Age 2–3)", minAge: 2, maxAge: 3, monthlyZar: 1000 },
    { id: "preschool", label: "Pre-School (Age 4–5)", minAge: 4, maxAge: 5, monthlyZar: 1200 },
    { id: "grade-r", label: "Grade R Prep (Age 6+)", minAge: 6, maxAge: 12, monthlyZar: 1500 },
  ];

  const VALID_STATUSES = ["Pending", "Approved", "Paid"];

  /**
   * Computes monthly fee in ZAR from child's age.
   * @param {number|string} ageValue
   * @returns {number}
   */
  function calculateMonthlyFee(ageValue) {
    const age = Number(ageValue);
    if (!Number.isFinite(age) || age < 2) return 0;
    if (age <= 3) return 1000;
    if (age <= 5) return 1200;
    return 1500;
  }

  /**
   * Formats a ZAR currency amount (e.g. R1,200).
   */
  function formatZar(amount) {
    const num = Number(amount) || 0;
    return `R${num.toLocaleString("en-ZA")}`;
  }

  /**
   * Validates a South African mobile/landline phone number (e.g. 0821234567 or +27821234567).
   */
  function isValidSaPhone(phone) {
    const cleaned = String(phone || "").replace(/[\s-]/g, "");
    return /^(\+27|0)[1-8][0-9]{8}$/.test(cleaned);
  }

  /**
   * Validates an enrollment payload before persistence.
   */
  function validateEnrollment(payload) {
    const errors = [];
    const childName = String(payload.childName || "").trim();
    const age = Number(payload.age);
    const gender = String(payload.gender || "").trim();
    const guardianName = String(payload.guardianName || "").trim();
    const parentEmail = String(payload.parentEmail || "").trim();
    const parentContact = String(payload.parentContact || "").trim();
    const emergencyContact = String(payload.emergencyContact || "").trim();
    const startDate = String(payload.startDate || "").trim();

    if (childName.length < 2) errors.push("Child's full name must be at least 2 characters.");
    if (!Number.isFinite(age) || age < 2 || age > 10) errors.push("Please select a valid child age.");
    if (!["Male", "Female", "Other"].includes(gender)) errors.push("Please select a gender.");
    if (guardianName.length < 2) errors.push("Parent/guardian name is required.");
    if (parentEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmail)) {
      errors.push("Please provide a valid parent email address.");
    }
    if (!isValidSaPhone(parentContact)) {
      errors.push("Parent contact must be a valid South African phone number (e.g. 0821234567).");
    }
    if (!isValidSaPhone(emergencyContact)) {
      errors.push("Emergency contact must be a valid South African phone number.");
    }
    if (!startDate) errors.push("Preferred start date is required.");
    if (payload.agreed !== true) {
      errors.push("You must accept the Terms & Conditions and POPIA Privacy Notice.");
    }

    return {
      valid: errors.length === 0,
      errors,
      record: {
        id: payload.id || `ENR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        name: childName,
        age,
        gender,
        guardianName,
        parentEmail,
        contact: parentContact,
        emergencyContact,
        allergies: String(payload.allergies || "None").trim() || "None",
        startDate,
        price: calculateMonthlyFee(age),
        status: VALID_STATUSES.includes(payload.status) ? payload.status : "Pending",
        createdAt: payload.createdAt || new Date().toISOString(),
      },
    };
  }

  /**
   * Neutralizes CSV formula injection and quotes fields safely.
   */
  function escapeCsvCell(value) {
    let str = String(value ?? "");
    if (/^[=+\-@]/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  }

  function recordsToCsv(records) {
    const headers = [
      "ID",
      "Child Name",
      "Age",
      "Gender",
      "Guardian",
      "Parent Email",
      "Parent Contact",
      "Emergency Contact",
      "Allergies/Notes",
      "Start Date",
      "Monthly Fee (ZAR)",
      "Status",
    ];
    const rows = records.map((r) =>
      [
        r.id,
        r.name,
        r.age,
        r.gender,
        r.guardianName || "",
        r.parentEmail || "",
        r.contact,
        r.emergencyContact || "",
        r.allergies || "None",
        r.startDate || "",
        r.price,
        r.status || "Pending",
      ]
        .map(escapeCsvCell)
        .join(","),
    );
    return [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
  }

  const api = {
    FEE_TIERS,
    VALID_STATUSES,
    calculateMonthlyFee,
    formatZar,
    isValidSaPhone,
    validateEnrollment,
    recordsToCsv,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    globalScope.DayCareDomain = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
