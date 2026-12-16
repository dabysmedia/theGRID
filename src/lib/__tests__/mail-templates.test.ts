import { describe, expect, it } from "vitest"
import { transactionalEmail } from "@/lib/mail/transactional"

describe("transactional previews", () => {
  it.each(["verify", "reset"] as const)("keeps the %s code intact and out of the subject", async kind => {
    const message = await transactionalEmail({ kind, code: "012345" })
    expect(message.subject).not.toContain("012345")
    expect(message.html).toContain(">012345<")
    expect(message.text).toContain("\n\n012345\n\n")
    expect(message.html).not.toContain("<a ")
    expect(message.text).toContain("15 minutes")
  })

  it("addresses only support, with a plain-text reply address and UTC request time", async () => {
    const message = await transactionalEmail({
      kind: "waitlist", email: "alex+test@example.com", requestedAt: "2026-12-14T23:22:48-05:00",
    })
    expect(message.to).toEqual(["support@thegridfit.com"])
    expect(message.reply_to).toBe("alex+test@example.com")
    for (const part of [message.html, message.text]) {
      expect(part).toContain("alex+test@example.com")
      expect(part).toContain("2026-12-15 04:22:48")
    }
  })

  it.each(["welcome", "deleted"] as const)("includes the %s notice in both parts", async kind => {
    const message = await transactionalEmail({ kind })
    const title = kind === "welcome" ? "Earn your day." : "Account deleted."
    expect(message.html.replace(/<[^>]+>/g, "")).toContain(title)
    expect(message.text).toContain(title)
  })
})

describe("beta requester mail", () => {
  it("confirms a request to the requester, replies to support, with no link or unsubscribe", async () => {
    const message = await transactionalEmail({ kind: "received", email: "alex+test@example.com" })
    expect(message.to).toEqual(["alex+test@example.com"])
    expect(message.reply_to).toBe("support@thegridfit.com")
    expect(message.subject).toBe("You’re on theGRID’s beta waitlist")
    expect(message.html).not.toContain("<a ")
    expect(message.html + message.text).not.toMatch(/unsubscribe/i)
    expect(message.html).not.toContain("alex+test@example.com")
    expect(message.inline.map((i) => i.contentId)).toEqual(["thegrid-logo", "thegrid-received"])
    for (const line of ["You’re in line.", "We’ll email your TestFlight invite", "Reply to this email"]) {
      expect(message.text).toContain(line)
      expect(message.html.replace(/<[^>]+>/g, "")).toContain(line)
    }
  })

  it("puts the TestFlight link in the button and in plain text, and refuses other links", async () => {
    const link = "https://testflight.apple.com/join/AbC123"
    const message = await transactionalEmail({ kind: "invite", email: "alex@example.com", link })
    expect(message.to).toEqual(["alex@example.com"])
    expect(message.reply_to).toBe("support@thegridfit.com")
    expect(message.html.match(new RegExp(`href="${link}"`, "g"))).toHaveLength(2)
    expect(message.text).toContain(link)
    expect(message.text).toMatch(/01: Install TestFlight[\s\S]*03: Tap Install/)
    for (const bad of ["http://testflight.apple.com/join/AbC123", "https://evil.example/join/AbC123", "https://testflight.apple.com/join/x\"><script>"]) {
      await expect(transactionalEmail({ kind: "invite", email: "a@x.com", link: bad })).rejects.toThrow()
    }
  })

  it("the public invite guides readers back to the email between two install links", async () => {
    const link = "https://testflight.apple.com/join/2vfDkRzm"
    const app = "https://apps.apple.com/app/testflight/id899247664"
    const message = await transactionalEmail({ kind: "invite", email: "alex@example.com", link, public: true })
    expect(message.subject).toBe("theGRID is ready to install")
    expect(message.html).toMatch(new RegExp(`href="${app}"[^>]*>Download TestFlight`))
    expect(message.html).toMatch(new RegExp(`href="${link}"[^>]*>Join the theGRID beta`))
    expect(message.html.match(/<a /g)).toHaveLength(2)
    for (const body of [message.html, message.text]) {
      expect(body).toMatch(/Download TestFlight[\s\S]*return to this email[\s\S]*Join the theGRID beta/)
      expect(body).not.toMatch(/New here|Create an account|3\. Open/)
    }
    expect(message.html).toContain("Tap Accept, then Install.")
    expect(message.text).toContain("Tap Accept, then Install.")
    expect(message.text).toContain("1. Download TestFlight: " + app)
    expect(message.text).toContain("2. Join the theGRID beta: " + link)
    expect(message.html + message.text).not.toMatch(/just for you|don’t share/i)
    expect(message.html + message.text).not.toMatch(/unsubscribe/i)
    expect(message.inline.map((i) => i.contentId)).toEqual(["thegrid-logo", "thegrid-invite"])
  })
})

describe("account emails use the designed templates", () => {
  it("maps each code purpose to its template, with the code in both parts", async () => {
    const { codeEmail } = await import("@/lib/auth/emails")
    const signup = await codeEmail("signup", "a@x.com", "482913")
    const claim = await codeEmail("claim-email", "a@x.com", "482913")
    const reset = await codeEmail("reset-password", "a@x.com", "482913")
    expect(signup.subject).toBe("Your theGRID verification code")
    expect(signup.html).toContain("finish creating your account")
    expect(claim.html).toContain("link this email to your profile")
    expect(reset.subject).toBe("Your theGRID password reset code")
    for (const mail of [signup, claim, reset]) {
      expect(mail.to).toBe("a@x.com")
      expect(mail.html).toContain(">482913<")
      expect(mail.html).toContain("cid:thegrid-logo")
      expect(mail.inline?.map((i) => i.contentId)).toEqual(["thegrid-logo", mail === reset ? "thegrid-reset" : "thegrid-verify"])
      expect(mail.text).toContain("\n\n482913\n\n")
    }
  })

  it("renders welcome and account-deleted from the templates", async () => {
    const { welcomeEmail, accountDeletedEmail } = await import("@/lib/auth/emails")
    expect((await welcomeEmail("a@x.com")).html).toContain("cid:thegrid-welcome")
    const deleted = await accountDeletedEmail("a@x.com")
    expect(deleted.subject).toBe("Your theGRID account was deleted")
    expect(deleted.html).toContain("cid:thegrid-deleted")
    expect(deleted.inline?.every((i) => i.content.length > 1000)).toBe(true)
  })
})

describe("inline images reach Resend", () => {
  it("sends each inline image as an attachment with its content_id", async () => {
    const { sendMail } = await import("@/lib/mail/send")
    const { welcomeEmail } = await import("@/lib/auth/emails")
    const calls: RequestInit[] = []
    const fetch = (async (_url: string, init: RequestInit) => {
      calls.push(init)
      return new Response(JSON.stringify({ id: "msg_1" }), { status: 200 })
    }) as unknown as typeof globalThis.fetch
    await sendMail(await welcomeEmail("a@x.com"), {
      env: { RESEND_API_KEY: "re_key", MAIL_FROM: "theGRID <login@thegridfit.com>" },
      fetch,
      log: () => {},
    })
    const body = JSON.parse(calls[0].body as string)
    expect(body.attachments.map((a: { filename: string; content_id: string }) => [a.filename, a.content_id])).toEqual([
      ["logo.png", "thegrid-logo"],
      ["welcome.png", "thegrid-welcome"],
    ])
    expect(body.html).toContain('src="cid:thegrid-welcome"')
  })
})

describe("dark-only mail", () => {
  it("keeps the same dark canvas even without a stylesheet in every mail family", async () => {
    const { businessLetter } = await import("../../../emails/business")
    const { businessCopy } = await import("../../../emails/business-copy")
    const { broadcastLetter } = await import("../../../emails/letter")
    const { letter } = await import("../../../emails/letter-copy")
    const { alreadyHaveAccountEmail, passwordChangedEmail } = await import("@/lib/auth/emails")
    const email = "alex@example.com"
    const link = "https://testflight.apple.com/join/EXAMPLE1"
    const notices = await Promise.all([alreadyHaveAccountEmail(email), passwordChangedEmail(email)])
    for (const notice of notices) {
      expect(notice.inline?.map(image => image.contentId)).toEqual(["thegrid-logo"])
      expect(notice.html).not.toContain("<a ")
      expect(notice.text).toContain("sign-in screen")
    }
    const messages = await Promise.all([
      ...notices, businessLetter(businessCopy), broadcastLetter(letter),
      transactionalEmail({ kind: "verify", code: "012345" }),
      transactionalEmail({ kind: "reset", code: "012345" }),
      transactionalEmail({ kind: "welcome" }), transactionalEmail({ kind: "deleted" }),
      transactionalEmail({ kind: "waitlist", email, requestedAt: "2026-12-16T00:00:00Z" }),
      transactionalEmail({ kind: "received", email }),
      transactionalEmail({ kind: "invite", email, link }),
      transactionalEmail({ kind: "invite", email, link, public: true }),
    ])
    for (const { html } of messages) {
      expect(html).toContain('name="color-scheme" content="dark"')
      expect(html).toContain('name="supported-color-schemes" content="dark"')
      expect(html).not.toContain("dark light")
      for (const tag of ["body", "table"]) {
        const opening = html?.match(new RegExp("<" + tag + "[^>]*>"))?.[0]
        expect(opening).toContain('bgcolor="#0b0e10"')
        expect(opening).toContain("background-color:#0b0e10")
        expect(opening).toContain("color:#f6f7f5")
      }
    }
  })
})
