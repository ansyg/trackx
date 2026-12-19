import nodemailer from "nodemailer";
import { LOGO_CID, LOGO_PNG_BASE64 } from "./logo.js";

/**
 * Outgoing email over plain SMTP (SMTP_HOST / PORT / USER / PASSWORD / FROM), same pattern as BillSoft's e-VICOBA.
 * Without a configured server, development logs the message; production never logs it (it can hold a live single-use link).
 * Port 465 connects over TLS; other ports start plain and upgrade (STARTTLS).
 */
let transporter;

export function isEmailConfigured() {
  if (!process.env.SMTP_HOST || !fromAddress()) return false;
  return !process.env.SMTP_USER || Boolean(process.env.SMTP_PASSWORD);
}
function getTransporter() {
  if (transporter !== undefined) return transporter;
  if (!isEmailConfigured()) return (transporter = null);
  const port = Number(process.env.SMTP_PORT) || 587;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transporter;
}
const attachments = (html) =>
  html?.includes("cid:" + LOGO_CID)
    ? [{ filename: "billsoft.png", content: Buffer.from(LOGO_PNG_BASE64, "base64"), contentType: "image/png", cid: LOGO_CID, contentDisposition: "inline" }]
    : [];
const fromAddress = () => process.env.SMTP_FROM || (process.env.SMTP_USER?.includes("@") ? process.env.SMTP_USER : "");

/** Sends and reports instead of throwing; `error` is the mail server's own message and never holds the password. */
export async function trySendEmail({ to, subject, text, html }) {
  const t = getTransporter();
  if (!t) {
    if (process.env.NODE_ENV === "production")
      console.error(`[email] SMTP is not configured: "${subject}" was not sent.`);
    else console.log(`[email:dev] to=${to}\nsubject=${subject}\n\n${text}\n`);
    return { delivered: false, error: "SMTP is not configured (SMTP_HOST, SMTP_FROM and SMTP_PASSWORD when SMTP_USER is set)." };
  }
  try {
    await t.sendMail({ from: fromAddress(), to, subject, text, html, attachments: attachments(html) });
    return { delivered: true };
  } catch (err) {
    transporter = undefined;
    return { delivered: false, error: err instanceof Error ? err.message : String(err) };
  }
}
export function emailSettings() {
  return {
    configured: isEmailConfigured(),
    host: process.env.SMTP_HOST || null,
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || null,
    passwordSet: Boolean(process.env.SMTP_PASSWORD),
    from: fromAddress() || null,
  };
}
