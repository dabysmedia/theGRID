import React from "react"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { render } from "@react-email/render"

type Template =
  | { kind: "verify"; code: string; claim?: boolean }
  | { kind: "reset"; code: string }
  | { kind: "welcome" | "deleted" }
  | { kind: "waitlist"; email: string; requestedAt: string }
  /** The requester's own confirmation that their TestFlight request arrived. Transactional, never marketing. */
  | { kind: "received"; email: string }
  /**
   * A beta invite with TestFlight install steps. Personal (default): sent by hand, one person at a
   * time. Public: the open TestFlight link, sent automatically to waitlist requesters once the
   * thegridfit.com flag is on; testers then create their own account in the app.
   */
  | { kind: "invite"; email: string; link: string; public?: boolean }

type Content = {
  subject: string
  category: string
  title: string
  intro: string
  code?: string
  details?: [string, string][]
  action?: { label: string; url: string; caption: string }
  /** Big numbered steps, each with its own button, or (no url) a picture of what to tap in the app. */
  steps?: { title: string; button?: { label: string; url: string }; tap?: [string, string] }[]
  note: string
}

const SUPPORT = "support@thegridfit.com"
const TESTFLIGHT_APP = "https://apps.apple.com/app/testflight/id899247664"
const TESTFLIGHT_LINK = /^https:\/\/testflight\.apple\.com\/join\/[A-Za-z0-9]+$/

function content(input: Template): Content {
  switch (input.kind) {
    case "verify":
    case "reset": {
      if (!/^\d{6}$/.test(input.code)) throw new Error("Expected a six-digit code")
      const reset = input.kind === "reset"
      return {
        subject: reset ? "Your theGRID password reset code" : "Your theGRID verification code",
        category: "Account security",
        title: reset ? "Reset your password." : "Verify your email.",
        intro: reset
          ? "Enter this code in theGRID to choose a new password."
          : input.claim
            ? "Enter this code in theGRID to link this email to your profile."
            : "Enter this code in theGRID to finish creating your account.",
        code: input.code,
        note: reset
          ? "Didn’t request a reset? Ignore this email. Your password hasn’t changed."
          : "Didn’t request this code? You can ignore this email.",
      }
    }
    case "welcome":
      return {
        subject: "Welcome to theGRID",
        category: "Account created",
        title: "Earn your day.",
        intro: "Your account is ready. Here’s how to get your first grade.",
        details: [
          ["01", "Record a workout, a walk, or last night’s sleep."],
          ["02", "Check your daily grade to see what counted."],
        ],
        note: "Your grade updates as you log. You don’t need to fill in everything at once.",
      }
    case "deleted":
      return {
        subject: "Your theGRID account was deleted",
        category: "Account notice",
        title: "Account deleted.",
        intro: "Your theGRID account has been deleted. Your profile and activity history can’t be restored.",
        note: "If you didn’t request this, contact support@thegridfit.com right away.",
      }
    case "waitlist":
      return {
        subject: "New theGRID TestFlight request",
        category: "TestFlight · Support",
        title: "New beta request.",
        intro: "Someone requested an invitation through thegridfit.com.",
        details: [
          ["Email", input.email],
          ["Requested (UTC)", new Date(input.requestedAt).toISOString().replace("T", " ").slice(0, 19)],
        ],
        note: "Reply to this email to contact the requester. They also get an automatic confirmation.",
      }
    case "received":
      return {
        subject: "You’re in line for the theGRID beta",
        category: "TestFlight request",
        title: "You’re in line.",
        intro: "Thanks for signing up to test theGRID. Your spot is saved.",
        details: [
          ["01", "The beta opens on iPhone through Apple’s TestFlight app."],
          ["02", "When it opens, your invite link comes to this address."],
        ],
        note: "Questions? Reply to this email. It comes straight to us.",
      }
    case "invite":
      if (!TESTFLIGHT_LINK.test(input.link)) throw new Error("Expected a https://testflight.apple.com/join/… link")
      if (input.public) return {
        subject: "You’re in: the theGRID beta is open",
        category: "TestFlight invite",
        title: "You’re in.",
        intro: "The beta is open. Three steps on your iPhone:",
        steps: [
          { title: "Get TestFlight", button: { label: "Download TestFlight", url: TESTFLIGHT_APP } },
          { title: "Join the beta", button: { label: "Join the theGRID beta", url: input.link } },
          { title: "Open theGRID and tap", tap: ["New here?", "Create an account"] },
        ],
        note: "Found a bug or have an idea? Reply to this email, or take a screenshot in theGRID to send it through TestFlight.",
      }
      return {
        subject: "Your theGRID beta invite",
        category: "TestFlight invite",
        title: "You’re in.",
        intro: "Your spot in theGRID beta is ready. Set it up on your iPhone:",
        details: [
          ["01", "Install TestFlight from the App Store."],
          ["02", "On that iPhone, open the invite link below and tap Accept."],
          ["03", "Tap Install, then open theGRID."],
        ],
        action: {
          label: "Open TestFlight invite",
          url: input.link,
          caption: "This link is just for you. Please don’t share it.",
        },
        note: "Found a bug or have an idea? Reply to this email, or take a screenshot in theGRID to send it through TestFlight.",
      }
  }
}

const lime = "#e3ed34"
const expiry = "Expires in 15 minutes. Never share this code."

const font = "Arial, Helvetica, sans-serif"
const glass = {
  backgroundColor: "#1a1f20",
  backgroundImage: "linear-gradient(148deg, rgba(255,255,255,.07), rgba(255,255,255,0) 40%, rgba(197,228,46,.035))",
  border: "1px solid #3a4141",
  borderRadius: 22,
  boxShadow: "inset 0 1px 0 rgba(255,255,255,.09), 0 12px 25px rgba(0,0,0,.16)",
}

type EmailProps = { message: Content; kind: Template["kind"] }

function DetailPanel({ message, kind }: EmailProps) {
  if (message.code) {
    const reset = kind === "reset"
    return (
      <div style={{ marginTop: 24 }}>
        <div className="digits" dir="ltr" style={{
          ...glass, backgroundColor: reset ? "#171c1e" : "#202512", borderColor: reset ? "#434a4b" : "#596133",
          borderRadius: reset ? 60 : 22,
          backgroundImage: reset ? glass.backgroundImage : "linear-gradient(150deg, #ffffff12, transparent 42%, #d7ff2912)",
          padding: "15px 0", fontFamily: "'Courier New', monospace", fontSize: 62,
          lineHeight: "120%", fontWeight: 700, letterSpacing: 8, whiteSpace: "nowrap",
          userSelect: "all", WebkitUserSelect: "all", color: reset ? "#f7faef" : "#f1fa92",
        }}>{message.code}</div>
        <p style={{ color: "#cdd2cb", fontSize: 14, lineHeight: "22px", margin: "16px 0 0" }}>{expiry}</p>
      </div>
    )
  }
  if (!message.details) return null
  const ticket = kind === "waitlist"
  return (
    <table role="presentation" cellPadding="0" cellSpacing="0" width="100%" style={{ ...(ticket ? glass : {}), marginTop: 20, textAlign: "left" }}>
      <tbody>{message.details.map(([label, value], index) => (
        <tr key={label}>
          {!ticket && <td width="48" style={{ verticalAlign: "middle" }}>
            <div style={{ ...glass, borderRadius: 10, textAlign: "center", width: 32, color: lime, font: "bold 14px/32px Courier New, monospace" }}>{label}</div>
          </td>}
          <td style={{ padding: ticket ? "17px 20px" : "10px 0", borderTop: ticket && index ? "1px dashed #59615e" : undefined, fontFamily: font, fontSize: ticket && !index ? 20 : 16, lineHeight: "24px", color: "#f0f3f5", wordBreak: "break-word", overflowWrap: "anywhere" }}>
            {ticket && <div style={{ color: lime, font: "bold 12px/20px Courier New, monospace", letterSpacing: 1, textTransform: "uppercase", marginBottom: 5 }}>{label}</div>}
            {value}
          </td>
        </tr>
      ))}</tbody>
    </table>
  )
}

/** Glass pill link (the broadcast letter's button recipe), then the raw link so it still works with images and styles off. */
function Action({ action }: { action: NonNullable<Content["action"]> }) {
  return (
    <div style={{ marginTop: 26 }}>
      <a href={action.url} style={{
        display: "inline-block", borderRadius: 60, backgroundColor: "#23291a", border: "1px solid #596133",
        backgroundImage: "linear-gradient(155deg,#40482a,#1c2217 60%,#30351e)",
        boxShadow: "inset 0 1px 0 #ffffdf66,0 6px 16px #0005", padding: "14px 23px",
        textDecoration: "none", fontFamily: font, fontWeight: 700, fontSize: 16, letterSpacing: "-.3px", color: "#f5ffa5",
      }}>{action.label} <span style={{ color: lime }}>↗</span></a>
      <p style={{ color: "#cdd2cb", fontSize: 14, lineHeight: "22px", margin: "16px 0 0", overflowWrap: "anywhere" }}>
        Or paste this into Safari on your iPhone:<br />
        <a href={action.url} style={{ color: lime, textDecoration: "none", fontFamily: "'Courier New', monospace", fontWeight: 700 }}>{action.url}</a>
      </p>
      <p style={{ color: "#abb4b6", fontSize: 14, lineHeight: "22px", margin: "6px 0 0" }}>{action.caption}</p>
    </div>
  )
}

/**
 * Three big numbered steps for a phone screen: a glass card each, the number in a lime tile, and a
 * full-width pill button that is plain HTML text, so it works with images off.
 */
function Steps({ steps }: { steps: NonNullable<Content["steps"]> }) {
  return (
    <table role="presentation" cellPadding="0" cellSpacing="0" width="100%" style={{ marginTop: 22 }}>
      <tbody>{steps.map((step, index) => (
        <tr key={step.title}><td style={{ paddingTop: index ? 12 : 0 }}>
          <table role="presentation" cellPadding="0" cellSpacing="0" width="100%" style={{ ...glass, padding: 0 }}>
            <tbody>
              <tr>
                <td width="60" style={{ padding: "18px 0 0 18px", verticalAlign: "middle" }}>
                  <div style={{
                    width: 44, height: 44, borderRadius: 13, backgroundColor: "#2a3014", border: "1px solid #596133",
                    textAlign: "center", color: lime, font: "bold 22px/44px Courier New, monospace",
                  }}>{index + 1}</div>
                </td>
                <td style={{ padding: "18px 18px 0 12px", verticalAlign: "middle", fontFamily: font, fontSize: 21, fontWeight: 700, letterSpacing: "-.5px", lineHeight: "26px", color: "#f6f7f5" }}>
                  {step.title}
                </td>
              </tr>
              <tr><td colSpan={2} style={{ padding: "14px 18px 18px" }}>
                {step.button ? (
                  <a href={step.button.url} style={{
                    display: "block", textAlign: "center", borderRadius: 60, backgroundColor: "#e3ed34",
                    padding: "16px 12px", textDecoration: "none", fontFamily: font, fontWeight: 700,
                    fontSize: 18, letterSpacing: "-.3px", color: "#0b0e10",
                  }}>{step.button.label} →</a>
                ) : step.tap ? (
                  <div style={{
                    borderRadius: 18, border: "1px dashed #8a9230", backgroundColor: "#151a12",
                    padding: "13px 16px", fontFamily: font,
                  }}>
                    <span style={{ color: lime, fontWeight: 700, fontSize: 18 }}>+</span>
                    <span style={{ color: "#f6f7f5", fontWeight: 700, fontSize: 18, marginLeft: 10 }}>{step.tap[0]}</span>
                    <span style={{ color: "#c6cccf", fontSize: 16, marginLeft: 8 }}>{step.tap[1]}</span>
                  </div>
                ) : null}
              </td></tr>
            </tbody>
          </table>
        </td></tr>
      ))}</tbody>
    </table>
  )
}

/**
 * Dot-grid notebook texture for the page (the broadcast letter's recipe). Clients that drop
 * gradients, such as Gmail, show the plain page colour. Only the requester emails use it so far.
 */
const notebook = {
  backgroundImage: "radial-gradient(circle at 1px 1px, rgba(205,220,222,.07) .6px, transparent 1px)",
  backgroundSize: "13px 13px",
}

function TransactionalEmail({ message, kind }: EmailProps) {
  const welcome = kind === "welcome"
  const dotted = kind === "received" || kind === "invite"
  const leftAligned = !message.code
  const headline = (
    <h1 className={welcome ? "welcome" : "title"} style={{
      fontSize: welcome ? 66 : 42, letterSpacing: welcome ? "-3.5px" : "-2px",
      lineHeight: welcome ? "100%" : "115%", margin: welcome ? "30px 0 0" : "0 0 13px",
      color: "#f6f7f5", fontFamily: font,
    }}>
      {welcome ? <>Earn <span style={{ color: lime }}>your day.</span></> : message.title}
    </h1>
  )
  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="color-scheme" content="dark light" />
        <meta name="supported-color-schemes" content="dark light" />
        <title>{message.subject}</title>
        <style>{`
          :root { color-scheme: dark light; supported-color-schemes: dark light }
          a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important }
          @media only screen and (max-width: 480px) {
            .outer { padding: 20px 0 !important }
            .inner { padding: 0 20px !important }
            .title { font-size: 30px !important; letter-spacing: -1.3px !important }
            .welcome { font-size: 42px !important; letter-spacing: -2px !important }
            .digits { font-size: 45px !important; letter-spacing: 5px !important }
            .category { font-size: 10px !important; letter-spacing: .6px !important }
          }
        `}</style>
      </head>
      <body style={{ backgroundColor: "#0b0e10", margin: 0, fontFamily: font, ...(dotted ? notebook : {}) }}>
        <div style={{ display: "none", maxHeight: 0, overflow: "hidden", opacity: 0 }}>{message.intro}</div>
        <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style={{ backgroundColor: "#0b0e10", ...(dotted ? notebook : {}) }}>
          <tbody><tr><td className="outer" align="center" style={{ padding: "32px 12px" }}>
            <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style={{ maxWidth: 600 }}>
              <tbody>
                <tr><td className="inner" style={{ padding: "0 52px" }}>
                  <table role="presentation" width="100%" cellPadding="0" cellSpacing="0">
                    <tbody><tr>
                      <td style={{ color: "#f6f7f5", fontFamily: font, fontSize: 23, letterSpacing: "-1.2px", whiteSpace: "nowrap" }}>
                        <img src="cid:thegrid-logo" width="35" height="35" alt="" style={{ verticalAlign: "middle", borderRadius: 9, marginRight: 7 }} />
                        <span style={{ verticalAlign: "middle" }}>the<strong>GRID</strong></span>
                      </td>
                      <td className="category" align="right" style={{ font: "bold 12px/16px Courier New, monospace", textTransform: "uppercase", color: "#afb6b9", letterSpacing: 1 }}>{message.category}</td>
                    </tr></tbody>
                  </table>
                  {welcome && headline}
                </td></tr>
                <tr><td style={{ padding: welcome ? "0 0 14px" : "20px 0 14px" }}>
                  <img src={`cid:thegrid-${kind}`} alt="" width="600" style={{ display: "block", width: "100%", height: "auto", maxWidth: 600 }} />
                </td></tr>
                <tr><td className="inner" align={leftAligned ? "left" : "center"} style={{ padding: "0 52px", fontFamily: font, color: "#f6f7f5" }}>
                  {!welcome && headline}
                  <p style={{ fontSize: 17, lineHeight: "25px", color: "#c6cccf", margin: 0 }}>{message.intro}</p>
                  <DetailPanel message={message} kind={kind} />
                  {message.action && <Action action={message.action} />}
                  {message.steps && <Steps steps={message.steps} />}
                  <p style={{ margin: "26px 0 0", paddingTop: 20, borderTop: "1px solid #303638", color: "#abb4b6", fontSize: 15, lineHeight: "23px" }}>{message.note}</p>
                  <p style={{ fontSize: 13, margin: "24px 0 0", color: "#959fa2" }}>thegridfit.com</p>
                </td></tr>
              </tbody>
            </table>
          </td></tr></tbody>
        </table>
      </body>
    </html>
  )
}

/**
 * The logo and hero art travel inside the email as inline (CID) attachments, read from
 * public/email-art (Astra's art, made by emails/artwork.ts). Nothing depends on a hosted copy,
 * and clients that block remote images (Proton, Outlook by default) still show them.
 */
export type InlineImage = { filename: string; contentId: string; content: string }

const artDir = () => path.join(process.cwd(), "public", "email-art")

async function inlineImages(kind: Template["kind"]): Promise<InlineImage[]> {
  return Promise.all(
    [["logo", "thegrid-logo"], [kind, `thegrid-${kind}`]].map(async ([file, contentId]) => ({
      filename: file + ".png",
      contentId,
      content: (await readFile(path.join(artDir(), file + ".png"))).toString("base64"),
    })),
  )
}

export async function transactionalEmail(input: Template) {
  const message = content(input)
  const text = [
    message.title, message.intro, message.code, message.code && expiry,
    ...(message.details ?? []).map(([label, value]) => label + ": " + value),
    message.action && message.action.label + ": " + message.action.url + "\n" + message.action.caption,
    ...(message.steps ?? []).map((step, i) =>
      `${i + 1}. ${step.title}${step.tap ? ` “${step.tap.join(" ")}”` : ""}${step.button ? `\n${step.button.label}: ${step.button.url}` : ""}`),
    message.note, "theGRID · thegridfit.com",
  ].filter(Boolean).join("\n\n")
  return {
    subject: message.subject,
    html: await render(<TransactionalEmail message={message} kind={input.kind} />),
    text,
    inline: await inlineImages(input.kind),
    ...(input.kind === "waitlist" ? { to: [SUPPORT], reply_to: input.email } : {}),
    // Replies from a requester or tester land in the support inbox, not the sending address.
    ...(input.kind === "received" || input.kind === "invite" ? { to: [input.email], reply_to: SUPPORT } : {}),
  }
}
