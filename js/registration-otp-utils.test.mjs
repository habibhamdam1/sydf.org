import test from "node:test";
import assert from "node:assert/strict";
import "./registration-otp-utils.js";

const {
  escapeHtml,
  normalizeOtpCode,
  validateOtpCode,
  determineOtpFlow,
  buildVerificationPayload,
  formatOtpError,
} = globalThis.SYDFRegistrationOtp;

test("normalizeOtpCode and validateOtpCode handle spaces, dashes, and invalid inputs", () => {
  assert.equal(normalizeOtpCode(" 123-456 "), "123456");

  const empty = validateOtpCode("   ");
  assert.equal(empty.valid, false);

  const nonDigits = validateOtpCode("12ab56");
  assert.equal(nonDigits.valid, false);

  const tooShort = validateOtpCode("12345");
  assert.equal(tooShort.valid, false);

  const validSix = validateOtpCode("482 910");
  assert.equal(validSix.valid, true);
  assert.equal(validSix.token, "482910");

  const validEight = validateOtpCode("12345678");
  assert.equal(validEight.valid, true);
  assert.equal(validEight.token, "12345678");
});

test("determineOtpFlow chooses signup mode when session is null and email OTP fallback when auto-signed-in", () => {
  const failed = determineOtpFlow(null);
  assert.equal(failed.ok, false);

  const confirmOn = determineOtpFlow({
    user: { id: "u1", email: "user@gmail.com" },
    session: null,
  });
  assert.deepEqual(confirmOn, {
    ok: true,
    mode: "signup",
    needsSignInOtp: false,
    error: null,
  });

  const confirmOff = determineOtpFlow({
    user: { id: "u1", email: "user@gmail.com" },
    session: { access_token: "tok" },
  });
  assert.deepEqual(confirmOff, {
    ok: true,
    mode: "email",
    needsSignInOtp: true,
    error: null,
  });
});

test("buildVerificationPayload and formatOtpError normalize inputs safely", () => {
  assert.deepEqual(
    buildVerificationPayload({
      email: " User@Gmail.com ",
      token: "654 321",
      mode: "signup",
    }),
    {
      email: "user@gmail.com",
      token: "654321",
      type: "signup",
    },
  );

  assert.deepEqual(
    buildVerificationPayload({
      email: "user@gmail.com",
      token: "112233",
      mode: "email",
    }),
    {
      email: "user@gmail.com",
      token: "112233",
      type: "email",
    },
  );

  assert.match(formatOtpError({ message: "Token has expired or is invalid" }), /Invalid or expired OTP/i);
  assert.match(formatOtpError({ message: "For security purposes, you can only request this once every 60 seconds" }), /wait a few seconds/i);
  assert.equal(escapeHtml("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");
});
