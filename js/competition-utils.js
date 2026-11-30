(function (root, factory) {
  const api = factory();
  root.SYDFCompetition = api;
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ALLOWED_METHODS = ["JazzCash", "EasyPaisa", "Cash"];
  const ALLOWED_GENDERS = ["Male", "Female"];

  // Fixed 2-digit prefix per gender (42xx Male, 72xx Female) — never starts with 1, 2, or 3,
  // with strictly +1 serial increments on the remaining digits for each subsequent applicant.
  const GENDER_ROLL_BANDS = {
    Male: { code: "M", fixedPrefix: "42", seedMin: 4211, seedMax: 4249, trackMin: 4201, maxNum: 4999 },
    Female: { code: "F", fixedPrefix: "72", seedMin: 7211, seedMax: 7249, trackMin: 7201, maxNum: 7999 },
  };

  const DEFAULT_PAYMENT_ACCOUNTS = {
    jazzcash: "03441667794",
    easypaisa: "03449746411",
  };

  function cleanPhoneMatch(raw) {
    return String(raw || "").replace(/[^\d+]/g, "").trim();
  }

  function extractPaymentNumbersFromDescription(description, defaults) {
    const fallback = defaults || DEFAULT_PAYMENT_ACCOUNTS;
    const text = String(description || "");
    const jcMatch = text.match(
      /jazz\s*cash\s*(?:no|number|#|ac|account)?\s*[:\-]?\s*([+0-9][0-9\s-]{8,15})/i,
    );
    const epMatch = text.match(
      /easy\s*paisa\s*(?:no|number|#|ac|account)?\s*[:\-]?\s*([+0-9][0-9\s-]{8,15})/i,
    );
    const jazzcash =
      (jcMatch && cleanPhoneMatch(jcMatch[1])) ||
      fallback.jazzcash ||
      DEFAULT_PAYMENT_ACCOUNTS.jazzcash;
    const easypaisa =
      (epMatch && cleanPhoneMatch(epMatch[1])) ||
      fallback.easypaisa ||
      DEFAULT_PAYMENT_ACCOUNTS.easypaisa;
    return { jazzcash, easypaisa };
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isPaidCompetition(comp) {
    return Number((comp && comp.reg_fee) || 0) > 0;
  }

  function formatFeeLabel(fee) {
    const amount = Number(fee || 0);
    return amount > 0 ? "Rs. " + amount.toLocaleString("en-PK") : "Free";
  }

  function validateCompetitionPayment({ regFee, paymentMethod, transactionId }) {
    const amount = Number(regFee || 0);
    if (amount <= 0) {
      return { valid: true, method: "Free", transactionId: null };
    }

    const method = String(paymentMethod || "").trim();
    const trx = String(transactionId || "").trim();

    if (!ALLOWED_METHODS.includes(method)) {
      return {
        valid: false,
        error: "Please select a payment method (JazzCash, EasyPaisa, or Cash).",
      };
    }

    if (method === "Cash") {
      return {
        valid: true,
        method: "Cash",
        transactionId: trx || "CASH",
      };
    }

    if (trx.length < 4) {
      return {
        valid: false,
        error: "Please enter a valid Transaction ID (at least 4 characters).",
      };
    }

    return {
      valid: true,
      method,
      transactionId: trx,
    };
  }

  function normalizeGender(value) {
    const raw = String(value || "").trim().toLowerCase();
    if (raw === "male" || raw === "m") return "Male";
    if (raw === "female" || raw === "f") return "Female";
    return "";
  }

  function inferGenderFromRegistration(reg) {
    const explicit = normalizeGender(reg && reg.gender);
    if (explicit) return explicit;
    const roll = String((reg && reg.roll_no) || "").toUpperCase();
    if (/-M-\d{4}$/.test(roll)) return "Male";
    if (/-F-\d{4}$/.test(roll)) return "Female";
    return "-";
  }

  function generateSerialRollNumber({ category, gender, existingRollNos, randomFn }) {
    const normGender = normalizeGender(gender);
    if (!normGender) {
      throw new Error("Please select gender (Male or Female).");
    }
    const band = GENDER_ROLL_BANDS[normGender];
    const cleanCat = String(category || "GEN")
      .replace(/[^a-zA-Z0-9]/g, "")
      .substring(0, 3)
      .toUpperCase() || "GEN";
    const prefix = `SYDF-${cleanCat}-${band.code}-`;

    const existingList = Array.isArray(existingRollNos) ? existingRollNos : [];
    const usedNums = new Set();
    let maxSerial = 0;

    // Only track roll numbers matching this gender's fixed 2-digit serial band
    // so legacy random roll numbers cannot jump into another band or overflow 4 digits.
    const pattern = new RegExp(`-${band.code}-(\\d{4})$`, "i");
    existingList.forEach((raw) => {
      const roll = String(raw || "").trim();
      const match = roll.match(pattern);
      if (!match) return;
      const num = parseInt(match[1], 10);
      if (num >= band.trackMin && num <= band.maxNum) {
        usedNums.add(num);
        if (num > maxSerial) maxSerial = num;
      }
    });

    let nextNum;
    if (maxSerial > 0) {
      nextNum = maxSerial + 1;
      if (nextNum > band.maxNum) {
        nextNum = band.trackMin;
        while (usedNums.has(nextNum) && nextNum <= band.maxNum) {
          nextNum++;
        }
      }
    } else {
      const rand = typeof randomFn === "function" ? randomFn() : Math.random();
      const clampedRand = Math.min(0.999999999, Math.max(0, Number(rand) || 0));
      const span = band.seedMax - band.seedMin + 1;
      nextNum = band.seedMin + Math.floor(clampedRand * span);
    }

    while (usedNums.has(nextNum) && nextNum < band.maxNum) {
      nextNum++;
    }

    return `${prefix}${nextNum}`;
  }

  function buildRegistrationPayload({ comp, formValues, rollNo, payment }) {
    const paid = isPaidCompetition(comp);
    const normGender = normalizeGender(formValues.gender);
    const base = {
      competition_id: comp.id,
      roll_no: rollNo,
      full_name: String(formValues.fullName || "").trim(),
      father_name: String(formValues.fatherName || "").trim(),
      school_name: String(formValues.schoolName || "").trim() || null,
      class_grade: String(formValues.classGrade || "").trim() || null,
      contact: String(formValues.contact || "").trim(),
      email: String(formValues.email || "").trim() || null,
      cnic_bform: String(formValues.cnic || "").trim() || null,
      city: String(formValues.city || "").trim(),
    };

    const fullPayload = {
      ...base,
      ...(normGender ? { gender: normGender } : {}),
      payment_method: paid ? payment.method : "Free",
      transaction_id: paid ? payment.transactionId : null,
      payment_status: paid ? "Pending" : "Verified",
      status: paid ? "Pending" : "Approved",
    };

    const fallbackPayload = {
      ...base,
      status: paid
        ? `Pending | ${payment.method} | Trx: ${payment.transactionId}`
        : "Approved",
    };

    return { fullPayload, fallbackPayload };
  }

  function parseRegistrationPayment(reg) {
    const rawStatus = String((reg && reg.status) || "Pending").trim();
    let status = rawStatus;
    let method = (reg && reg.payment_method) || "";
    let transactionId = (reg && reg.transaction_id) || "";
    let paymentStatus = (reg && reg.payment_status) || "";
    let encodedInStatus = false;

    if (rawStatus.includes("|")) {
      const parts = rawStatus.split("|").map((p) => p.trim());
      status = parts[0] || "Pending";
      if (!method && parts[1]) method = parts[1];
      if (!transactionId && parts[2]) {
        transactionId = parts[2].replace(/^Trx:\s*/i, "").trim();
      }
      encodedInStatus = true;
    }

    const norm = status.toLowerCase();
    if (norm === "approved" || norm === "verified") {
      status = "Approved";
      if (!paymentStatus) paymentStatus = "Verified";
    } else if (norm === "rejected") {
      status = "Rejected";
      if (!paymentStatus) paymentStatus = "Rejected";
    } else {
      status = "Pending";
      if (!paymentStatus) paymentStatus = "Pending";
    }

    return {
      status,
      paymentStatus,
      method: method || (status === "Approved" && !transactionId ? "Free / N/A" : "-"),
      transactionId: transactionId || "-",
      encodedInStatus,
    };
  }

  function buildVerificationUpdate(reg, targetStatus) {
    const parsed = parseRegistrationPayment(reg);
    const nextPayStatus =
      targetStatus === "Approved"
        ? "Verified"
        : targetStatus === "Rejected"
          ? "Rejected"
          : "Pending";

    const fullUpdate = {
      status: targetStatus,
      payment_status: nextPayStatus,
    };

    const hasProofMeta =
      parsed.method && parsed.method !== "-" && parsed.method !== "Free / N/A";

    const fallbackUpdate = {
      status:
        parsed.encodedInStatus && hasProofMeta
          ? `${targetStatus} | ${parsed.method} | Trx: ${parsed.transactionId}`
          : targetStatus,
    };

    return { fullUpdate, fallbackUpdate };
  }

  function isMissingColumnError(error) {
    if (!error) return false;
    const code = String(error.code || "");
    const msg = String(error.message || "").toLowerCase();
    return (
      code === "PGRST204" ||
      code === "42703" ||
      (msg.includes("column") &&
        (msg.includes("does not exist") || msg.includes("could not find")))
    );
  }

  function canAccessDownloads(reg) {
    if (!reg) return false;
    const parsed = parseRegistrationPayment(reg);
    return parsed.status === "Approved";
  }

  function buildApplicantsPdfRows(applicants, compLookup) {
    const list = Array.isArray(applicants) ? applicants : [];
    const lookup = compLookup && typeof compLookup === "object" ? compLookup : null;
    return list.map((r, idx) => {
      const p = parseRegistrationPayment(r);
      const statusLabel =
        p.status === "Approved"
          ? "Verified"
          : p.status === "Rejected"
            ? "Rejected"
            : "Pending";
      const instParts = [];
      if (r && r.school_name) instParts.push(String(r.school_name).trim());
      if (r && r.city) instParts.push(String(r.city).trim());
      const instText = instParts.join(" / ") || "-";
      const compName =
        (r && r.competition_title) ||
        (lookup && r && r.competition_id != null && lookup[String(r.competition_id)]) ||
        "-";

      return {
        index: String(idx + 1),
        rollNo: (r && r.roll_no) || "-",
        fullName: (r && r.full_name) || "-",
        fatherName: (r && r.father_name) || "-",
        gender: inferGenderFromRegistration(r),
        institutionCity: instText,
        classGrade: (r && r.class_grade) || "-",
        contact: (r && r.contact) || "-",
        cnic: (r && r.cnic_bform) || "-",
        method: p.method || "-",
        transactionId: p.transactionId || "-",
        status: statusLabel,
        competitionTitle: compName,
      };
    });
  }

  return {
    ALLOWED_METHODS,
    ALLOWED_GENDERS,
    GENDER_ROLL_BANDS,
    DEFAULT_PAYMENT_ACCOUNTS,
    extractPaymentNumbersFromDescription,
    escapeHtml,
    isPaidCompetition,
    formatFeeLabel,
    normalizeGender,
    inferGenderFromRegistration,
    generateSerialRollNumber,
    validateCompetitionPayment,
    buildRegistrationPayload,
    parseRegistrationPayment,
    buildVerificationUpdate,
    isMissingColumnError,
    canAccessDownloads,
    buildApplicantsPdfRows,
  };
});
