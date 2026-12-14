import type { MailMessage } from "@/lib/mail/send"

/**
 * The account emails. Plain text first (it's what most clients preview); the HTML is the same
 * words with the code made large. No links: codes are typed into the app or the web, so a
 * phished link can never sign anyone in.
 */

export type CodePurpose = "signup" | "claim-email" | "reset-password"

const INTRO: Record<CodePurpose, { subject: string; line: string }> = {
  signup: { subject: "Your theGRID sign-up code", line: "Enter this code to finish creating your account:" },
  "claim-email": {
    subject: "Your theGRID account code",
    line: "Enter this code to secure your profile with this email:",
  },
  "reset-password": { subject: "Your theGRID password reset code", line: "Enter this code to choose a new password:" },
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!)
}

function html(lines: string[], code?: string): string {
  const body = lines.map((l) => `<p style="margin:0 0 12px">${escapeHtml(l)}</p>`).join("")
  const codeBlock = code
    ? `<p style="font-size:32px;font-weight:700;letter-spacing:6px;margin:8px 0 20px">${escapeHtml(code)}</p>`
    : ""
  return `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:15px;color:#111;max-width:480px">${
    lines.length ? body.replace("</p>", `</p>${codeBlock}`) : codeBlock
  }</div>`
}

export function codeEmail(purpose: CodePurpose, to: string, code: string): MailMessage {
  const { subject, line } = INTRO[purpose]
  const lines = [
    line,
    "It works for 15 minutes. If you didn't ask for it, you can ignore this email; nothing changes.",
  ]
  return {
    to,
    subject,
    text: `${lines[0]}\n\n    ${code}\n\n${lines[1]}\n\n— theGRID`,
    html: html(lines, code),
  }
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

export function accountDeletedEmail(to: string): MailMessage {
  const lines = [
    "Your theGRID account and everything in it were deleted, as you asked.",
    "This can't be undone. You're welcome back any time with a new account.",
  ]
  return { to, subject: "Your theGRID account was deleted", text: `${lines.join("\n\n")}\n\n— theGRID`, html: html(lines) }
}
