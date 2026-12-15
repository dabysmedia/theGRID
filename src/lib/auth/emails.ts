import type { MailMessage } from "@/lib/mail/send"
import { transactionalEmail } from "@/lib/mail/transactional"

/**
 * The account emails. Codes, welcome and account-deleted use the designed templates in
 * `src/lib/mail/transactional.tsx` (rendered HTML plus a plain-text part). The two notices that
 * have no design yet (already-have-an-account, password changed) keep the simple layout below.
 * No links: codes are typed into the app or the web, so a phished link can never sign anyone in.
 */

export type CodePurpose = "signup" | "claim-email" | "reset-password"

export async function codeEmail(purpose: CodePurpose, to: string, code: string): Promise<MailMessage> {
  const mail =
    purpose === "reset-password"
      ? await transactionalEmail({ kind: "reset", code })
      : await transactionalEmail({ kind: "verify", code, claim: purpose === "claim-email" })
  return { to, subject: mail.subject, text: mail.text, html: mail.html, inline: mail.inline }
}

/** After a new sign-up is confirmed. Not after a crew profile is claimed: those people are already in. */
export async function welcomeEmail(to: string): Promise<MailMessage> {
  const mail = await transactionalEmail({ kind: "welcome" })
  return { to, subject: mail.subject, text: mail.text, html: mail.html, inline: mail.inline }
}

export async function accountDeletedEmail(to: string): Promise<MailMessage> {
  const mail = await transactionalEmail({ kind: "deleted" })
  return { to, subject: mail.subject, text: mail.text, html: mail.html, inline: mail.inline }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

function html(lines: string[]): string {
  const body = lines.map((l) => `<p style="margin:0 0 12px">${escapeHtml(l)}</p>`).join("")
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;color:#111;max-width:480px">${body}</div>`
}

/** Sent instead of a code when someone tries to sign up or claim with an address that already has an account. */
export function alreadyHaveAccountEmail(to: string): MailMessage {
  const lines = [
    "Someone (probably you) tried to use this email for a new theGRID account, but it already has one.",
    "Sign in with this email instead. If you forgot your password, choose “Forgot password” on the sign-in screen.",
    "If this wasn't you, you can ignore this email; your account is unchanged.",
  ]
  return { to, subject: "You already have a theGRID account", text: `${lines.join("\n\n")}\n\n— theGRID`, html: html(lines) }
}

export function passwordChangedEmail(to: string): MailMessage {
  const lines = [
    "The password for your theGRID account was just changed, and other devices were signed out.",
    "If this wasn't you, reset your password from the sign-in screen right away.",
  ]
  return { to, subject: "Your theGRID password changed", text: `${lines.join("\n\n")}\n\n— theGRID`, html: html(lines) }
}
