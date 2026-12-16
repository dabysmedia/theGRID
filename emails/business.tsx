import React from "react"
import { render } from "@react-email/render"

// Direct correspondence only. Subscriber campaigns use broadcastLetter.
export type BusinessLetter = {
  subject: string
  greeting: string
  message: string
  closing: string
  name: string
  company: string
  role?: string
  email?: string
}

const table = { role: "presentation", width: "100%", cellPadding: 0, cellSpacing: 0 }
const paper = "#0b0e10"
const ink = "#f6f7f5"
const font = "Arial, Helvetica, sans-serif"
const paragraph = { margin: "0 0 14px", fontSize: 16, lineHeight: "24px", color: "#d4d9db" }
const link = { color: "#aeb8bb", textDecoration: "none" }
const rings = Array.from({ length: 12 }, (_, i) => {
  const r = 26 + i * 10
  return `transparent ${r - 1}px, rgba(227,237,25,${(.16 * (1 - i / 12) ** 1.4).toFixed(3)}) ${r}px, transparent ${r + 1}px`
}).join(", ")

export async function businessLetter(copy: BusinessLetter) {
  if (!copy.subject.trim() || !copy.message.trim()) throw Error("A subject and message are required")
  const paragraphs = copy.message.trim().split(/\r?\n\s*\r?\n/)
  const affiliation = [copy.role, copy.company].filter(Boolean).join(" · ")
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
          .sheet { padding: 20px 22px 28px !important }
          .subject { font-size: 22px !important; line-height: 27px !important }
        }
      `}</style>
    </head>
    <body style={{ margin: 0, backgroundColor: paper, fontFamily: font }}>
      <table {...table} style={{ backgroundColor: paper }}><tbody><tr><td align="center">
        <table {...table} style={{ maxWidth: 600 }}><tbody><tr>
          <td className="sheet" align="left" style={{
            padding: "28px 40px 34px", fontFamily: font, color: ink, overflowWrap: "anywhere",
            backgroundImage: `radial-gradient(ellipse 150px 92px at -15px -12px, ${rings}), radial-gradient(ellipse 180px 98px at 0 0, #cadf3014, transparent), radial-gradient(circle at 1px 1px, rgba(205,220,222,.042) .6px, transparent 1px)`,
            backgroundSize: "100% 100%, 100% 100%, 14px 14px",
          }}>
            <table {...table}><tbody><tr>
              <td style={{ fontSize: 20, letterSpacing: "-1px", whiteSpace: "nowrap", color: ink }}>
                <img src="https://thegridfit.com/thegrid.png" width="29" height="29" alt="" style={{ verticalAlign: "middle", borderRadius: 7, marginRight: 7 }} />
                <span style={{ verticalAlign: "middle" }}>the<strong>GRID</strong></span>
              </td>
              <td align="right" style={{ fontSize: 13 }}><a href="https://thegridfit.com/" style={link}>thegridfit.com</a></td>
            </tr></tbody></table>
            <table {...table} style={{ marginTop: 16 }}><tbody><tr>
              <td width="34" height="1" style={{ fontSize: 0, lineHeight: 0, backgroundColor: "#d3e634" }}>&nbsp;</td>
              <td height="1" style={{ fontSize: 0, lineHeight: 0, backgroundColor: "#303638" }}>&nbsp;</td>
            </tr></tbody></table>
            <h1 className="subject" style={{ color: ink, margin: "22px 0 18px", fontSize: 25, lineHeight: "30px", letterSpacing: "-.8px" }}>{copy.subject}</h1>
            <p style={paragraph}>{copy.greeting}</p>
            {paragraphs.map((p, i) => <p key={i} style={paragraph}>{p.split(/\r?\n/).map((line, j) =>
              <React.Fragment key={j}>{j > 0 && <br />}{line}</React.Fragment>)}</p>)}
            <p style={{ ...paragraph, margin: "20px 0 12px" }}>{copy.closing}</p>
            <div style={{ borderLeft: "2px solid #b8c537", paddingLeft: 12, fontSize: 14, lineHeight: "21px", color: "#afb9bc" }}>
              <strong style={{ color: ink, fontSize: 16 }}>{copy.name}</strong><br />
              {affiliation}
              {copy.email && <div><a style={link} href={"mailto:" + copy.email}>{copy.email}</a></div>}
            </div>
          </td>
        </tr></tbody></table>
      </td></tr></tbody></table>
    </body>
  </html>)
  const signature = [copy.name, affiliation, copy.email, "https://thegridfit.com/"].filter(Boolean).join("\n")
  const text = [copy.subject, copy.greeting, ...paragraphs, copy.closing, signature].join("\n\n")
  return { subject: copy.subject, html, text }
}
