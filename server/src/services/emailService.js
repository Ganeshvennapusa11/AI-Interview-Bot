import nodemailer from "nodemailer";

const EMAIL_TIMEOUT_MS = 8000;

const useEmailApi = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export const isEmailConfigured = () =>
  useEmailApi() || Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS
  );

const getTransporter = () =>
  nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || "false") === "true",
    connectionTimeout: EMAIL_TIMEOUT_MS,
    greetingTimeout: EMAIL_TIMEOUT_MS,
    socketTimeout: EMAIL_TIMEOUT_MS,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

const deliver = async (mail) => {
  if (useEmailApi()) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ...mail, from: process.env.EMAIL_FROM, to: [mail.to] }),
      signal: AbortSignal.timeout(EMAIL_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Email API rejected delivery (HTTP ${response.status})`);
    return;
  }
  const transporter = getTransporter();
  try {
    await transporter.sendMail(mail);
  } finally {
    transporter.close();
  }
};

export const sendAccountCreatedEmail = async ({ to, name }) => {
  if (!isEmailConfigured()) {
    return { skipped: true, reason: "SMTP is not configured" };
  }

  const appName = process.env.APP_NAME || "Interview Companion";
  const frontendUrl = process.env.FRONTEND_URL || process.env.CLIENT_URL || "";
  const loginUrl = frontendUrl ? `${frontendUrl.replace(/\/$/, "")}/login` : "";
  const from =
    process.env.SMTP_FROM ||
    `"${appName}" <${process.env.SMTP_USER}>`;

  const mail = {
    from,
    to,
    subject: `Welcome to ${appName}`,
    text: [
      `Hi ${name || "there"},`,
      "",
      `Your ${appName} account has been created successfully.`,
      "You can now upload your resume, analyze role readiness, and practice targeted mock interviews.",
      loginUrl ? `Login here: ${loginUrl}` : "",
      "",
      "Best,",
      `${appName} Team`,
    ]
      .filter(Boolean)
      .join("\n"),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #0f172a;">
        <h2 style="margin-bottom: 8px;">Welcome to ${appName}</h2>
        <p>Hi ${name || "there"},</p>
        <p>Your account has been created successfully.</p>
        <p>You can now upload your resume, analyze role readiness, and practice targeted mock interviews.</p>
        ${
          loginUrl
            ? `<p><a href="${loginUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:10px 16px;border-radius:10px;text-decoration:none;">Open ${appName}</a></p>`
            : ""
        }
        <p style="margin-top: 24px;">Best,<br/>${appName} Team</p>
      </div>
    `,
  };

  await deliver(mail);
  return { skipped: false };
};

export const sendPasswordResetEmail = async ({ to, name, resetUrl }) => {
  if (!isEmailConfigured()) {
    return { skipped: true, reason: "SMTP is not configured" };
  }

  const appName = process.env.APP_NAME || "Interview Companion";
  const from =
    process.env.SMTP_FROM ||
    `"${appName}" <${process.env.SMTP_USER}>`;

  const mail = {
    from,
    to,
    subject: `Reset your ${appName} password`,
    text: [
      `Hi ${name || "there"},`,
      "",
      `We received a request to reset your ${appName} password.`,
      "This link is valid for 15 minutes:",
      resetUrl,
      "",
      "If you did not request this, you can safely ignore this email.",
      "",
      "Best,",
      `${appName} Team`,
    ].join("\n"),
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #0f172a;">
        <h2 style="margin-bottom: 8px;">Reset your password</h2>
        <p>Hi ${name || "there"},</p>
        <p>We received a request to reset your ${appName} password.</p>
        <p>This link is valid for 15 minutes.</p>
        <p><a href="${resetUrl}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:10px 16px;border-radius:10px;text-decoration:none;">Reset password</a></p>
        <p>If you did not request this, you can safely ignore this email.</p>
        <p style="margin-top: 24px;">Best,<br/>${appName} Team</p>
      </div>
    `,
  };

  await deliver(mail);
  return { skipped: false };
};
