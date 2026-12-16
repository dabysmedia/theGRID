import React from "react"
import { render } from "@react-email/render"

export type Letter = {
  subject: string
  preheader: string
  label?: string
  title?: string
  greeting?: string
  message: string
  closing?: string
  signature?: string
  action?: { label: string; url: string }
  postalAddress?: string
}

const unsubscribe = "{{{RESEND_UNSUBSCRIBE_URL}}}"
const lime = "#e3ed34"
const paper = "#0b0e10"
const font = "Arial, Helvetica, sans-serif"
const paragraph = { margin: "0 0 19px", fontSize: 17, lineHeight: "27px", color: "#d1d6d7" }
const table = { role: "presentation", cellPadding: 0, cellSpacing: 0, width: "100%" }
const link = { color: "#b7c1c4", textDecoration: "underline" }

// A tapered line of light, built from table cells so it survives image blocking.
function Rule() {
  const stops = ["#e3ed34", "#bdc93a", "#919e35", "#707e31", "#525e2a", "#3c4627", "#303a25", "#283023", "#222a23", "#202625", "#1d2324", "#1b2022"]
  return <table {...table} style={{ tableLayout: "fixed" }}><tbody><tr>
    {stops.map((color, i) => <td key={color} height="2" style={{
      fontSize: 0, lineHeight: 0, backgroundColor: color,
      backgroundImage: `linear-gradient(90deg,${color},${stops[i + 1] || color})`,
      boxShadow: i < 3 ? "0 0 14px #deed3640" : undefined,
    }}>&nbsp;</td>)}
  </tr></tbody></table>
}

// Fade each contour independently so the corner dissolves without a mask.
const contours = Array.from({ length: 16 }, (_, i) => {
  const radius = 25 + i * 10
  const alpha = (.21 * (1 - i / 16) ** 1.4).toFixed(3)
  return `transparent ${radius - 1}px, rgba(227,237,25,${alpha}) ${radius}px, transparent ${radius + 1}px`
}).join(", ")

export async function broadcastLetter(copy: Letter) {
  if (!copy.message.trim() || !copy.subject.trim()) throw Error("A subject and message are required")
  if (copy.action && new URL(copy.action.url).protocol !== "https:") throw Error("Use an HTTPS button link")
  const paragraphs = copy.message.trim().split(/\r?\n\s*\r?\n/)
  const html = await render(<html lang="en">
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta name="color-scheme" content="dark light" />
      <meta name="supported-color-schemes" content="dark light" />
      <title>{copy.subject}</title>
      <style>{`
        :root { color-scheme: dark light }
        a[x-apple-data-detectors] { color: inherit !important }
        @media only screen and (max-width:480px) {
          .page { padding:24px 22px 0 !important }
          .body { padding:25px 22px 24px !important }
          .headline { font-size:39px !important; letter-spacing:-2px !important }
          .label { font-size:10px !important; letter-spacing:.6px !important }
        }
      `}</style>
    </head>
    <body style={{ margin: 0, backgroundColor: paper, fontFamily: font }}>
      <div style={{ display: "none", maxHeight: 0, overflow: "hidden" }}>{copy.preheader}</div>
      <table {...table} style={{ backgroundColor: paper,
        backgroundImage: "radial-gradient(circle at 1px 1px, rgba(205,220,222,.065) .6px, transparent 1px)",
        backgroundSize: "13px 13px",
      }}><tbody><tr><td align="center">
        <table {...table} style={{ maxWidth: 600 }}><tbody><tr><td className="page" style={{
          padding: "38px 52px 0", color: "#f6f7f5", fontFamily: font, overflowWrap: "anywhere",
          backgroundImage: `radial-gradient(ellipse 185px 110px at -20px -14px, ${contours}), radial-gradient(ellipse 220px 124px at 0 0, #cadf301c, transparent)`,
        }}>
          <table {...table}><tbody><tr>
            <td style={{ fontSize: 23, letterSpacing: "-1.2px", whiteSpace: "nowrap", paddingBottom: 25 }}>
              <img src="https://thegridfit.com/thegrid.png" width="35" height="35" alt="" style={{ verticalAlign: "middle", borderRadius: 9, marginRight: 7 }} />
              <span style={{ verticalAlign: "middle" }}>the<strong>GRID</strong></span>
            </td>
            <td className="label" align="right" style={{ font: "bold 12px/16px Courier New, monospace", letterSpacing: 1, textTransform: "uppercase", color: "#afb6b9", padding: "0 0 25px 12px" }}>{copy.label}</td>
          </tr></tbody></table>
          <Rule />
          {copy.title && <h1 className="headline" style={{ margin: "30px 0 0", fontSize: 54, lineHeight: "103%", letterSpacing: "-3px", color: "#f6f7f5" }}>
              {copy.title.replace(/([.!?])$/, "")}<span style={{ color: lime }}>{copy.title.match(/[.!?]$/)?.[0]}</span>
          </h1>}
        </td></tr><tr><td className="body" style={{ padding: "28px 52px 38px", fontFamily: font, overflowWrap: "anywhere" }}>
          <div>
            {copy.greeting && <p style={paragraph}>{copy.greeting}</p>}
            {paragraphs.map((p, i) => <p key={i} style={paragraph}>{p.split(/\r?\n/).map((line, j) =>
              <React.Fragment key={j}>{j > 0 && <br />}{line}</React.Fragment>)}</p>)}
            {copy.action && <div style={{ padding: "6px 0 20px" }}><a href={copy.action.url} style={{
              display: "inline-block", borderRadius: 60, backgroundColor: "#23291a", border: "1px solid #596133",
              backgroundImage: "linear-gradient(155deg,#40482a,#1c2217 60%,#30351e)",
              boxShadow: "inset 0 1px 0 #ffffdf66,0 6px 16px #0005", padding: "14px 23px",
              textDecoration: "none", fontWeight: 700, fontSize: 16, color: "#f5ffa5",
            }}>{copy.action.label} <span style={{ color: lime }}>↗</span></a></div>}
            {copy.closing && <p style={{ ...paragraph, margin: "28px 0 3px" }}>{copy.closing}</p>}
            {copy.signature && <p style={{ margin: 0, fontSize: 26, letterSpacing: "-1.1px", fontWeight: 700, color: lime }}>{copy.signature}</p>}
          </div>
          <div style={{ marginTop: 36, borderTop: "1px solid #303638", paddingTop: 20, color: "#a6b0b3", fontSize: 13, lineHeight: "21px" }}>
            You signed up for theGRID beta and launch updates.<br />
            <a style={link} href="https://thegridfit.com/">thegridfit.com</a> &nbsp;·&nbsp; <a style={link} href={unsubscribe}>Unsubscribe</a>
            {copy.postalAddress && <div>{copy.postalAddress}</div>}
          </div>
        </td></tr></tbody></table>
      </td></tr></tbody></table>
    </body>
  </html>)
  const text = [copy.title, copy.greeting, ...paragraphs, copy.action && copy.action.label + " " + copy.action.url,
    [copy.closing, copy.signature].filter(Boolean).join("\n"), "You signed up for theGRID beta and launch updates.",
    "thegridfit.com · Unsubscribe " + unsubscribe, copy.postalAddress].filter(Boolean).join("\n\n")
  return { subject: copy.subject, html, text }
}
