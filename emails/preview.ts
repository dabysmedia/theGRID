import { copyFile, mkdir, writeFile } from "node:fs/promises"
import { transactionalEmail } from "../src/lib/mail/transactional"
import { artwork } from "./artwork"

const samples = [
  { kind: "verify", code: "048291" },
  { kind: "reset", code: "762054" },
  { kind: "welcome" },
  { kind: "deleted" },
  { kind: "waitlist", email: "alex@example.com", requestedAt: "2026-12-15T04:22:48Z" },
] as const

async function preview() {
  const folder = "out/email-previews"
  await mkdir(folder + "/art", { recursive: true })
  await copyFile("public/icons/thegrid.png", folder + "/art/thegrid.png")
  for (const sample of samples) {
    await artwork(sample.kind, folder + "/art")
    const email = await transactionalEmail(sample)
    const html = email.html
      .replace(`cid:thegrid-${sample.kind}`, `art/${sample.kind}.png`)
      .replace("cid:thegrid-logo", "art/thegrid.png")
    await writeFile(folder + "/" + sample.kind + ".html", html)
    await writeFile(folder + "/" + sample.kind + ".txt", email.text)
  }
}

void preview()
