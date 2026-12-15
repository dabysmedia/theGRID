import { NextRequest, NextResponse } from "next/server"

import { resolveUserId, UserError } from "@/lib/current-user"
import { FATSECRET_ATTRIBUTION } from "@/lib/fatsecret/attribution"
import { getFatSecretRestaurantMenu } from "@/lib/fatsecret/client"

export const dynamic = "force-dynamic"

/**
 * One restaurant's menu from FatSecret (`?name=` is the restaurant exactly as
 * /api/restaurants lists it), in sections, each item a food-search item with
 * its FatSecret ids so logging stores only those.
 */
export async function GET(req: NextRequest) {
  try {
    await resolveUserId(req)
  } catch (error) {
    if (error instanceof UserError) return NextResponse.json({ error: error.message }, { status: error.status })
    throw error
  }
  const name = req.nextUrl.searchParams.get("name")?.trim() ?? ""
  if (name.length < 1 || name.length > 80) {
    return NextResponse.json({ error: "Pick a restaurant." }, { status: 400 })
  }
  const menu = await getFatSecretRestaurantMenu(name)
  if (!menu) return NextResponse.json({ available: false, restaurant: name, sections: [], itemCount: 0 })
  return NextResponse.json({ available: true, ...menu, attribution: FATSECRET_ATTRIBUTION })
}
