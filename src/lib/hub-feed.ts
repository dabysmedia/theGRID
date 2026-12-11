/**
 * Hub feed scroll math.
 *
 * The hub overview is a vertical feed. Each section has a compact "collapsed"
 * block that is always visible and an optional detail block (charts) that
 * grows as the section scrolls up into view and folds away again once it has
 * been scrolled past.
 *
 * Two rules keep it calm under a finger:
 *
 * 1. Growing never pushes anything backwards. A section opens over a scroll
 *    distance longer than its detail is tall, so the content below it slows
 *    down while it grows but never reverses.
 * 2. Folding never pulls anything forwards. A section that has been scrolled
 *    past keeps its place in the page: as its detail shrinks, a "lead" spacer
 *    of the same size grows above its header. The header therefore stays put
 *    (pinned near the top of the screen) while the detail folds up under it,
 *    and everything below keeps moving exactly 1:1 with the scroll. The spacer
 *    itself is always above the top of the viewport, so it is never seen.
 *    (In the page the browser does this part natively: the section keeps its
 *    full height and its header and detail are a sticky block inside it, so
 *    `lead` is never written as a size. See `feedStickTops` and HubFeed.tsx.)
 *
 * How open a section is depends only on where its own slot sits in the
 * viewport, and a slot's position depends only on the sections above it. That
 * makes the whole layout a plain function of the scroll position: no timers,
 * no "which one is focused" state, and nothing that can feed back on itself
 * and jitter. Scrolling up replays the exact same frames in reverse.
 */

export interface FeedSectionMetrics {
  /** Height of the always-visible block, px. */
  collapsed: number
  /** Natural height of the detail block when fully open, px (0 = no detail). */
  detail: number
}

export interface FeedSectionLayout {
  /** Open fraction of the detail, 0 collapsed … 1 fully open. */
  open: number
  /** Spacer above the section's header, px. Grows as a passed section folds. */
  lead: number
}

/** How far below the screen a section's bottom edge still is when it finishes growing, px. */
export const FEED_GROW_CLEARANCE = 24

/** Where a folding section's header rests, px below the top of the viewport. */
export const FEED_PIN_TOP = 20

function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

/**
 * The positions of a section's slot (its top edge, px below the top of the
 * scroll viewport) where it opens and folds.
 *
 * `rest` is where the slot sits before any scrolling. A section never folds
 * above that line, so one that starts at the very top of the feed is fully
 * open at rest instead of already half put away.
 */
export function feedSectionRange(metrics: FeedSectionMetrics, viewport: number, rest = Infinity) {
  const { collapsed, detail } = metrics
  const expanded = collapsed + detail
  // Fully open just before its bottom edge comes on screen (a section taller
  // than the screen: once its top is nearly at the top). Growing changes the
  // layout below, and on a phone script runs a little behind the scroll, so
  // all of that is kept off screen: the next section only shows once this one
  // has stopped growing.
  const full = Math.max(viewport - expanded + FEED_GROW_CLEARANCE, 8)
  // Opening distance. Longer than 1.5x the detail height so the content below
  // never moves backwards while this section grows (smoothstep peaks at 1.5).
  const openDistance = Math.max(viewport * 0.3, detail * 1.6)
  // Starts folding once its header reaches the top of the screen, or, for a
  // section taller than that leaves room for, once its bottom edge has come up
  // off the bottom of the screen (so all of it has been on screen first). The
  // taller the section, the sooner after that it starts: a long one (the food
  // timeline, cardio) then folds while most of it is still in view, the way a
  // short chart does, instead of scrolling out and folding where nobody sees.
  const tallness = Math.min(1, Math.max(0, (expanded - viewport * 0.6) / (viewport * 0.6)))
  const foldLine = viewport * (0.55 + 0.3 * tallness)
  const closeStart = Math.min(FEED_PIN_TOP, foldLine - expanded, rest)
  // Folds 1px per px scrolled: that is what holds the header still.
  return { enter: full + openDistance, full, closeStart, closed: closeStart - detail }
}

/** How much of each lower card shows above the one stacked on it, px. */
export const FEED_FAN_PEEK = 38

/** How far a lower card's trimmed bottom edge sits above the top card's, px. */
export const FEED_FAN_TUCK = 14

/**
 * A column of cards that closes like a fanned deck.
 *
 * As a section folds, its detail is cut off from below at 1px per px. Cards
 * that simply sat there would be sliced through one after another. Instead
 * they slide up over each other until only a title strip of each still shows
 * above the next (`peek`), and they do it exactly as fast as the closing edge
 * rises, so the bottom card rides that edge and nothing is cut while the deck
 * is still forming.
 *
 * The last card ends up on top. A card under it that is taller would stick
 * out below, so it is trimmed from the bottom (`trims`) until its edge is
 * tucked behind the top card: the finished deck is exactly as tall as the top
 * card plus one peek per card beneath it.
 *
 * `blocks` are the cards' resting positions (same origin for all), `detail`
 * the full height of the section's detail. Returns how far each card travels
 * to its stacked place, how much of its bottom is trimmed there, and `rate`:
 * the stack progress is `clamp((1 - open) * rate, 0, 1)`, complete once the
 * detail has closed by exactly the height the stacking saves.
 */
export function feedFanStack(
  blocks: Array<{ top: number; height: number }>,
  detail: number,
  peek: number = FEED_FAN_PEEK,
): { shifts: number[]; trims: number[]; rate: number } {
  const still = { shifts: blocks.map(() => 0), trims: blocks.map(() => 0), rate: 0 }
  if (blocks.length < 2 || detail <= 0) return still
  const origin = blocks[0].top
  const last = blocks.length - 1
  const shifts = blocks.map((block, index) => Math.max(0, block.top - (origin + index * peek)))
  const spreadBottom = Math.max(...blocks.map((block) => block.top + block.height))
  const stackedBottom = blocks[last].top - shifts[last] + blocks[last].height
  const trims = blocks.map((block, index) =>
    index === last ? 0 : Math.max(0, block.top - shifts[index] + block.height - (stackedBottom - FEED_FAN_TUCK)),
  )
  const saved = spreadBottom - stackedBottom
  if (saved <= 0) return still
  return { shifts, trims, rate: detail / saved }
}

/** Layout of one section whose slot's top edge is `top` px below the top of the viewport. */
export function feedSectionLayout(
  top: number,
  metrics: FeedSectionMetrics,
  viewport: number,
  rest = Infinity,
): FeedSectionLayout {
  if (metrics.detail <= 0 || viewport <= 0) return { open: 0, lead: 0 }
  const { enter, full, closeStart, closed } = feedSectionRange(metrics, viewport, rest)
  if (top >= enter) return { open: 0, lead: 0 }
  if (top > full) return { open: smoothstep((enter - top) / (enter - full)), lead: 0 }
  if (top >= closeStart) return { open: 1, lead: 0 }
  if (top > closed) return { open: (top - closed) / metrics.detail, lead: closeStart - top }
  return { open: 0, lead: metrics.detail }
}

/** Open fraction only (see `feedSectionLayout`). */
export function feedOpenFraction(
  top: number,
  metrics: FeedSectionMetrics,
  viewport: number,
): number {
  return feedSectionLayout(top, metrics, viewport).open
}

/**
 * Layout for every section, top to bottom.
 * `start` is the first section's offset inside the scroll content.
 */
export function layoutFeed({
  scrollTop,
  start,
  gap,
  viewport,
  sections,
}: {
  scrollTop: number
  start: number
  gap: number
  viewport: number
  sections: FeedSectionMetrics[]
}): FeedSectionLayout[] {
  let top = start - scrollTop
  // Where each slot sits unscrolled with everything above it collapsed: the
  // highest it can be at rest.
  let rest = start
  return sections.map((metrics) => {
    const layout = feedSectionLayout(top, metrics, viewport, rest)
    top += layout.lead + metrics.collapsed + layout.open * metrics.detail + gap
    rest += metrics.collapsed + gap
    return layout
  })
}

/**
 * Where each section's header pins while the section folds: its slot's
 * `closeStart`, px below the top of the viewport (negative for a section too
 * tall to fold with its header on screen). null for a section with no detail.
 *
 * This is the `top` of the section's sticky block. The browser then does what
 * `feedSectionLayout` describes for a passed section (header held at this
 * line while the slot's bottom edge rises under it) without script.
 */
export function feedStickTops({
  start,
  gap,
  viewport,
  sections,
}: {
  start: number
  gap: number
  viewport: number
  sections: FeedSectionMetrics[]
}): Array<number | null> {
  let rest = start
  return sections.map((metrics) => {
    const pin = metrics.detail > 0 && viewport > 0 ? feedSectionRange(metrics, viewport, rest).closeStart : null
    rest += metrics.collapsed + gap
    return pin
  })
}

/** Height of the feed's sections for a layout. */
export function feedHeight(
  layout: FeedSectionLayout[],
  sections: FeedSectionMetrics[],
  gap: number,
): number {
  return (
    sections.reduce(
      (sum, metrics, index) =>
        sum + (layout[index]?.lead ?? 0) + metrics.collapsed + (layout[index]?.open ?? 0) * metrics.detail,
      0,
    ) +
    gap * Math.max(0, sections.length - 1)
  )
}

/**
 * How far the feed should scroll.
 *
 * Two things decide it. First, where the feed naturally ends: the one scroll
 * position where the content (as laid out at that position) is exactly one
 * viewport taller than the offset. Second, every section must be able to open
 * all the way before the scroll runs out, so the last chart is never left
 * half-grown at the bottom of the page.
 *
 * The scroller is given this much range up front (as a min-height), so the
 * range is already there before the sections that create it have opened.
 *
 * `tail` is whatever sits below the last section (padding).
 */
export function feedScrollEnd({
  start,
  gap,
  viewport,
  tail,
  sections,
}: {
  start: number
  gap: number
  viewport: number
  tail: number
  sections: FeedSectionMetrics[]
}): number {
  if (viewport <= 0 || sections.length === 0) return 0
  const layout = (scrollTop: number) => layoutFeed({ scrollTop, start, gap, viewport, sections })
  const overflow = (scrollTop: number) =>
    start + feedHeight(layout(scrollTop), sections, gap) + tail - viewport - scrollTop
  if (overflow(0) <= 0) return 0

  const limit =
    start +
    tail +
    sections.reduce((sum, metrics) => sum + metrics.collapsed + metrics.detail, 0) +
    gap * Math.max(0, sections.length - 1)
  /** Smallest scroll position where `reached` holds (it must stay true beyond it). */
  const firstWhere = (reached: (scrollTop: number) => boolean) => {
    let low = 0
    let high = limit
    for (let step = 0; step < 40; step += 1) {
      const middle = (low + high) / 2
      if (reached(middle)) high = middle
      else low = middle
    }
    return high
  }

  let end = firstWhere((scrollTop) => overflow(scrollTop) <= 0)
  sections.forEach((metrics, index) => {
    if (metrics.detail <= 0) return
    const { full } = feedSectionRange(metrics, viewport)
    const top = (scrollTop: number) => {
      const placed = layout(scrollTop)
      let edge = start - scrollTop
      for (let above = 0; above < index; above += 1) {
        edge +=
          placed[above].lead + sections[above].collapsed + placed[above].open * sections[above].detail + gap
      }
      return edge
    }
    if (top(0) <= full) return
    end = Math.max(end, firstWhere((scrollTop) => top(scrollTop) <= full))
  })
  return end
}
