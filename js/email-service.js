// ==========================================
// SYDF EMAIL SERVICE
// Server SMTP/Resend primary + Supabase Edge fallback
// ==========================================

function escapeEmailHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getSiteOrigin() {
  if (typeof window !== "undefined" && window.location && window.location.origin) {
    return window.location.origin;
  }
  return "";
}

function checkProviderPayloadError(data) {
  if (!data || typeof data !== "object") {
    return "Empty response from email service.";
  }
  if (data.statusCode && Number(data.statusCode) >= 400) {
    return data.message || `Email rejected (status ${data.statusCode}).`;
  }
  if (data.name === "validation_error" || data.name === "restricted_api_key") {
    return data.message || "Email provider validation failed.";
  }
  if (data.error) {
    return typeof data.error === "string"
      ? data.error
      : data.error.message || "Failed to send email.";
  }
  if (!data.id && data.success !== true) {
    return data.message || "Email provider did not confirm delivery.";
  }
  return null;
}

async function logEmailResult({ to, recipientName, subject, body, type, status, resendId, errorMessage }) {
  try {
    if (typeof supabaseClient === "undefined" || !supabaseClient) return;
    const { data: { session } } = await supabaseClient.auth.getSession();
    await supabaseClient.from("email_logs").insert([
      {
        recipient_email: to,
        recipient_name: recipientName || null,
        subject: subject,
        body: body,
        email_type: type || "General",
        status: status,
        resend_id: resendId || null,
        error_message: errorMessage || null,
        sent_by: session ? session.user.email : "System",
      },
    ]);
  } catch (logErr) {
    console.warn("Email log skipped:", logErr?.message || logErr);
  }
}

async function sendEmail({ to, subject, html, text, type, recipientName }) {
  if (typeof supabaseClient === "undefined" || !supabaseClient) {
    return { success: false, error: "Supabase client not initialized." };
  }

  const cleanTo = String(to || "").trim();
  const cleanSubject = String(subject || "").trim();
  if (!cleanTo || !cleanTo.includes("@")) {
    return { success: false, error: "Invalid recipient email address." };
  }
  if (!cleanSubject) {
    return { success: false, error: "Email subject is required." };
  }

  try {
    const { data: { session } } = await supabaseClient.auth.getSession();

    // 1. Prefer authenticated backend email route (/api/email/send) when Express backend is present
    if (session && session.access_token) {
      try {
        const apiResp = await fetch("/api/email/send", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + session.access_token,
          },
          body: JSON.stringify({
            to: cleanTo,
            subject: cleanSubject,
            html: html || undefined,
            text: text || undefined,
          }),
        });

        const ct = (apiResp.headers.get("content-type") || "").toLowerCase();
        if (apiResp.status !== 404 && apiResp.status !== 405 && ct.includes("application/json")) {
          const apiData = await apiResp.json().catch(() => ({}));
          if (apiResp.ok && apiData.success) {
            await logEmailResult({
              to: cleanTo,
              recipientName,
              subject: cleanSubject,
              body: text || html,
              type,
              status: "Sent",
              resendId: apiData.id || null,
            });
            return { success: true, id: apiData.id, provider: apiData.provider };
          }

          // If server transport IS configured or request was unauthorized, surface real error
          if (apiData.configured !== false) {
            throw new Error(apiData.error || `Server email error (${apiResp.status})`);
          }
        }
      } catch (srvErr) {
        // Re-throw real backend/auth errors; ignore missing static-host /api route
        if (srvErr && !/failed to fetch/i.test(srvErr.message || "")) {
          throw srvErr;
        }
      }
    }

    // 2. Fallback to Supabase Edge Function "send-email" with strict response check
    const { data, error } = await supabaseClient.functions.invoke("send-email", {
      body: {
        to: cleanTo,
        subject: cleanSubject,
        html: html || escapeEmailHtml(text || "").replace(/\n/g, "<br>"),
      },
    });

    if (error) throw error;
    const payloadErr = checkProviderPayloadError(data);
    if (payloadErr) {
      throw new Error(payloadErr);
    }

    await logEmailResult({
      to: cleanTo,
      recipientName,
      subject: cleanSubject,
      body: text || html,
      type,
      status: "Sent",
      resendId: data?.id || null,
    });

    return { success: true, id: data?.id || null, provider: "edge-function" };
  } catch (err) {
    const message = err?.message || "Unknown email error";
    await logEmailResult({
      to: cleanTo,
      recipientName,
      subject: cleanSubject,
      body: text || html,
      type,
      status: "Failed",
      errorMessage: message,
    });
    return { success: false, error: message };
  }
}

// ==========================================
// EMAIL TEMPLATES
// ==========================================
function getEmailTemplate(title, content, buttonText, buttonUrl) {
  const safeTitle = escapeEmailHtml(title);
  const safeButtonText = buttonText ? escapeEmailHtml(buttonText) : "";
  let safeUrl = "";
  if (buttonUrl) {
    try {
      const parsed = new URL(buttonUrl, getSiteOrigin() || "https://localhost");
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        safeUrl = escapeEmailHtml(parsed.toString());
      }
    } catch (_) {}
  }

  return `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="UTF-8">
        <style>
            body { font-family: 'Poppins', Arial, sans-serif; background: #f4f6f9; margin: 0; padding: 20px; }
            .container { max-width: 600px; margin: 0 auto; background: white; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08); }
            .header { background: linear-gradient(135deg, #0f2027, #1a4d4a, #1abc9c); padding: 35px 30px; text-align: center; }
            .header-logo { display: inline-block; font-size: 28px; font-weight: 700; color: #fbbf24; letter-spacing: 3px; margin-bottom: 8px; }
            .header-tagline { color: rgba(255,255,255,0.8); font-size: 12px; letter-spacing: 2px; }
            .content { padding: 40px 35px; color: #333; line-height: 1.7; }
            .content h1 { color: #0f2027; font-size: 22px; margin-bottom: 20px; }
            .content p { margin-bottom: 15px; font-size: 14px; color: #555; }
            .button { display: inline-block; padding: 14px 32px; background: linear-gradient(135deg, #1abc9c, #16a085); color: white !important; text-decoration: none; border-radius: 10px; font-weight: 600; font-size: 14px; margin: 20px 0; }
            .footer { background: #0f2027; color: rgba(255,255,255,0.7); padding: 25px; text-align: center; font-size: 12px; }
            .footer strong { color: #1abc9c; }
            .divider { height: 1px; background: #e5e7eb; margin: 25px 0; }
        </style>
    </head>
    <body>
        <div class="container">
            <div class="header">
                <div class="header-logo">SYDF</div>
                <div class="header-tagline">SWAT YOUTH DEVELOPMENT FORUM</div>
            </div>
            <div class="content">
                <h1>${safeTitle}</h1>
                ${content}
                ${safeButtonText && safeUrl ? `<div style="text-align: center;"><a href="${safeUrl}" class="button">${safeButtonText}</a></div>` : ""}
                <div class="divider"></div>
                <p style="font-size: 12px; color: #888;">This email was sent to you from SYDF. If you have any questions, contact our team.</p>
            </div>
            <div class="footer">
                <p><strong>SYDF</strong> - Empowering Youth, Building Future</p>
                <p>© ${new Date().getFullYear()} Swat Youth Development Forum</p>
            </div>
        </div>
    </body>
    </html>`;
}

async function sendWelcomeEmail({ email, name, uid }) {
  const safeName = escapeEmailHtml(name);
  const safeUid = escapeEmailHtml(uid);
  const html = getEmailTemplate(
    "Welcome to SYDF!",
    `
        <p>Dear <strong>${safeName}</strong>,</p>
        <p>Welcome to <strong>Swat Youth Development Forum</strong>! We are thrilled to have you as a part of our family.</p>
        <p><strong>Your Member UID:</strong> ${safeUid}</p>
        <p>You can now access your dashboard, view documents, download your ID card, and participate in activities.</p>
        `,
    "Login to Dashboard",
    `${getSiteOrigin()}/login.html`,
  );
  return sendEmail({
    to: email,
    subject: "Welcome to SYDF!",
    html,
    text: "Welcome to SYDF! Your UID: " + uid,
    type: "Welcome",
    recipientName: name,
  });
}

async function sendRegistrationConfirmation({ email, name }) {
  const safeName = escapeEmailHtml(name);
  const html = getEmailTemplate(
    "Registration Received!",
    `
        <p>Dear <strong>${safeName}</strong>,</p>
        <p>Thank you for registering with SYDF. Your application has been received successfully.</p>
        <p>Our team will review your application and contact you soon.</p>
        <p><strong>Status:</strong> Pending Approval</p>
        `,
    "Visit Website",
    `${getSiteOrigin()}/index.html`,
  );
  return sendEmail({
    to: email,
    subject: "Registration Received - SYDF",
    html,
    text: "Your registration has been received.",
    type: "Registration",
    recipientName: name,
  });
}

async function sendPaymentReceipt({ email, name, amount, month, receiptNo }) {
  const html = getEmailTemplate(
    "Payment Received",
    `
        <p>Dear <strong>${escapeEmailHtml(name)}</strong>,</p>
        <p>Thank you! We have received your payment successfully.</p>
        <p><strong>Amount:</strong> Rs. ${escapeEmailHtml(amount)}</p>
        <p><strong>Month:</strong> ${escapeEmailHtml(month)}</p>
        <p><strong>Receipt #:</strong> ${escapeEmailHtml(receiptNo)}</p>
        `,
    "View Payment History",
    `${getSiteOrigin()}/my-payments.html`,
  );
  return sendEmail({
    to: email,
    subject: "Payment Receipt - SYDF",
    html,
    text: "Payment of Rs. " + amount + " received.",
    type: "Payment",
    recipientName: name,
  });
}

async function sendPasswordReset({ email, name, resetLink }) {
  const html = getEmailTemplate(
    "Password Reset Request",
    `
        <p>Dear <strong>${escapeEmailHtml(name || "Member")}</strong>,</p>
        <p>We received a request to reset your password. Click the button below to set a new password.</p>
        <p style="color:#ef4444;font-size:12px;"><strong>Note:</strong> This link will expire shortly.</p>
        `,
    "Reset Password",
    resetLink,
  );
  return sendEmail({
    to: email,
    subject: "Password Reset - SYDF",
    html,
    text: "Reset your password: " + resetLink,
    type: "Password",
    recipientName: name,
  });
}

async function sendWaitlistNotification({ email, name }) {
  const html = getEmailTemplate(
    "Membership is Now Open!",
    `
        <p>Dear <strong>${escapeEmailHtml(name)}</strong>,</p>
        <p>Good news! SYDF membership is now open for applications.</p>
        <p>Click the button below to fill the application form.</p>
        `,
    "Apply Now",
    `${getSiteOrigin()}/membership.html`,
  );
  return sendEmail({
    to: email,
    subject: "Membership is Now Open - SYDF",
    html,
    text: "Membership is now open! Apply now.",
    type: "Waitlist",
    recipientName: name,
  });
}

async function sendProposalResponse({ email, name, title, status, response }) {
  const statusEmoji = status === "Approved" ? "✅" : "❌";
  const html = getEmailTemplate(
    statusEmoji + " Proposal " + status,
    `
        <p>Dear <strong>${escapeEmailHtml(name)}</strong>,</p>
        <p>Your proposal "<strong>${escapeEmailHtml(title)}</strong>" has been reviewed.</p>
        <p><strong>Status:</strong> ${escapeEmailHtml(status)}</p>
        <p><strong>Response from Admin:</strong></p>
        <div style="background:#f0fdf9;border-left:3px solid #1abc9c;padding:15px;border-radius:8px;margin:15px 0;">
            <p style="margin:0;color:#333;">${escapeEmailHtml(response).replace(/\n/g, "<br>")}</p>
        </div>
        `,
    "View My Proposals",
    `${getSiteOrigin()}/member-proposals.html`,
  );
  return sendEmail({
    to: email,
    subject: "Proposal " + status + " - SYDF",
    html,
    text: "Your proposal has been " + status,
    type: "Proposal",
    recipientName: name,
  });
}

async function sendGeneralEmail({ to, subject, body, recipientName }) {
  const safeBody = escapeEmailHtml(body).replace(/\n/g, "<br>");
  const html = getEmailTemplate(
    subject,
    `<p>${safeBody}</p>`,
    null,
    null,
  );
  return sendEmail({
    to,
    subject,
    html,
    text: body,
    type: "General",
    recipientName,
  });
}

window.checkProviderPayloadError = checkProviderPayloadError;
window.sendEmail = sendEmail;
window.sendWelcomeEmail = sendWelcomeEmail;
window.sendRegistrationConfirmation = sendRegistrationConfirmation;
window.sendPaymentReceipt = sendPaymentReceipt;
window.sendPasswordReset = sendPasswordReset;
window.sendWaitlistNotification = sendWaitlistNotification;
window.sendProposalResponse = sendProposalResponse;
window.sendGeneralEmail = sendGeneralEmail;

console.log("✅ Email Service Loaded");
