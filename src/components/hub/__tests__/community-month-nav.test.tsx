import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { CommunityMonthNav } from "@/components/hub/CommunityPanel"
import { parseLocalDate } from "@/lib/utils"

function render(canGoNext: boolean) {
  return renderToStaticMarkup(
    <CommunityMonthNav
      eyebrow="Activity calendar"
      first={parseLocalDate("2026-12-01")}
      onChangeMonth={() => {}}
      canGoNext={canGoNext}
    />,
  )
}

describe("CommunityMonthNav", () => {
  it("is a month selector: previous month, the month label, next month", () => {
    const html = render(true)
    const prev = html.indexOf('aria-label="Previous month"')
    const label = html.indexOf('<time dateTime="2026-12">December 2026</time>')
    const next = html.indexOf('aria-label="Next month"')
    expect(prev).toBeGreaterThan(-1)
    expect(label).toBeGreaterThan(prev)
    expect(next).toBeGreaterThan(label)
    expect(html).toContain("Activity calendar")
  })

  it("shows the month name once and no day stepper or Today button", () => {
    const html = render(true)
    expect(html.split("December").length - 1).toBe(1)
    expect(html).not.toContain(">Today<")
    expect(html).not.toContain("Previous day")
    expect(html).not.toContain("Next day")
  })

  it("disables the next arrow on the current month", () => {
    const next = (html: string) => html.match(/<button[^>]*aria-label="Next month"[^>]*>/)?.[0] ?? ""
    expect(next(render(false))).toContain('disabled=""')
    expect(next(render(true))).not.toContain('disabled=""')
  })
})
