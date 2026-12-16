import React from "react"

// Keep both legacy bgcolor and inline colors: inboxes can strip the head or gradients.
const paper = "#0b0e10"
export const canvas = { backgroundColor: paper, color: "#f6f7f5", colorScheme: "only dark" }
export const darkBackground = { bgcolor: paper }

export function MailTheme() {
  return (
    <>
      <meta name="color-scheme" content="dark" />
      <meta name="supported-color-schemes" content="dark" />
      <style>{`
        :root { color-scheme: dark; color-scheme: only dark; supported-color-schemes: dark }
        html, body, .grid-canvas, [data-ogsb] .grid-canvas {
          background-color: ${paper} !important; color: #f6f7f5 !important
        }
        a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important }
      `}</style>
    </>
  )
}
