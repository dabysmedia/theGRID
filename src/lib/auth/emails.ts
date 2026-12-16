import type { MailMessage } from "@/lib/mail/send"
import { transactionalEmail } from "@/lib/mail/transactional"

/**
 * All account messages share the dark transactional layout and a plain-text fallback.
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

/** Used instead of a code when the address already belongs to an account. */
export async function alreadyHaveAccountEmail(to: string): Promise<MailMessage> {
  const mail = await transactionalEmail({ kind: "existing" })
  return { to, subject: mail.subject, text: mail.text, html: mail.html, inline: mail.inline }
}

export async function passwordChangedEmail(to: string): Promise<MailMessage> {
  const mail = await transactionalEmail({ kind: "changed" })
  return { to, subject: mail.subject, text: mail.text, html: mail.html, inline: mail.inline }
}
