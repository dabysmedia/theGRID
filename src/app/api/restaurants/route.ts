import { NextRequest, NextResponse } from "next/server"

import { resolveUserId, UserError } from "@/lib/current-user"
import { FATSECRET_ATTRIBUTION } from "@/lib/fatsecret/attribution"
import { getFatSecretRestaurants } from "@/lib/fatsecret/client"

export const dynamic = "force-dynamic"

/**
 * Every restaurant in FatSecret, for the log-food Restaurants tab. FatSecret
 * only (no built-in catalog): when it is off or unreachable the answer says
 * `available: false` and the app explains that menus are unavailable.
 * Signed-in profiles only, since each fetch counts against FatSecret's quota.
 */
export async function GET(req: NextRequest) {
  try {
    await resolveUserId(req)
  } catch (error) {
    if (error instanceof UserError) return NextResponse.json({ error: error.message }, { status: error.status })
    throw error
  }
  const directory = await getFatSecretRestaurants()
  if (!directory) return NextResponse.json({ available: false, restaurants: [], popular: [] })
  return NextResponse.json({
    available: true,
    restaurants: directory.restaurants,
    popular: directory.popular,
    attribution: FATSECRET_ATTRIBUTION,
  })
}
