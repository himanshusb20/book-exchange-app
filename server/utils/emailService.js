const nodemailer = require("nodemailer");

const createTransporter = () => {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT);
  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASS;

  if (!host || !Number.isInteger(port) || !user || !password) {
    throw new Error("SMTP configuration is incomplete");
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass: password },
  });
};

const sendPasswordResetEmail = async (email, token) => {
  const clientUrl = process.env.CLIENT_URL;
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER;
  if (!clientUrl || !from) {
    throw new Error("Password reset email configuration is incomplete");
  }

  let resetUrl;
  try {
    const baseUrl = new URL(clientUrl);
    resetUrl = new URL(`/reset-password/${encodeURIComponent(token)}`, baseUrl).toString();
  } catch {
    throw new Error("CLIENT_URL must be a valid URL");
  }

  const transporter = createTransporter();
  await transporter.sendMail({
    from,
    to: email,
    subject: "Reset your BookSwap password",
    text: `We received a request to reset your BookSwap password. This link expires in 15 minutes and can only be used once:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
    html: `<p>We received a request to reset your BookSwap password.</p><p><a href="${resetUrl}">Reset your password</a></p><p>This link expires in 15 minutes and can only be used once.</p><p>If you did not request this, you can ignore this email.</p>`,
  });
};

module.exports = { sendPasswordResetEmail };
