import { describe, expect, it } from "vitest"
import {
  FEED_FAN_PEEK,
  FEED_FAN_TUCK,
  FEED_GROW_CLEARANCE,
  FEED_PIN_TOP,
  feedFanStack,
  feedHeight,
  feedOpenFraction,
  feedScrollEnd,
  feedSectionLayout,
  feedSectionRange,
  feedStickTops,
  layoutFeed,
  type FeedSectionMetrics,
} from "@/lib/hub-feed"

const VIEWPORT = 680
const section: FeedSectionMetrics = { collapsed: 120, detail: 220 }

describe("one section", () => {
  it("is closed below the fold, open in the middle, closed again once passed", () => {
    const { enter, full, closeStart, closed } = feedSectionRange(section, VIEWPORT)
    expect(feedOpenFraction(enter + 50, section, VIEWPORT)).toBe(0)
    expect(feedOpenFraction((full + closeStart) / 2, section, VIEWPORT)).toBe(1)
    expect(feedOpenFraction(closed - 50, section, VIEWPORT)).toBe(0)
  })

  it("always leaves a stretch where the section just sits fully open", () => {
    for (const detail of [80, 220, 400, 700, 1200]) {
      const { full, closeStart } = feedSectionRange({ collapsed: 120, detail }, VIEWPORT)
      expect(full - closeStart).toBeGreaterThanOrEqual(100)
    }
  })

  it("shows a tall section's bottom edge before it starts to fold", () => {
    for (const tall of [
      { collapsed: 150, detail: 620 },
      { collapsed: 180, detail: 713 },
      { collapsed: 110, detail: 1400 },
    ] satisfies FeedSectionMetrics[]) {
      const { full, closeStart } = feedSectionRange(tall, VIEWPORT)
      // Bottom edge of the open section at the moment folding starts: on screen,
      // clear of the bottom edge, and only after a stretch of being fully open.
      expect(closeStart + tall.collapsed + tall.detail).toBeLessThanOrEqual(VIEWPORT * 0.86)
      expect(full - closeStart).toBeGreaterThanOrEqual(100)
    }
  })

  it("starts folding a long section while more of it is still in view", () => {
    const bottomAtFold = (metrics: FeedSectionMetrics) =>
      feedSectionRange(metrics, VIEWPORT).closeStart + metrics.collapsed + metrics.detail
    const short = bottomAtFold({ collapsed: 80, detail: 360 })
    const long = bottomAtFold({ collapsed: 180, detail: 713 })
    expect(long).toBeGreaterThan(short)
    // The share of the long section's detail that folds while still on screen.
    expect(long / 713).toBeGreaterThan(0.7)
  })

  it("never opens a section that has no detail", () => {
    for (let top = -400; top < 900; top += 40) {
      expect(feedSectionLayout(top, { collapsed: 120, detail: 0 }, VIEWPORT)).toEqual({ open: 0, lead: 0 })
    }
  })

  it("moves smoothly: a 1px scroll never changes the open fraction by much", () => {
    let previous = feedOpenFraction(900, section, VIEWPORT)
    for (let top = 899; top > -600; top -= 1) {
      const next = feedOpenFraction(top, section, VIEWPORT)
      expect(Math.abs(next - previous)).toBeLessThan(0.012)
      previous = next
    }
  })

  it("holds its header still while it folds", () => {
    const { closeStart, closed } = feedSectionRange(section, VIEWPORT)
    for (let top = closeStart; top >= closed - 30; top -= 7) {
      const { open, lead } = feedSectionLayout(top, section, VIEWPORT)
      // The slot keeps its full size: what the detail gives up, the lead takes.
      expect(lead + open * section.detail).toBeCloseTo(section.detail, 6)
      if (top > closed) expect(top + lead).toBeCloseTo(closeStart, 6)
    }
    expect(closeStart).toBeLessThanOrEqual(FEED_PIN_TOP)
  })
})

describe("layoutFeed", () => {
  const sections: FeedSectionMetrics[] = [
    { collapsed: 150, detail: 180 },
    { collapsed: 110, detail: 0 },
    { collapsed: 130, detail: 640 },
    { collapsed: 90, detail: 200 },
    { collapsed: 160, detail: 260 },
    { collapsed: 100, detail: 420 },
  ]
  const GAP = 36
  /** Top edge of each section's header (below its lead spacer). */
  const headers = (scrollTop: number) => {
    const layout = layoutFeed({ scrollTop, start: 0, gap: GAP, viewport: VIEWPORT, sections })
    let top = -scrollTop
    return sections.map((metrics, index) => {
      const here = top + layout[index].lead
      top += layout[index].lead + metrics.collapsed + layout[index].open * metrics.detail + GAP
      return here
    })
  }

  it("content only ever moves up as you scroll down (nothing jumps backwards)", () => {
    let previous = headers(0)
    for (let scrollTop = 2; scrollTop <= 4000; scrollTop += 2) {
      const next = headers(scrollTop)
      next.forEach((top, index) => expect(top).toBeLessThanOrEqual(previous[index] + 1e-6))
      previous = next
    }
  })

  it("nothing ever moves faster than the scroll (folding sections do not yank the page)", () => {
    let previous = headers(0)
    for (let scrollTop = 2; scrollTop <= 4000; scrollTop += 2) {
      const next = headers(scrollTop)
      next.forEach((top, index) => expect(previous[index] - top).toBeLessThanOrEqual(2 + 1e-6))
      previous = next
    }
  })

  it("never shows a lead spacer: it only exists above the top of the screen", () => {
    for (let scrollTop = 0; scrollTop <= 4000; scrollTop += 3) {
      const layout = layoutFeed({ scrollTop, start: 0, gap: GAP, viewport: VIEWPORT, sections })
      const tops = headers(scrollTop)
      layout.forEach(({ lead }, index) => {
        if (lead > 0) expect(tops[index]).toBeLessThanOrEqual(FEED_PIN_TOP + 1e-6)
      })
    }
  })

  it("starts with a top-of-feed section open, not already folding", () => {
    const [first] = layoutFeed({ scrollTop: 0, start: 0, gap: GAP, viewport: VIEWPORT, sections })
    expect(first).toEqual({ open: 1, lead: 0 })
  })

  it("is a pure function of scroll position", () => {
    const args = { start: 0, gap: GAP, viewport: VIEWPORT, sections }
    expect(layoutFeed({ scrollTop: 700, ...args })).toEqual(layoutFeed({ scrollTop: 700, ...args }))
  })

  it("opens each detail section fully at some point on the way down", () => {
    const best = sections.map(() => 0)
    for (let scrollTop = 0; scrollTop <= 5000; scrollTop += 4) {
      layoutFeed({ scrollTop, start: 0, gap: GAP, viewport: VIEWPORT, sections }).forEach(
        ({ open }, index) => (best[index] = Math.max(best[index], open)),
      )
    }
    sections.forEach((metrics, index) => expect(best[index]).toBe(metrics.detail > 0 ? 1 : 0))
  })
})

describe("feedScrollEnd", () => {
  const sections: FeedSectionMetrics[] = [
    { collapsed: 320, detail: 0 },
    { collapsed: 190, detail: 120 },
    { collapsed: 150, detail: 600 },
    { collapsed: 110, detail: 0 },
    { collapsed: 130, detail: 240 },
    { collapsed: 90, detail: 200 },
  ]
  const args = { start: 96, gap: 36, viewport: VIEWPORT, tail: 12, sections }

  it("needs no scrolling when everything fits", () => {
    expect(
      feedScrollEnd({ ...args, sections: [{ collapsed: 200, detail: 0 }, { collapsed: 100, detail: 0 }] }),
    ).toBe(0)
  })

  it("lets every section open fully before the scroll runs out", () => {
    const end = feedScrollEnd(args)
    const best = sections.map(() => 0)
    for (let scrollTop = 0; scrollTop <= end + 0.5; scrollTop += 1) {
      layoutFeed({ scrollTop, ...args }).forEach(({ open }, index) => (best[index] = Math.max(best[index], open)))
    }
    sections.forEach((metrics, index) => expect(best[index]).toBeCloseTo(metrics.detail > 0 ? 1 : 0, 3))
  })

  it("ends with the last section's chart still open, not scrolled away", () => {
    const end = feedScrollEnd(args)
    const layout = layoutFeed({ scrollTop: end, ...args })
    expect(layout[layout.length - 1].open).toBeCloseTo(1, 3)
  })

  it("never ends before the content does", () => {
    const end = feedScrollEnd(args)
    const height = feedHeight(layoutFeed({ scrollTop: end, ...args }), sections, args.gap)
    expect(args.start + height + args.tail - VIEWPORT - end).toBeLessThanOrEqual(0.01)
  })

  it("never has the page shrink as you scroll down (the scroll range cannot collapse under a finger)", () => {
    let previous = feedHeight(layoutFeed({ scrollTop: 0, ...args }), sections, args.gap)
    for (let scrollTop = 2; scrollTop <= 4000; scrollTop += 2) {
      const next = feedHeight(layoutFeed({ scrollTop, ...args }), sections, args.gap)
      expect(next).toBeGreaterThanOrEqual(previous - 1e-6)
      previous = next
    }
  })
})

describe("feedFanStack", () => {
  // Three time blocks, 8px apart, inside a 700px detail. The middle one is the tallest.
  const blocks = [
    { top: 50, height: 200 },
    { top: 258, height: 250 },
    { top: 516, height: 150 },
  ]
  /** Where the top (last) card's bottom edge ends up. */
  const deckBottom = 50 + 2 * FEED_FAN_PEEK + 150

  it("stacks each card one peek below the last", () => {
    const { shifts } = feedFanStack(blocks, 700)
    expect(shifts).toEqual([0, 258 - (50 + FEED_FAN_PEEK), 516 - (50 + 2 * FEED_FAN_PEEK)])
  })

  it("trims a taller card so it tucks behind the top one", () => {
    const { shifts, trims } = feedFanStack(blocks, 700)
    expect(trims[2]).toBe(0)
    blocks.forEach((block, index) => {
      const bottom = block.top - shifts[index] + block.height - trims[index]
      expect(bottom).toBeLessThanOrEqual(deckBottom)
      // Only the cards that would have stuck out are touched.
      if (block.top - shifts[index] + block.height <= deckBottom - FEED_FAN_TUCK) expect(trims[index]).toBe(0)
    })
    expect(trims[1]).toBe(50 + FEED_FAN_PEEK + 250 - (deckBottom - FEED_FAN_TUCK))
  })

  it("finishes stacking exactly when the detail has closed by the height saved", () => {
    const { rate } = feedFanStack(blocks, 700)
    const saved = 516 + 150 - deckBottom
    expect(rate).toBeCloseTo(700 / saved)
    // Stack progress is (1 - open) * rate: 1 once (1 - open) * detail === saved.
    expect((saved / 700) * rate).toBeCloseTo(1)
  })

  it("never lets a card drop below the closing edge while the deck forms", () => {
    const detail = 700
    const { shifts, trims, rate } = feedFanStack(blocks, detail)
    const restBottom = Math.max(...blocks.map((block) => block.top + block.height))
    for (let open = 1; open >= 0; open -= 0.02) {
      const progress = Math.min(1, Math.max(0, (1 - open) * rate))
      // The detail's bottom edge has risen by (1 - open) * detail.
      const edge = restBottom - (1 - open) * detail
      blocks.forEach((block, index) => {
        const bottom = block.top + block.height - progress * (shifts[index] + trims[index])
        if (progress < 1) expect(bottom).toBeLessThanOrEqual(edge + 1e-6)
      })
      if (progress >= 1) break
    }
  })

  it("leaves a single card, or cards that would not get any shorter, alone", () => {
    expect(feedFanStack([{ top: 0, height: 120 }], 300)).toEqual({ shifts: [0], trims: [0], rate: 0 })
    expect(feedFanStack(blocks, 0)).toEqual({ shifts: [0, 0, 0], trims: [0, 0, 0], rate: 0 })
    // Already overlapping tighter than a peek: nothing to gain.
    expect(
      feedFanStack(
        [
          { top: 0, height: 100 },
          { top: 10, height: 90 },
        ],
        300,
      ).rate,
    ).toBe(0)
  })
})

describe("feedStickTops", () => {
  const geometry = { start: 12, gap: 36, viewport: VIEWPORT }
  const sections: FeedSectionMetrics[] = [
    { collapsed: 180, detail: 0 },
    { collapsed: 120, detail: 220 },
    { collapsed: 90, detail: 900 },
    { collapsed: 110, detail: 300 },
  ]

  it("has no pin line for a section without a detail", () => {
    expect(feedStickTops({ ...geometry, sections })[0]).toBeNull()
  })

  it("pins a short section's header just under the top, a tall one above it", () => {
    const tops = feedStickTops({ ...geometry, sections })
    expect(tops[1]).toBe(FEED_PIN_TOP)
    expect(tops[2]).toBeLessThan(0)
  })

  it("never pins a section above where it rests unscrolled", () => {
    const tops = feedStickTops({ start: 4, gap: 36, viewport: VIEWPORT, sections: [{ collapsed: 120, detail: 220 }] })
    expect(tops[0]).toBe(4)
  })

  it("is the line the scripted layout holds a folding header at", () => {
    const tops = feedStickTops({ ...geometry, sections })
    for (let scrollTop = 0; scrollTop <= 4000; scrollTop += 7) {
      const layout = layoutFeed({ scrollTop, ...geometry, sections })
      let top = geometry.start - scrollTop
      sections.forEach((metrics, index) => {
        const { open, lead } = layout[index]
        // Mid-fold: the header (below the lead) sits on the pin line.
        if (lead > 0 && lead < metrics.detail) expect(top + lead).toBeCloseTo(tops[index] as number, 6)
        // Whatever the fold has taken, the slot keeps its size: nothing moves below it.
        if (lead > 0) expect(lead + open * metrics.detail).toBeCloseTo(metrics.detail, 6)
        top += lead + metrics.collapsed + open * metrics.detail + geometry.gap
      })
    }
  })
})

describe("growing stays off screen", () => {
  it("keeps a growing section's bottom edge below the viewport until it has finished", () => {
    for (const viewport of [480, 680, 900]) {
      for (const metrics of [
        { collapsed: 70, detail: 90 },
        { collapsed: 120, detail: 220 },
        { collapsed: 117, detail: 405 },
        { collapsed: 90, detail: 900 },
      ]) {
        const { enter, full } = feedSectionRange(metrics, viewport)
        for (let top = enter; top >= full; top -= 3) {
          const { open } = feedSectionLayout(top, metrics, viewport)
          // Whatever sits under this section is still below the screen while it changes size.
          expect(top + metrics.collapsed + open * metrics.detail).toBeGreaterThanOrEqual(viewport + FEED_GROW_CLEARANCE - 1e-6)
        }
      }
    }
  })
})
