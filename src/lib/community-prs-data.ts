import "server-only"

import { prisma } from "@/lib/prisma"
import { communityRecords } from "@/lib/community"
import { rankPrLifts, type PrLiftBoard } from "@/lib/community-prs"

/**
 * All-time group PR podiums from the given members' completed sessions (one community). Shared by the PR board
 * (`/api/community/prs`) and the member month's PR placements, so both rank identically.
 */
export async function loadPrLiftBoards(memberIds: readonly string[]): Promise<PrLiftBoard[]> {
  const sessions = await prisma.workoutSession.findMany({
    where: { userId: { in: [...memberIds] }, status: "completed" },
    orderBy: [{ date: "asc" }, { startedAt: "asc" }, { id: "asc" }],
    select: { userId: true, date: true, exercises: true },
  })
  // Every member's per-exercise record marks; an empty first day keeps every mark (all-time).
  return rankPrLifts(communityRecords(sessions, ""))
}
