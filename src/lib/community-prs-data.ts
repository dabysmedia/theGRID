import "server-only"

import { prisma } from "@/lib/prisma"
import { communityRecords } from "@/lib/community"
import { rankPrLifts, type PrLiftBoard } from "@/lib/community-prs"

/**
 * All-time group PR podiums from every member's completed sessions. Shared by the PR board
 * (`/api/community/prs`) and the member month's PR placements, so both rank identically.
 */
export async function loadPrLiftBoards(): Promise<PrLiftBoard[]> {
  const sessions = await prisma.workoutSession.findMany({
    where: { userId: { not: null }, status: "completed" },
    orderBy: [{ date: "asc" }, { startedAt: "asc" }, { id: "asc" }],
    select: { userId: true, date: true, exercises: true },
  })
  // Every member's per-exercise record marks; an empty first day keeps every mark (all-time).
  return rankPrLifts(communityRecords(sessions, ""))
}
