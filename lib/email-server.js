import nodemailer from "nodemailer";

export const SUPABASE_URL =
  process.env.SUPABASE_URL || "https://bnuyroedxjtxfnzgwmcx.supabase.co";
export const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ||
  "sb_publishable__pSnKxDYu-2ikGZSRl2hjA_KbwuOKE-";

export const ADMIN_ROLES = [
  "Super Admin",
  "Admin",
  "President",
  "Senior Vice President",
  "Vice President",
  "Secretary General",
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email) {
  const val = String(email || "").trim();
  return val.length > 3 && val.length <= 254 && EMAIL_RE.test(val);
}

export function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getMailConfig(env = process.env) {
  const smtpUser = String(env.SMTP_USER || "").trim();
  const smtpPass = String(env.SMTP_PASS || "").trim();
  const inferredHost = smtpUser.toLowerCase().endsWith("@gmail.com")
    ? "smtp.gmail.com"
    : "";
  const smtpHost = String(env.SMTP_HOST || inferredHost).trim();
  const smtpPort = Number(env.SMTP_PORT || 465);
  const smtpSecure =
    env.SMTP_SECURE !== undefined && env.SMTP_SECURE !== ""
      ? String(env.SMTP_SECURE).toLowerCase() === "true"
      : smtpPort === 465;

  const resendApiKey = String(env.RESEND_API_KEY || "").trim();
  const serviceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  const smtpConfigured = Boolean(smtpHost && smtpUser && smtpPass);
  const resendConfigured = Boolean(resendApiKey);
  const mailConfigured = smtpConfigured || resendConfigured;

  const fromEmail =
    String(env.EMAIL_FROM || "").trim() ||
    (smtpConfigured
      ? `SYDF <${smtpUser}>`
      : resendConfigured
        ? "SYDF <onboarding@resend.dev>"
        : "");

  return {
    smtpConfigured,
    resendConfigured,
    mailConfigured,
    activeProvider: smtpConfigured
      ? "smtp"
      : resendConfigured
        ? "resend"
        : null,
    serviceRoleConfigured: Boolean(serviceRoleKey),
    fromEmail,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    resendApiKey,
    serviceRoleKey,
  };
}

export function resolveTrustedOrigin(req, env = process.env) {
  const configured = String(env.APP_URL || "").trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch (_) {}
  }

  const rawProto = String(req?.headers?.["x-forwarded-proto"] || "http")
    .split(",")[0]
    .trim()
    .toLowerCase();
  const proto = rawProto === "https" ? "https" : "http";

  const rawHost = String(
    req?.headers?.["x-forwarded-host"] || req?.headers?.host || "localhost:3000",
  )
    .split(",")[0]
    .trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)
    ? rawHost
    : "localhost:3000";

  return `${proto}://${safeHost}`;
}

export function parseResendResponse(status, data) {
  if (status >= 400) {
    return {
      ok: false,
      error:
        data?.message ||
        data?.error?.message ||
        `Resend rejected email (HTTP ${status})`,
    };
  }
  if (!data || typeof data !== "object") {
    return { ok: false, error: "Empty response from email provider." };
  }
  if (data.statusCode && Number(data.statusCode) >= 400) {
    return {
      ok: false,
      error:
        data.message || `Email provider error (code ${data.statusCode})`,
    };
  }
  if (data.error) {
    return {
      ok: false,
      error:
        typeof data.error === "string"
          ? data.error
          : data.error.message || "Email provider error",
    };
  }
  if (!data.id) {
    return {
      ok: false,
      error: data.message || "Email provider did not return a message ID.",
    };
  }
  return { ok: true, id: data.id };
}

export function wrapEmailLayout({ title, bodyHtml, buttonText, buttonUrl }) {
  const safeTitle = escapeHtml(title);
  const safeButtonText = buttonText ? escapeHtml(buttonText) : "";
  let safeUrl = "";
  if (buttonUrl) {
    try {
      const u = new URL(buttonUrl);
      if (u.protocol === "http:" || u.protocol === "https:") {
        safeUrl = escapeHtml(u.toString());
      }
    } catch (_) {}
  }

  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8" /></head>
<body style="font-family: Poppins, Arial, sans-serif; background: #f4f6f9; margin: 0; padding: 20px;">
  <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">
    <div style="background: linear-gradient(135deg, #0f2027, #1a4d4a, #1abc9c); padding: 32px 24px; text-align: center;">
      <div style="font-size: 26px; font-weight: 700; color: #fbbf24; letter-spacing: 3px; margin-bottom: 6px;">SYDF</div>
      <div style="color: rgba(255,255,255,0.85); font-size: 12px; letter-spacing: 2px;">SWAT YOUTH DEVELOPMENT FORUM</div>
    </div>
    <div style="padding: 34px 28px; color: #333333; line-height: 1.7; font-size: 14px;">
      <h1 style="color: #0f2027; font-size: 20px; margin-top: 0; margin-bottom: 16px;">${safeTitle}</h1>
      ${bodyHtml}
      ${
        safeButtonText && safeUrl
          ? `<div style="text-align: center; margin: 24px 0;"><a href="${safeUrl}" style="display: inline-block; padding: 13px 28px; background: #1abc9c; color: #ffffff; text-decoration: none; border-radius: 10px; font-weight: 600;">${safeButtonText}</a></div>`
          : ""
      }
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 24px 0;" />
      <p style="font-size: 12px; color: #888888; margin: 0;">Swat Youth Development Forum</p>
    </div>
  </div>
</body>
</html>`;
}

export function buildPasswordResetHtml({ resetUrl }) {
  const safeUrl = escapeHtml(resetUrl);
  return wrapEmailLayout({
    title: "Password Reset Request",
    bodyHtml: `
      <p>We received a request to reset your SYDF account password. Click the button below to choose a new password:</p>
      <p style="color: #b91c1c; font-size: 12px;"><strong>Note:</strong> This link expires shortly. If you did not request a password reset, you can safely ignore this email.</p>
      <p style="font-size: 12px; color: #666666; word-break: break-all;">Direct link: ${safeUrl}</p>
    `,
    buttonText: "Reset Password",
    buttonUrl: resetUrl,
  });
}

export async function sendViaConfiguredTransport(
  { to, subject, html, text },
  env = process.env,
  deps = {},
) {
  if (!isValidEmail(to)) {
    return { success: false, configured: true, error: "Invalid recipient email address." };
  }
  const cleanSubject = String(subject || "").trim();
  if (!cleanSubject) {
    return { success: false, configured: true, error: "Email subject is required." };
  }

  const cfg = getMailConfig(env);
  if (!cfg.mailConfigured) {
    return {
      success: false,
      configured: false,
      error:
        "Server email transport is not configured. Set SMTP_USER/SMTP_PASS (or RESEND_API_KEY) in Secrets / .env.",
    };
  }

  const safeHtml =
    html ||
    wrapEmailLayout({
      title: cleanSubject,
      bodyHtml: `<p>${escapeHtml(text || "").replace(/\n/g, "<br />")}</p>`,
    });

  if (cfg.smtpConfigured) {
    try {
      const createTransport =
        deps.createTransport || nodemailer.createTransport.bind(nodemailer);
      const transporter = createTransport({
        host: cfg.smtpHost,
        port: cfg.smtpPort,
        secure: cfg.smtpSecure,
        auth: { user: cfg.smtpUser, pass: cfg.smtpPass },
      });
      const info = await transporter.sendMail({
        from: cfg.fromEmail,
        to: to.trim(),
        subject: cleanSubject,
        text: text || cleanSubject,
        html: safeHtml,
      });
      return {
        success: true,
        configured: true,
        provider: "smtp",
        id: info?.messageId || null,
      };
    } catch (err) {
      return {
        success: false,
        configured: true,
        provider: "smtp",
        error: err?.message || "SMTP send failed.",
      };
    }
  }

  // Resend API
  try {
    const fetchImpl = deps.fetchImpl || fetch;
    const resp = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.resendApiKey}`,
      },
      body: JSON.stringify({
        from: cfg.fromEmail,
        to: [to.trim()],
        subject: cleanSubject,
        html: safeHtml,
        text: text || undefined,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    const parsed = parseResendResponse(resp.status, data);
    if (!parsed.ok) {
      return {
        success: false,
        configured: true,
        provider: "resend",
        error: parsed.error,
      };
    }
    return {
      success: true,
      configured: true,
      provider: "resend",
      id: parsed.id,
    };
  } catch (err) {
    return {
      success: false,
      configured: true,
      provider: "resend",
      error: err?.message || "Resend request failed.",
    };
  }
}

export async function verifyAdminCaller(
  authHeader,
  { fetchImpl = fetch, env = process.env } = {},
) {
  const match = String(authHeader || "").match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { ok: false, status: 401, error: "Authentication required." };
  }
  const token = match[1].trim();
  const supaUrl = env.SUPABASE_URL || SUPABASE_URL;
  const anonKey = env.SUPABASE_ANON_KEY || SUPABASE_ANON_KEY;
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  const userRes = await fetchImpl(`${supaUrl}/auth/v1/user`, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!userRes.ok) {
    return { ok: false, status: 401, error: "Invalid or expired session." };
  }
  const user = await userRes.json().catch(() => null);
  if (!user || !user.email) {
    return { ok: false, status: 401, error: "Authenticated user email missing." };
  }

  const queryKey = serviceKey || anonKey;
  const queryAuth = serviceKey ? `Bearer ${serviceKey}` : `Bearer ${token}`;
  const memberRes = await fetchImpl(
    `${supaUrl}/rest/v1/members?email=eq.${encodeURIComponent(user.email)}&select=role,status&limit=1`,
    {
      headers: {
        apikey: queryKey,
        Authorization: queryAuth,
      },
    },
  );

  if (!memberRes.ok) {
    return { ok: false, status: 403, error: "Unable to verify admin role." };
  }
  const members = await memberRes.json().catch(() => []);
  const member = Array.isArray(members) ? members[0] : null;
  if (!member || !ADMIN_ROLES.includes(member.role)) {
    return { ok: false, status: 403, error: "Admin access required." };
  }

  return { ok: true, user, member };
}

export async function requestPasswordReset(
  { email, req },
  { env = process.env, deps = {} } = {},
) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!isValidEmail(cleanEmail)) {
    return {
      status: 400,
      body: { ok: false, error: "Please enter a valid email address." },
    };
  }

  const cfg = getMailConfig(env);
  if (!cfg.mailConfigured || !cfg.serviceRoleConfigured) {
    return {
      status: 200,
      body: {
        ok: false,
        fallbackToClient: true,
        mailConfigured: cfg.mailConfigured,
        serviceRoleConfigured: cfg.serviceRoleConfigured,
      },
    };
  }

  const supaUrl = env.SUPABASE_URL || SUPABASE_URL;
  const origin = resolveTrustedOrigin(req, env);
  const fetchImpl = deps.fetchImpl || fetch;

  const linkResp = await fetchImpl(`${supaUrl}/auth/v1/admin/generate_link`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: cfg.serviceRoleKey,
      Authorization: `Bearer ${cfg.serviceRoleKey}`,
    },
    body: JSON.stringify({
      type: "recovery",
      email: cleanEmail,
      redirect_to: `${origin}/reset-password.html`,
    }),
  });

  const linkData = await linkResp.json().catch(() => ({}));
  if (!linkResp.ok) {
    const errMsg = String(linkData?.msg || linkData?.message || "").toLowerCase();
    // Anti-enumeration: do not reveal whether a user exists
    if (linkResp.status === 404 || errMsg.includes("not found")) {
      return {
        status: 200,
        body: { ok: true, delivered: true, provider: cfg.activeProvider },
      };
    }
    return {
      status: 500,
      body: {
        ok: false,
        error: linkData?.msg || linkData?.message || "Could not generate reset link.",
      },
    };
  }

  const hashedToken =
    linkData?.properties?.hashed_token || linkData?.hashed_token || "";
  const actionLink =
    linkData?.properties?.action_link || linkData?.action_link || "";

  const resetUrl = hashedToken
    ? `${origin}/reset-password.html?token_hash=${encodeURIComponent(hashedToken)}&type=recovery`
    : actionLink;

  if (!resetUrl) {
    return {
      status: 500,
      body: { ok: false, error: "Recovery link generation returned no URL." },
    };
  }

  const sendResult = await sendViaConfiguredTransport(
    {
      to: cleanEmail,
      subject: "Password Reset Request - SYDF",
      html: buildPasswordResetHtml({ resetUrl }),
      text: `Reset your SYDF password using this link: ${resetUrl}`,
    },
    env,
    deps,
  );

  if (!sendResult.success) {
    return {
      status: 502,
      body: {
        ok: false,
        error: sendResult.error || "Failed to send password reset email.",
      },
    };
  }

  return {
    status: 200,
    body: { ok: true, delivered: true, provider: sendResult.provider },
  };
}
