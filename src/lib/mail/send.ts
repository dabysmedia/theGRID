import "server-only"

/**
 * Outgoing mail (sign-up and reset codes, account notices) through Resend's HTTP API.
 *
 * Configuration on Railway: RESEND_API_KEY and MAIL_FROM (`theGRID <login@thegridfit.com>`,
 * on the domain verified in Resend). Without them:
 * - development prints the whole message to the console, so codes can be read off the log;
 * - production sends nothing and logs only that mail isn't configured, never the content,
 *   because the content carries sign-in codes.
 */

export type MailMessage = {
  to: string
  subject: string
  text: string
  html?: string
  /** Images the HTML shows as `cid:<contentId>`; content is base64. */
  inline?: { filename: string; contentId: string; content: string }[]
}

export type MailResult =
  | { sent: true; id: string | null }
  | { sent: false; reason: "not-configured" | "rejected" | "unreachable"; detail?: string }

type MailEnv = Record<string, string | undefined>

export type MailDeps = {
  env?: MailEnv
  fetch?: typeof fetch
  log?: (line: string) => void
}

const RESEND_URL = "https://api.resend.com/emails"
const TIMEOUT_MS = 10_000

export function mailConfigured(env: MailEnv = process.env): boolean {
  return !!env.RESEND_API_KEY?.trim() && !!env.MAIL_FROM?.trim()
}

export async function sendMail(message: MailMessage, deps: MailDeps = {}): Promise<MailResult> {
  const env = deps.env ?? process.env
  const log = deps.log ?? ((line: string) => console.log(line))
  if (!mailConfigured(env)) {
    if (env.NODE_ENV === "production") {
      log(`[mail] not configured (RESEND_API_KEY / MAIL_FROM); dropped "${message.subject}"`)
    } else {
      log(`[mail] (dev, not sent) to=${message.to} subject="${message.subject}"\n${message.text}`)
    }
    return { sent: false, reason: "not-configured" }
  }

  const doFetch = deps.fetch ?? fetch
  try {
    const res = await doFetch(RESEND_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY!.trim()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.MAIL_FROM!.trim(),
        to: [message.to],
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
        ...(message.inline?.length
          ? {
              attachments: message.inline.map((i) => ({
                filename: i.filename,
                content: i.content,
                content_id: i.contentId,
              })),
            }
          : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) {
      const detail = (await res.text().catch(() => "")).slice(0, 300)
      log(`[mail] Resend refused "${message.subject}": ${res.status} ${detail}`)
      return { sent: false, reason: "rejected", detail: `${res.status}` }
    }
    const body = (await res.json().catch(() => null)) as { id?: unknown } | null
    return { sent: true, id: typeof body?.id === "string" ? body.id : null }
  } catch (err) {
    log(`[mail] could not reach Resend for "${message.subject}": ${String(err)}`)
    return { sent: false, reason: "unreachable" }
  }
}
