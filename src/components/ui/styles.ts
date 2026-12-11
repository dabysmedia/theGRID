/**
 * GRID UI kit — shared class recipes.
 *
 * The Community tab is the visual reference for the whole app: quiet glass
 * surfaces with thin white hairline borders, generous radii, and controls that
 * read as soft tinted pills rather than outlined chrome. Anything that is not
 * already a component (`Button`, `Input`, `Segmented`, `Switch`, `Disclosure`,
 * `NativeSelect`, `IconChip`, `StatTile`) should build from these constants
 * instead of re-typing the recipe, so screens cannot drift apart again.
 */

/** Tints a control can take. `primary` is the ladder yellow-green accent. */
export type UiTone = "primary" | "teal" | "amber" | "violet" | "neutral"

/** Inset card inside a section — Community member cards, PR board, plans. */
export const surfaceCardClass = "rounded-xl border border-white/10 bg-white/[0.025]"

/** Same card when the whole surface is tappable. Pair with a <button>/<a>. */
export const surfaceCardInteractiveClass =
  "ui-press rounded-xl border border-white/10 bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.045] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"

/** Selected state for a tappable card (radio cards, chosen options). */
export const surfaceCardSelectedClass = "border-primary/35 bg-primary/[0.07] hover:border-primary/45 hover:bg-primary/[0.09]"

/** Small read-only stat tile (label over value). */
export const statTileClass = "min-w-0 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5"

/** Padding rhythm of a full-width section card (`glass-panel`). */
export const sectionPadClass = "p-4 sm:p-5 lg:p-6"

/**
 * Text inputs, textareas and selects. 16px text below `md` keeps iOS from
 * zooming the page when a field takes focus.
 */
export const fieldClass =
  "min-h-10 w-full min-w-0 rounded-lg border border-white/15 bg-white/[0.03] px-3 text-base text-foreground outline-none transition-[border-color,background-color,box-shadow] duration-200 placeholder:text-muted-foreground/60 hover:border-white/25 focus-visible:border-primary/50 focus-visible:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 md:text-sm"

/** Quiet text-and-icon pill (header links, "Edit", "Back to …"). */
export const pillLinkClass =
  "inline-flex min-h-8 items-center gap-1 rounded-lg px-1.5 text-[11px] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"

/** Section title inside a card — sentence case, the way Community sets them. */
export const sectionTitleClass = "text-base font-semibold leading-snug text-foreground"

/** Supporting line under a section title. */
export const sectionDescriptionClass = "text-xs leading-relaxed text-muted-foreground"

/** Tinted fill + text for the active/selected state of a pill-like control. */
export const toneActiveClass: Record<UiTone, string> = {
  primary: "bg-primary/10 text-primary",
  teal: "bg-teal-300/10 text-teal-200",
  amber: "bg-amber-300/10 text-amber-200",
  violet: "bg-violet-300/10 text-violet-200",
  neutral: "bg-white/[0.08] text-foreground",
}

/** Text colour only (used when a sliding thumb paints the fill). */
export const toneTextClass: Record<UiTone, string> = {
  primary: "text-primary",
  teal: "text-teal-200",
  amber: "text-amber-200",
  violet: "text-violet-200",
  neutral: "text-foreground",
}

/** Fill of the sliding thumb / an icon chip. */
export const toneFillClass: Record<UiTone, string> = {
  primary: "bg-primary/10",
  teal: "bg-teal-300/10",
  amber: "bg-amber-300/10",
  violet: "bg-violet-300/10",
  neutral: "bg-white/[0.08]",
}

export const toneFocusClass: Record<UiTone, string> = {
  primary: "focus-visible:outline-primary",
  teal: "focus-visible:outline-teal-300",
  amber: "focus-visible:outline-amber-300",
  violet: "focus-visible:outline-violet-300",
  neutral: "focus-visible:outline-white/60",
}
