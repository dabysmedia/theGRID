import "server-only"

import { UserError } from "@/lib/current-user"
import { prisma } from "@/lib/prisma"
import { stepsDayKey } from "@/lib/steps-day"
import { planVacationChange, vacationSpanOn, type VacationSpan } from "@/lib/vacation-mode"

/**
 * Every profile's vacation stretches, oldest first (planned ones included).
 *
 * Also keeps `User.vacationResumeDate` in step: it is set (to the first day back) only while
 * a trip is under way, since older code reads it as "on vacation now". A planned trip flips
 * it on the day it starts, the first time anything loads this profile's vacations (the
 * session, the hub's grades or the crew). A profile switched on before stretches were stored
 * (that date set, no matching stretch) gets one from its today, written once.
 */
export async function loadVacations(
  profiles: readonly { id: string; timeZone?: string | null }[],
): Promise<Map<string, VacationSpan[]>> {
  const byUser = new Map<string, VacationSpan[]>(profiles.map((p) => [p.id, []]))
  if (!profiles.length) return byUser
  const ids = profiles.map((p) => p.id)
  const [rows, users] = await Promise.all([
    prisma.vacationPeriod.findMany({
      where: { userId: { in: ids } },
      orderBy: [{ startDate: "asc" }, { id: "asc" }],
      select: { userId: true, startDate: true, resumeDate: true },
    }),
    prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, timeZone: true, vacationResumeDate: true },
    }),
  ])
  for (const row of rows) {
    if (row.resumeDate > row.startDate) byUser.get(row.userId)?.push({ from: row.startDate, until: row.resumeDate })
  }
  for (const user of users) {
    const spans = byUser.get(user.id)
    if (!spans) continue
    const today = stepsDayKey(new Date(), user.timeZone)
    const saved = user.vacationResumeDate ?? null
    if (saved && saved > today && !spans.some((span) => span.until > today)) {
      await prisma.vacationPeriod.create({ data: { userId: user.id, startDate: today, resumeDate: saved } })
      spans.push({ from: today, until: saved })
      continue
    }
    const running = vacationSpanOn(spans, today)?.until ?? null
    if (running !== saved) {
      await prisma.user.update({ where: { id: user.id }, data: { vacationResumeDate: running } })
    }
  }
  return byUser
}

/** One profile's stretches. */
export async function loadUserVacations(userId: string): Promise<VacationSpan[]> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timeZone: true } })
  return (await loadVacations([{ id: userId, timeZone: user?.timeZone }])).get(userId) ?? []
}

/**
 * Sets the profile's vacation to `window` (`from` = first day away, `until` = first day
 * back), changes the one already planned or under way, or turns it off (`window` null).
 * Throws a 400 `UserError` for a window that can't be (see `planVacationChange`).
 * Returns the profile's stretches afterwards.
 */
export async function setVacation(userId: string, window: VacationSpan | null): Promise<VacationSpan[]> {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { timeZone: true } })
  const today = stepsDayKey(new Date(), user.timeZone)
  // Picks up a legacy vacation as a stretch first, so changing it changes that stretch.
  await loadVacations([{ id: userId, timeZone: user.timeZone }])
  const open = await prisma.vacationPeriod.findFirst({
    where: { userId, resumeDate: { gt: today } },
    orderBy: [{ startDate: "desc" }, { id: "desc" }],
    select: { id: true, startDate: true, resumeDate: true },
  })
  const change = planVacationChange(
    open ? { id: open.id, from: open.startDate, until: open.resumeDate } : null,
    today,
    window,
  )
  if (change.kind === "invalid") throw new UserError(change.error, 400)
  if (change.kind === "create") {
    await prisma.vacationPeriod.create({
      data: { userId, startDate: change.span.from, resumeDate: change.span.until },
    })
  } else if (change.kind === "update") {
    await prisma.vacationPeriod.update({
      where: { id: change.id },
      data: { startDate: change.span.from, resumeDate: change.span.until },
    })
  } else if (change.kind === "delete") {
    await prisma.vacationPeriod.delete({ where: { id: change.id } })
  }
  // `vacationResumeDate` follows what is under way today (cleared first, so a trip just
  // cancelled is never read back as a legacy one).
  const running =
    change.kind === "create" || change.kind === "update"
      ? vacationSpanOn([change.span], today)?.until ?? null
      : null
  await prisma.user.update({ where: { id: userId }, data: { vacationResumeDate: running } })
  return loadUserVacations(userId)
}
