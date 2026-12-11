import { readFileSync } from "node:fs"
import { join } from "node:path"

let cached: string | null = null

/**
 * The id of the build this server runs: Next writes it to `.next/BUILD_ID`
 * (the standalone server keeps a copy beside `server.js`). Always "dev" under
 * `next dev`, and when the file is missing, so nothing ever compares unequal.
 */
export function serverBuildId(): string {
  if (cached != null) return cached
  // `next build` beside a running `next dev` writes a BUILD_ID the dev server
  // must not report, or the dev hub would reload itself.
  if (process.env.NODE_ENV !== "production") return (cached = "dev")
  try {
    cached = readFileSync(join(/* turbopackIgnore: true */ process.cwd(), ".next", "BUILD_ID"), "utf8").trim() || "dev"
  } catch {
    cached = "dev"
  }
  return cached
}
