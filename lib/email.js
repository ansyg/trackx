import { LOGO_CID } from "./logo.js";
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const BRAND = "#0a7c6c", INK = "#0f2a36", MUTE = "#5b6f7c";

function shell({ title, preheader, headline, subline, body }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#eef3f2;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3f2;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 8px 30px rgba(15,42,54,.10);">
<tr><td style="background:linear-gradient(135deg,#0b2230 0%,#0a7c6c 100%);background-color:#0b2230;padding:30px 32px 26px;">
<img src="cid:${LOGO_CID}" width="44" height="44" alt="BillSoft" style="display:block;border-radius:12px;margin-bottom:14px;background:#fff;">
<div style="font-family:Arial,Helvetica,sans-serif;font-size:22px;font-weight:800;letter-spacing:-.02em;color:#fff;">BillSoft<span style="font-size:11px;vertical-align:super;opacity:.8"> Device Tracking</span></div>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:26px;line-height:1.25;font-weight:800;color:#fff;margin-top:14px;">${esc(headline)}</div>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#bfe0d9;margin-top:4px;">${esc(subline)}</div>
</td></tr>
<tr><td style="padding:30px 32px 26px;font-family:Arial,Helvetica,sans-serif;color:${INK};">${body}</td></tr>
<tr><td style="padding:20px 32px 28px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:${MUTE};border-top:1px solid #eef3f2;">
This is an automated message from the <b>BillSoft Device Tracking</b> system. Please do not reply.<br>
BillSoft Device Tracking
</td></tr></table></td></tr></table></body></html>`;
}
const p = (h) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${INK};">${h}</p>`;
const small = (h) => `<p style="margin:0 0 6px;font-size:13px;line-height:1.55;color:${MUTE};">${h}</p>`;
const button = (href, label) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 22px;"><tr><td style="background:${BRAND};border-radius:999px;"><a href="${esc(href)}" style="display:inline-block;padding:14px 34px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:700;color:#fff;text-decoration:none;">${esc(label)}</a></td></tr></table>`;

/** kind: "reset" | "invite". Returns {subject, text, html}. */
export function buildLinkEmail({ kind, name, link }) {
  const invite = kind === "invite";
  const hours = invite ? "24 hours" : "1 hour";
  const first = String(name || "there").split(" ")[0];
  const subject = invite ? "You’ve been invited to BillSoft Device Tracking" : "Reset your BillSoft Device Tracking password";
  const lead = invite
    ? "You have been given access to <b>BillSoft Device Tracking</b>, the device location and zone manager. Set your password to get started."
    : "We received a request to reset the password for your <b>BillSoft Device Tracking</b> account.";
  const html = shell({
    title: subject,
    preheader: invite ? "Set your password to start using BillSoft Device Tracking." : "Use this one-time link to choose a new password.",
    headline: invite ? "Welcome to BillSoft Device Tracking" : "Reset your password",
    subline: invite ? "Your account is ready" : "A one-time link, valid for " + hours,
    body:
      p(`Hello ${esc(first)},`) + p(lead) +
      button(link, invite ? "Set my password" : "Choose a new password") +
      small(`This link works once and expires in ${hours}.`) +
      small(`If the button doesn’t work, copy this address into your browser:<br><span style="word-break:break-all;color:${INK};">${esc(link)}</span>`) +
      small(invite ? "If you weren’t expecting this, you can ignore the email." : "If you didn’t ask for this, ignore the email — your password stays unchanged."),
  });
  const text = [
    `Hello ${first},`, "",
    invite ? "You have been given access to BillSoft Device Tracking. Set your password to get started." : "We received a request to reset your BillSoft Device Tracking password.",
    "", link, "", `This link works once and expires in ${hours}.`,
    invite ? "" : "If you didn’t ask for this, ignore this email.", "",
    "BillSoft Device Tracking.",
  ].join("\n");
  return { subject, text, html };
}
export function buildTestEmail(by) {
  const html = shell({
    title: "BillSoft Device Tracking test email", preheader: "Your BillSoft Device Tracking email settings work.",
    headline: "Email is working", subline: "Test message",
    body: p("This is a test message sent from the BillSoft Device Tracking system" + (by ? " by <b>" + esc(by) + "</b>" : "") + ".") + small("If you can read this, password-reset and invitation emails will be delivered."),
  });
  return { subject: "BillSoft Device Tracking test email", text: "Your BillSoft Device Tracking email settings work.\n\nBillSoft Device Tracking.", html };
}
