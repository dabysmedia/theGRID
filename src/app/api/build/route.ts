import { NextResponse } from "next/server"
import { serverBuildId } from "@/lib/build-id"

export const dynamic = "force-dynamic"

/** Which build the server runs, so an app left open since an older deploy can tell it is behind. */
export function GET() {
  return NextResponse.json(
    { build: serverBuildId() },
    { headers: { "Cache-Control": "no-store, must-revalidate" } },
  )
}
