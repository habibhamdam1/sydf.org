import test from "node:test";
import assert from "node:assert/strict";
import {
  isValidEmail,
  escapeHtml,
  getMailConfig,
  resolveTrustedOrigin,
  parseResendResponse,
  sendViaConfiguredTransport,
  verifyAdminCaller,
  requestPasswordReset,
} from "./email-server.js";

test("isValidEmail and escapeHtml sanitize inputs safely", () => {
  assert.equal(isValidEmail("member@gmail.com"), true);
  assert.equal(isValidEmail("bad-email"), false);
  assert.equal(isValidEmail(""), false);
  assert.equal(
    escapeHtml('<script>alert("x")</script>'),
    "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;",
  );
});

test("parseResendResponse catches HTTP 200 validation_error and missing id", () => {
  const sandboxErr = parseResendResponse(200, {
    message: "You can only send testing emails to your own email address",
    name: "validation_error",
    statusCode: 422,
  });
  assert.equal(sandboxErr.ok, false);
  assert.match(sandboxErr.error, /testing emails/i);

  const okRes = parseResendResponse(200, { id: "re_12345" });
  assert.deepEqual(okRes, { ok: true, id: "re_12345" });
});

test("getMailConfig detects Gmail SMTP inference and resolveTrustedOrigin ignores untrusted bodies", () => {
  const cfg = getMailConfig({
    SMTP_USER: "sydf@gmail.com",
    SMTP_PASS: "app-pass",
  });
  assert.equal(cfg.smtpConfigured, true);
  assert.equal(cfg.smtpHost, "smtp.gmail.com");
  assert.equal(cfg.activeProvider, "smtp");

  const origin = resolveTrustedOrigin(
    {
      headers: {
        "x-forwarded-proto": "https",
        "x-forwarded-host": "sydf-app.run.app",
      },
      body: { redirectOrigin: "https://evil.example" },
    },
    {},
  );
  assert.equal(origin, "https://sydf-app.run.app");
});

test("sendViaConfiguredTransport uses SMTP when configured and reports unconfigured cleanly", async () => {
  const unconf = await sendViaConfiguredTransport(
    { to: "user@example.com", subject: "Hi", text: "Hello" },
    {},
  );
  assert.equal(unconf.success, false);
  assert.equal(unconf.configured, false);

  let sentPayload = null;
  const smtpOk = await sendViaConfiguredTransport(
    { to: "user@gmail.com", subject: "Notice", text: "Test body" },
    { SMTP_HOST: "smtp.gmail.com", SMTP_USER: "a@gmail.com", SMTP_PASS: "secret" },
    {
      createTransport: () => ({
        sendMail: async (mail) => {
          sentPayload = mail;
          return { messageId: "<msg-1>" };
        },
      }),
    },
  );
  assert.equal(smtpOk.success, true);
  assert.equal(smtpOk.provider, "smtp");
  assert.equal(sentPayload.to, "user@gmail.com");
});

test("verifyAdminCaller enforces bearer auth and admin role", async () => {
  const noAuth = await verifyAdminCaller("", {});
  assert.equal(noAuth.ok, false);
  assert.equal(noAuth.status, 401);

  const nonAdmin = await verifyAdminCaller("Bearer tok1", {
    fetchImpl: async (url) => {
      if (url.includes("/auth/v1/user")) {
        return { ok: true, json: async () => ({ email: "member@test.com" }) };
      }
      return { ok: true, json: async () => [{ role: "Member" }] };
    },
  });
  assert.equal(nonAdmin.ok, false);
  assert.equal(nonAdmin.status, 403);

  const adminOk = await verifyAdminCaller("Bearer tok2", {
    fetchImpl: async (url) => {
      if (url.includes("/auth/v1/user")) {
        return { ok: true, json: async () => ({ email: "admin@test.com" }) };
      }
      return { ok: true, json: async () => [{ role: "Super Admin" }] };
    },
  });
  assert.equal(adminOk.ok, true);
});

test("requestPasswordReset sends hashed_token recovery link via SMTP without leaking link in response", async () => {
  let emailedHtml = "";
  const res = await requestPasswordReset(
    {
      email: "user@gmail.com",
      req: { headers: { "x-forwarded-proto": "https", host: "sydf.run.app" } },
    },
    {
      env: {
        SMTP_USER: "sydf@gmail.com",
        SMTP_PASS: "app-pass",
        SUPABASE_SERVICE_ROLE_KEY: "srv-key",
      },
      deps: {
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            properties: {
              hashed_token: "hash_abc_123",
              action_link: "https://supa.co/verify?token=abc",
            },
          }),
        }),
        createTransport: () => ({
          sendMail: async (mail) => {
            emailedHtml = mail.html;
            return { messageId: "<rst-1>" };
          },
        }),
      },
    },
  );

  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.delivered, true);
  assert.equal(JSON.stringify(res.body).includes("hash_abc_123"), false);
  assert.match(
    emailedHtml,
    /https:\/\/sydf\.run\.app\/reset-password\.html\?token_hash=hash_abc_123&amp;type=recovery/,
  );
});
