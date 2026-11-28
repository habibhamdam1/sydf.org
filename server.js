import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import {
  getMailConfig,
  sendViaConfiguredTransport,
  verifyAdminCaller,
  requestPasswordReset,
} from "./lib/email-server.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

app.use(express.json({ limit: "1mb" }));

// Simple per-IP in-memory throttle for password reset requests
const resetHits = new Map();
function allowResetAttempt(ip) {
  const now = Date.now();
  const windowMs = 60_000;
  const recent = (resetHits.get(ip) || []).filter((t) => now - t < windowMs);
  if (recent.length >= 10) return false;
  recent.push(now);
  resetHits.set(ip, recent);
  return true;
}

app.get("/api/email/status", async (req, res) => {
  try {
    const auth = await verifyAdminCaller(req.headers.authorization);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }
    const cfg = getMailConfig();
    return res.json({
      smtpConfigured: cfg.smtpConfigured,
      resendConfigured: cfg.resendConfigured,
      mailConfigured: cfg.mailConfigured,
      activeProvider: cfg.activeProvider,
      serviceRoleConfigured: cfg.serviceRoleConfigured,
      fromEmail: cfg.fromEmail,
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Status check failed." });
  }
});

app.post("/api/email/send", async (req, res) => {
  try {
    const auth = await verifyAdminCaller(req.headers.authorization);
    if (!auth.ok) {
      return res.status(auth.status).json({ success: false, error: auth.error });
    }
    const { to, subject, html, text } = req.body || {};
    const result = await sendViaConfiguredTransport({ to, subject, html, text });
    if (!result.success) {
      const code = result.configured === false ? 200 : 502;
      return res.status(code).json(result);
    }
    return res.json(result);
  } catch (err) {
    return res.status(500).json({
      success: false,
      configured: true,
      error: err?.message || "Failed to send email.",
    });
  }
});

app.post("/api/auth/request-password-reset", async (req, res) => {
  try {
    const ip = req.headers["x-forwarded-for"] || req.ip || "unknown";
    if (!allowResetAttempt(String(ip).split(",")[0].trim())) {
      return res.status(429).json({
        ok: false,
        error: "Too many reset requests. Please wait a minute and try again.",
      });
    }
    const out = await requestPasswordReset({ email: req.body?.email, req });
    return res.status(out.status).json(out.body);
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Password reset service error.",
    });
  }
});

// Block sensitive server/config files from static hosting
app.use((req, res, next) => {
  const reqPath = (req.path || "").toLowerCase();
  if (
    reqPath.startsWith("/.") ||
    reqPath.startsWith("/lib/") ||
    reqPath === "/server.js" ||
    reqPath === "/package.json" ||
    reqPath === "/package-lock.json" ||
    reqPath === "/bun.lock"
  ) {
    return res.status(404).sendFile(path.join(__dirname, "404.html"));
  }
  return next();
});

app.use(express.static(__dirname, { extensions: ["html"] }));

app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, "404.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`SYDF server listening on http://${HOST}:${PORT}`);
});
