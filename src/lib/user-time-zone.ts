import "server-only"

import type { NextRequest } from "next/server"

import { prisma } from "@/lib/prisma"
import { isValidStepsTimeZone } from "@/lib/steps-day"

/** The header the app sends with every request: the phone's IANA time zone ("America/New_York"). */
export const TIME_ZONE_HEADER = "x-time-zone"

/**
 * Keeps the profile's time zone in step with the device it's used from. Without one, the server
 * works out "today" in its own zone (UTC on Railway), which runs a day ahead of the member from
 * midnight to 5am Eastern: the grade suggestion, the bell and plan-ahead all ask about the wrong
 * day then. Cheap: one read of the header, a write only when the zone is new or changed.
 */
export async function rememberTimeZone(req: NextRequest, userId: string, current: string | null): Promise<string | null> {
  const sent = req.headers.get(TIME_ZONE_HEADER)?.trim() ?? ""
  if (!sent || sent === current || sent.length > 64 || !isValidStepsTimeZone(sent)) return current
  await prisma.user.update({ where: { id: userId }, data: { timeZone: sent } })
  return sent
}
