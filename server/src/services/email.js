import nodemailer from "nodemailer";
import { config } from "../config.js";

let transporter = null;

function getTransporter() {
  if (!config.smtp.host) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    });
  }
  return transporter;
}

export async function sendMail({ to, subject, text, html }) {
  const mailer = getTransporter();
  if (!mailer) {
    // No SMTP credentials configured: surface the message in the server log so
    // development verification and reset links can still be followed.
    console.log(`\n[email:dev] To: ${to}\n[email:dev] Subject: ${subject}\n${text}\n`);
    return { delivered: false, transport: "console" };
  }
  await mailer.sendMail({ from: config.smtp.from, to, subject, text, html });
  return { delivered: true, transport: "smtp" };
}

export async function sendVerificationEmail(email, name, token) {
  const link = `${config.appUrl}/verify-email?token=${encodeURIComponent(token)}`;
  return sendMail({
    to: email,
    subject: "Verify your AND AI email",
    text: `Hi ${name},\n\nConfirm your email address to finish setting up AND AI:\n${link}\n\nThis link expires in 24 hours.`,
    html: `<p>Hi ${name},</p><p>Confirm your email address to finish setting up AND AI:</p><p><a href="${link}">Verify my email</a></p><p>This link expires in 24 hours.</p>`,
  });
}

export async function sendResetEmail(email, name, token) {
  const link = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
  return sendMail({
    to: email,
    subject: "Reset your AND AI password",
    text: `Hi ${name},\n\nReset your password with this link:\n${link}\n\nIf you did not request this, you can ignore this email. The link expires in 1 hour.`,
    html: `<p>Hi ${name},</p><p>Reset your password with this link:</p><p><a href="${link}">Reset my password</a></p><p>If you did not request this, you can ignore this email. The link expires in 1 hour.</p>`,
  });
}
