import { copyFile, mkdir, writeFile } from "node:fs/promises"
import { transactionalEmail } from "../src/lib/mail/transactional"
import { artwork } from "./artwork"
import { broadcastLetter } from "./letter"
import { letter } from "./letter-copy"
import { businessLetter } from "./business"
import { businessCopy } from "./business-copy"

const samples = [
  { kind: "verify", code: "048291" },
  { kind: "reset", code: "762054" },
  { kind: "existing" },
  { kind: "changed" },
  { kind: "welcome" },
  { kind: "deleted" },
  { kind: "waitlist", email: "alex@example.com", requestedAt: "2026-12-15T04:22:48Z" },
  { kind: "received", email: "alex@example.com" },
  { kind: "invite", email: "alex@example.com", link: "https://testflight.apple.com/join/EXAMPLE1" },
] as const

async function preview() {
  const folder = "out/email-previews"
  await mkdir(folder + "/art", { recursive: true })
  await copyFile("public/icons/thegrid.png", folder + "/art/thegrid.png")
  const note = await broadcastLetter(letter)
  await writeFile(folder + "/letter.html", note.html)
  await writeFile(folder + "/letter.txt", note.text)
  const business = await businessLetter(businessCopy)
  await writeFile(folder + "/business.html", business.html)
  await writeFile(folder + "/business.txt", business.text)
  for (const sample of samples) {
    if (sample.kind !== "existing" && sample.kind !== "changed") await artwork(sample.kind, folder + "/art")
    const email = await transactionalEmail(sample)
    const html = email.html
      .replace(`cid:thegrid-${sample.kind}`, `art/${sample.kind}.png`)
      .replace("cid:thegrid-logo", "art/thegrid.png")
    await writeFile(folder + "/" + sample.kind + ".html", html)
    await writeFile(folder + "/" + sample.kind + ".txt", email.text)
  }
}

void preview()
