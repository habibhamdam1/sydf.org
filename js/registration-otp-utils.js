(function (root, factory) {
  const api = factory();
  root.SYDFRegistrationOtp = api;
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeOtpCode(raw) {
    return String(raw == null ? "" : raw).replace(/[\s-]+/g, "").trim();
  }

  function validateOtpCode(raw) {
    const token = normalizeOtpCode(raw);
    if (!token) {
      return {
        valid: false,
        token: "",
        error: "Please enter the OTP code sent to your email.",
      };
    }
    if (!/^\d{6,10}$/.test(token)) {
      return {
        valid: false,
        token,
        error: "OTP must be a 6 to 10 digit numeric code.",
      };
    }
    return { valid: true, token, error: null };
  }

  function determineOtpFlow(authData) {
    if (!authData || !authData.user) {
      return {
        ok: false,
        mode: null,
        needsSignInOtp: false,
        error: "Account creation failed. Please try again.",
      };
    }

    // Supabase returns no session when Email Confirmation is required (default OTP flow)
    if (!authData.session) {
      return {
        ok: true,
        mode: "signup",
        needsSignInOtp: false,
        error: null,
      };
    }

    // Fallback when Confirm Email is toggled off: trigger explicit email OTP challenge
    return {
      ok: true,
      mode: "email",
      needsSignInOtp: true,
      error: null,
    };
  }

  function buildVerificationPayload({ email, token, mode }) {
    const cleanEmail = String(email || "").trim().toLowerCase();
    const cleanToken = normalizeOtpCode(token);
    const otpType = mode === "email" ? "email" : "signup";
    return {
      email: cleanEmail,
      token: cleanToken,
      type: otpType,
    };
  }

  function formatOtpError(err) {
    const msg = String((err && err.message) || err || "").trim();
    if (!msg) return "Invalid or expired OTP. Please request a new code.";
    if (/expired|invalid|token/i.test(msg)) {
      return "Invalid or expired OTP code. Please check your email or click Resend OTP.";
    }
    if (/rate|limit|too many|once every/i.test(msg)) {
      return "Please wait a few seconds before requesting another OTP.";
    }
    return msg;
  }

  return {
    escapeHtml,
    normalizeOtpCode,
    validateOtpCode,
    determineOtpFlow,
    buildVerificationPayload,
    formatOtpError,
  };
});
