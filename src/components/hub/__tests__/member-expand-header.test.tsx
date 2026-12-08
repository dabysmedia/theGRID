import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { MemberExpandHeader } from "@/components/hub/CommunityPanel"
import type { CommunityMember, CommunityMemberMonth } from "@/lib/community"
import { parseLocalDate } from "@/lib/utils"

const member: CommunityMember = {
  id: "member",
  name: "Riley",
  avatarColor: "#38bdf8",
  avatarUrl: null,
  previousWeights: [],
  wearable: null,
}

function monthData(): CommunityMemberMonth {
  return {
    month: "2026-12",
    member,
    viewerTimeZone: "America/New_York",
    days: {},
    grades: { "2026-12-01": "A", "2026-12-02": "S", "2026-12-03": "A" },
    summary: {
      gradedDays: 3,
      aDays: 2,
      sDays: 1,
      averagePoints: 3.3,
      counts: { S: 1, A: 2, B: 0, C: 0, F: 0 },
    },
    standing: {
      xpMonth: "2026-12",
      memberCount: 4,
      level: 7,
      // Distinctive ranks/XP so any leak into the header is easy to spot.
      month: { rank: 2, xp: 4321, grades: { gradedDays: 3, aDays: 2, sDays: 1, averagePoints: 3.3 } },
      allTime: { rank: 3, xp: 98765, grades: { gradedDays: 40, aDays: 20, sDays: 5, averagePoints: 2.9 } },
    },
    plans: {},
    prs: [],
  }
}

function render(data: CommunityMemberMonth | null, error: string | null = null) {
  return renderToStaticMarkup(
    <MemberExpandHeader
      member={member}
      data={data}
      error={error}
      first={parseLocalDate("2026-12-01")}
      origin={null}
      motionKey="member:0"
      onClose={() => {}}
      onRetry={() => {}}
    />,
  )
}

describe("MemberExpandHeader", () => {
  it("headlines the month's average day grade and S/A/B/C/F counts", () => {
    const html = render(monthData())
    expect(html).toContain("December avg day grade")
    expect(html).toContain("A · 3.3")
    expect(html).toContain("3 graded days")
    expect(html).toContain('aria-label="Grades in December 2026"')
    for (const title of ["1 S day", "2 A days", "0 B days", "0 C days", "0 F days"]) {
      expect(html).toContain(`title="${title} this month"`)
    }
  })

  it("does not headline a leaderboard rank or XP", () => {
    const html = render(monthData())
    // Visible text only (attributes such as the avatar's #38bdf8 colour are not a rank).
    const text = html.replace(/<[^>]*>/g, " ")
    expect(text).not.toMatch(/#\d/)
    expect(text).not.toMatch(/\bof 4\b/)
    expect(text).not.toMatch(/4,?321|98,?765/)
    expect(text).not.toMatch(/\bXP\b/)
    expect(html).not.toContain("Leaderboard standing")
  })

  it("keeps the level line and shows loading or error states before the month arrives", () => {
    expect(render(monthData())).toContain("Level 7 · read-only month")
    expect(render(null)).toContain("Loading month…")
    expect(render(null, "Could not load this member’s month.")).toContain('role="alert"')
  })
})
