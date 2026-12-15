import { NextRequest, NextResponse } from "next/server"

import { resolveUserId, UserError } from "@/lib/current-user"
import { FATSECRET_ATTRIBUTION } from "@/lib/fatsecret/attribution"
import { autocompleteFatSecret } from "@/lib/fatsecret/client"
import { isFatSecretEnabled } from "@/lib/fatsecret/config"

export const dynamic = "force-dynamic"

/**
 * Search-as-you-type suggestions from FatSecret: `GET ?q=chic` →
 * `{ suggestions: ["chicken", "chicken breast", …], attribution }`.
 * Signed-in profiles only (each call counts against FatSecret's quota).
 * Empty, never an error, when FatSecret is off or unavailable: the search box
 * works the same without suggestions.
 */
export async function GET(req: NextRequest) {
  try {
    await resolveUserId(req)
  } catch (e) {
    if (e instanceof UserError) return NextResponse.json({ error: e.message, suggestions: [] }, { status: e.status })
    throw e
  }
  const q = req.nextUrl.searchParams.get("q")?.trim() ?? ""
  if (q.length < 2 || q.length > 80 || /^\d+$/.test(q) || !isFatSecretEnabled()) {
    return NextResponse.json({ suggestions: [] })
  }
  const suggestions = await autocompleteFatSecret(q, 6)
  return NextResponse.json(
    suggestions.length > 0 ? { suggestions, attribution: FATSECRET_ATTRIBUTION } : { suggestions },
  )
}
