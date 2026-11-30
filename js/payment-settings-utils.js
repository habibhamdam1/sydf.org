(function (root, factory) {
  const api = factory();
  root.SYDFPaymentSettings = api;
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DEFAULT_CLOSED_MESSAGE =
    "Registrations are currently closed by the administration. Please check back later or contact us for more details.";

  function cleanStr(value) {
    return String(value == null ? "" : value).trim();
  }

  function settingsArrayToMap(rows) {
    if (!rows) return {};
    if (!Array.isArray(rows) && typeof rows === "object") {
      const out = {};
      Object.keys(rows).forEach((k) => {
        out[k] = rows[k] == null ? "" : String(rows[k]);
      });
      return out;
    }
    const map = {};
    rows.forEach((item) => {
      if (item && item.key) {
        map[String(item.key)] = item.value == null ? "" : String(item.value);
      }
    });
    return map;
  }

  function resolvePaymentAccounts(settingsOrRows) {
    const map = settingsArrayToMap(settingsOrRows);
    const fallbackTitle = cleanStr(map.account_title) || "SYDF";

    const jazzcash = cleanStr(map.jazzcash);
    const jazzcashTitle = cleanStr(map.jazzcash_title) || fallbackTitle;

    const easypaisa = cleanStr(map.easypaisa);
    const easypaisaTitle = cleanStr(map.easypaisa_title) || fallbackTitle;

    const bankName = cleanStr(map.bank_name);
    const bankAccount = cleanStr(map.bank_account);
    const bankTitle = cleanStr(map.bank_title) || fallbackTitle;
    const bankDisplay =
      bankName && bankAccount
        ? `${bankName}: ${bankAccount}`
        : bankAccount || bankName || "";

    const rawFee = cleanStr(map.membership_fee);
    const parsedFee = rawFee !== "" && !Number.isNaN(Number(rawFee)) ? Number(rawFee) : null;

    return {
      jazzcash,
      jazzcashTitle,
      easypaisa,
      easypaisaTitle,
      bankName,
      bankAccount,
      bankTitle,
      bankDisplay,
      membershipFee: parsedFee,
      contactEmail: cleanStr(map.contact_email),
      phone: cleanStr(map.phone),
    };
  }

  function resolvePortalStatuses(settingsOrRows) {
    const map = settingsArrayToMap(settingsOrRows);
    const membershipOpen = cleanStr(map.membership_open).toLowerCase() === "true";
    const registrationOpen = cleanStr(map.registration_open).toLowerCase() === "true";
    const sectionMembershipRaw =
      map.section_membership == null ? "true" : cleanStr(map.section_membership);
    const sectionMembership = sectionMembershipRaw.toLowerCase() !== "false";
    const closedMessage = cleanStr(map.closed_message) || DEFAULT_CLOSED_MESSAGE;

    return {
      membershipOpen,
      registrationOpen,
      sectionMembership,
      closedMessage,
    };
  }

  function buildLegacyAccountTitle({ jazzcashTitle, easypaisaTitle, bankTitle } = {}) {
    return (
      cleanStr(jazzcashTitle) ||
      cleanStr(easypaisaTitle) ||
      cleanStr(bankTitle) ||
      "SYDF"
    );
  }

  return {
    DEFAULT_CLOSED_MESSAGE,
    settingsArrayToMap,
    resolvePaymentAccounts,
    resolvePortalStatuses,
    buildLegacyAccountTitle,
  };
});
