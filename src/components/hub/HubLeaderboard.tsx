"use client"

import { useState, type CSSProperties } from "react"
import { format } from "date-fns"
import { Trophy } from "lucide-react"
import { UserProfileAvatar } from "@/components/ProfileSwitcher"
import { GradeLetterBadge } from "@/components/progress/DailyGradeBadge"
import { gradeFromPoints, type CommunityMember, type CommunityStandings } from "@/lib/community"
import type { DailyGrade } from "@/lib/grid-progress"
import { stepsDayKey } from "@/lib/steps-day"
import { cn, parseLocalDate } from "@/lib/utils"

type Range = "month" | "all"

/** Bar colour per average day grade. */
const GRADE_BAR: Record<DailyGrade, string> = {
  S: "#facc15",
  A: "#34d399",
  B: "#38bdf8",
  C: "#a78bfa",
  F: "#fb7185",
}

/** Medal colours for the top three. */
const MEDAL = ["#facc15", "#cbd5e1", "#d97706"] as const

/**
 * The crew leaderboard, inside the grade hero (its toggle is the hero's rank
 * chip). One row per member: rank (a medal for the top three), who, their XP
 * as a bar against the leader's, and their average day grade. This month or
 * all time; the row to chase is called out above.
 */
export function HubLeaderboard({
  standings,
  members,
  userId,
}: {
  standings: CommunityStandings
  members: CommunityMember[]
  userId: string
}) {
  const [range, setRange] = useState<Range>("month")
  const ranks = (range === "month" ? standings.monthRanks : standings.accountRanks) ?? {}
  const xp = (range === "month" ? standings.monthXp : standings.accountXp) ?? {}
  const ranked = [...members].sort((a, b) => (ranks[a.id] ?? Infinity) - (ranks[b.id] ?? Infinity))
  const leader = Math.max(1, ...ranked.map((member) => xp[member.id] ?? 0))
  const yourXp = xp[userId] ?? 0
  const chase = ranked.filter((member) => (xp[member.id] ?? 0) > yourXp).at(-1)
  const monthName = format(parseLocalDate((standings.xpMonth ?? stepsDayKey().slice(0, 7)) + "-01"), "MMMM")
  const averageOf = (id: string) =>
    range === "month"
      ? standings.monthGrades?.[id]?.averagePoints
      : standings.accountAverages?.[id]?.grades?.averagePoints

  return (
    <div className="mt-4 border-t border-white/[0.07] pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="type-hud-micro flex min-w-0 items-center gap-1.5">
          <Trophy className="size-3.5 shrink-0 text-amber-300/80" aria-hidden />
          <span className="truncate">Leaderboard</span>
        </p>
        <div role="group" aria-label="Leaderboard range" className="flex shrink-0 rounded-full border border-white/10 bg-black/20 p-0.5">
          {(
            [
              ["month", monthName],
              ["all", "All time"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={range === value}
              onClick={() => setRange(value)}
              className={cn(
                "min-h-7 rounded-full px-2.5 text-[11px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white/60",
                range === value ? "bg-white/[0.1] text-foreground" : "text-muted-foreground hover:text-foreground/80",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {chase && (
        <p className="mt-2 text-[12px] text-muted-foreground">
          <span className="font-semibold tabular-nums text-amber-200">
            {((xp[chase.id] ?? 0) - yourXp + 1).toLocaleString()} XP
          </span>{" "}
          to pass {chase.name}
        </p>
      )}

      <ol key={range} className="mt-2.5 space-y-1" aria-label={range === "month" ? `${monthName} XP` : "All-time XP"}>
        {ranked.map((member, index) => {
          const rank = ranks[member.id]
          const value = xp[member.id] ?? 0
          const you = member.id === userId
          const average = averageOf(member.id)
          const grade = average != null ? gradeFromPoints(average) : null
          const medal = rank != null && rank <= 3 ? MEDAL[rank - 1] : null
          return (
            <li
              key={member.id}
              className={cn(
                "flex items-center gap-2.5 rounded-xl px-2 py-1.5",
                you && "bg-white/[0.045] ring-1 ring-inset ring-teal-300/25",
              )}
            >
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums",
                  !medal && "text-muted-foreground",
                )}
                style={
                  medal
                    ? {
                        color: "#0b0f14",
                        background: `radial-gradient(circle at 35% 30%, white, ${medal} 55%)`,
                        boxShadow: `0 0 10px color-mix(in srgb, ${medal} 45%, transparent)`,
                      }
                    : undefined
                }
                aria-label={rank != null ? `Rank ${rank}` : "Unranked"}
              >
                {rank ?? "–"}
              </span>
              <UserProfileAvatar user={member} size="sm" noPhotoStyle="color" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate text-[13px] font-semibold">
                    {member.name}
                    {you && <span className="ml-1.5 text-[10px] font-medium text-teal-200">You</span>}
                  </span>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                    <span className="font-semibold text-foreground">{value.toLocaleString()}</span> XP
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="hub-leaderboard-bar h-full rounded-full"
                      style={
                        {
                          width: `${Math.max(value > 0 ? 3 : 0, (value / leader) * 100)}%`,
                          background: `linear-gradient(90deg, color-mix(in srgb, ${grade ? GRADE_BAR[grade] : "#94a3b8"} 45%, transparent), ${grade ? GRADE_BAR[grade] : "#94a3b8"})`,
                          "--i": index,
                        } as CSSProperties
                      }
                    />
                  </div>
                  {grade && (
                    <GradeLetterBadge
                      grade={grade}
                      label={`${member.name}: average day grade ${grade}`}
                      className="size-[18px] rounded-[5px]"
                      letterClassName="text-[10px]"
                    />
                  )}
                </div>
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
