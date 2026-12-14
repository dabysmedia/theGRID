"use client"

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react"
import { Minus, Plus, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { STEP_AREA } from "@/components/onboarding/areas"
import { hapticSelect } from "@/components/onboarding/haptics"
import type { OnboardingPrefill } from "@/lib/onboarding/types"
import type { DerivedPlan, WizardDraft, WizardStep } from "@/lib/onboarding/wizard"
import type { WeekDayPlan } from "@/lib/onboarding/training"

/* ─── wizard context ─────────────────────────────────────── */

export type WizardMode = "first" | "returning" | "redo"

export type SaveState = "idle" | "saving" | "saved" | "error"

export type WizardContextValue = {
  draft: WizardDraft
  /** Merge answers into the draft. */
  update: (patch: Partial<WizardDraft>) => void
  prefill: OnboardingPrefill
  /** Re-reads synced data, after a health source is connected. */
  reloadPrefill: () => Promise<void>
  /** The plan the answers add up to; null until the inputs it needs exist. */
  plan: DerivedPlan | null
  mode: WizardMode
  next: () => void
  back: () => void
  goTo: (step: WizardStep) => void
  /** Persists the draft right now, before leaving the page for a provider sign-in. */
  persistNow: () => void
  saveState: SaveState
  saveError: string
  commit: () => void
  /** Result of a health-provider sign-in the page just came back from. */
  wearableNotice: { kind: "ok" | "err"; text: string } | null
}

const WizardContext = createContext<WizardContextValue | null>(null)

export const WizardProvider = WizardContext.Provider

export function useWizard(): WizardContextValue {
  const value = useContext(WizardContext)
  if (!value) throw new Error("useWizard must be used inside the setup wizard")
  return value
}

/** Stagger index for `.ob-rise` children. */
export function rise(index: number): CSSProperties {
  return { "--i": index } as CSSProperties
}

/* ─── step chrome ────────────────────────────────────────── */

/**
 * The head of a step, set like a hub section header: the area's icon tile, the
 * question in the area's colour, and a supporting line underneath.
 */
export function StepHeading({
  step,
  title,
  children,
}: {
  /** The step this heads; picks the icon. Passed in so a pane that is leaving keeps its own. */
  step: WizardStep
  title: ReactNode
  children?: ReactNode
}) {
  const Icon = STEP_AREA[step].icon
  return (
    <header className="mb-4">
      <div className="ob-rise flex items-center gap-3" style={rise(0)}>
        <span className="ob-tile size-11" aria-hidden>
          <Icon className="size-5" strokeWidth={1.75} />
        </span>
        <h2 tabIndex={-1} data-step-title className="ob-title min-w-0 flex-1 text-balance">
          {title}
        </h2>
      </div>
      {children ? (
        <p
          className="ob-rise mt-3 text-pretty text-[13px] leading-relaxed text-muted-foreground"
          style={rise(1)}
        >
          {children}
        </p>
      ) : null}
    </header>
  )
}

/** Small caps label over an instrument, with an optional reading on the right. */
export function CardHeading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <p className="type-hud-micro min-w-0 truncate">{title}</p>
      {children != null ? (
        <p className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{children}</p>
      ) : null}
    </div>
  )
}

export function Chip({
  children,
  tone = "area",
  dot = false,
  className,
}: {
  children: ReactNode
  tone?: "area" | "quiet" | "warn"
  /** A lit dot before the text, for a live state. */
  dot?: boolean
  className?: string
}) {
  return (
    <span className={cn("ob-chip", className)} data-tone={tone === "area" ? undefined : tone}>
      {dot ? <i aria-hidden /> : null}
      {children}
    </span>
  )
}

/* ─── choices ────────────────────────────────────────────── */

type ChoiceCardProps = {
  selected: boolean
  onSelect: () => void
  icon?: LucideIcon
  /** Drawn in place of the icon tile, e.g. a small level meter. */
  glyph?: ReactNode
  title: ReactNode
  description?: ReactNode
  /** Small chip at the end of the title row. */
  badge?: ReactNode
  /** Detail that opens when the card is selected. */
  detail?: ReactNode
  /** Always-visible content across the full width of the card, under everything else. */
  footer?: ReactNode
  index?: number
  disabled?: boolean
  className?: string
}

/** One option in a single-choice step. Wrap a set in `role="radiogroup"`. */
export function ChoiceCard({
  selected,
  onSelect,
  icon: Icon,
  glyph,
  title,
  description,
  badge,
  detail,
  footer,
  index = 0,
  disabled,
  className,
}: ChoiceCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={() => {
        if (!selected) hapticSelect()
        onSelect()
      }}
      className={cn("ob-choice ob-rise flex-wrap items-start gap-3 p-3.5", className)}
      style={rise(index)}
    >
      {glyph ? (
        <span aria-hidden className="grid size-10 shrink-0 place-items-center">
          {glyph}
        </span>
      ) : Icon ? (
        <span aria-hidden className="ob-tile size-10" data-quiet={selected ? undefined : ""}>
          <Icon className="size-[18px]" strokeWidth={1.75} />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-semibold leading-tight text-foreground">{title}</span>
          {badge}
        </span>
        {description ? (
          <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
            {description}
          </span>
        ) : null}
        {detail ? (
          <span className="ob-reveal" data-open={selected ? "" : undefined}>
            <span className="block">{detail}</span>
          </span>
        ) : null}
      </span>
      <span className="ob-radio mt-0.5" aria-hidden>
        <i />
      </span>
      {footer ? <span className="block w-full basis-full">{footer}</span> : null}
    </button>
  )
}

export type SegmentOption<T extends string | number> = {
  value: T
  label: ReactNode
  /** Second, smaller line. */
  sub?: ReactNode
  ariaLabel?: string
}

/**
 * A few options in one tray with a sliding thumb: the kit's segmented control,
 * with the thumb in the step's colour.
 */
export function AreaSegmented<T extends string | number>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T | null
  onChange: (value: T) => void
  options: readonly SegmentOption<T>[]
  /** Accessible name of the group. */
  label: string
  className?: string
}) {
  const at = options.findIndex((option) => option.value === value)
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("ob-seg", className)}
      style={
        {
          gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
          "--n": options.length,
          "--at": Math.max(at, 0),
        } as CSSProperties
      }
    >
      {at >= 0 ? <span className="ob-seg-thumb" aria-hidden /> : null}
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          aria-label={option.ariaLabel}
          onClick={() => {
            if (option.value !== value) hapticSelect()
            onChange(option.value)
          }}
        >
          <span className="block truncate text-[13px] font-semibold leading-tight">{option.label}</span>
          {option.sub != null ? (
            <span className="mt-0.5 block truncate text-[10px] tabular-nums text-muted-foreground">
              {option.sub}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  )
}

/* ─── numbers ────────────────────────────────────────────── */

/** Eases a displayed number toward `value` instead of jumping. */
export function useTween(value: number, options: { from?: number; ms?: number } = {}): number {
  const { from, ms = 700 } = options
  const [display, setDisplay] = useState(from ?? value)
  const shown = useRef(from ?? value)

  useEffect(() => {
    const start = shown.current
    if (start === value) return
    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.classList.contains("grid-reduce-motion")
    let frame = 0
    if (reduced) {
      frame = requestAnimationFrame(() => {
        shown.current = value
        setDisplay(value)
      })
      return () => cancelAnimationFrame(frame)
    }
    const startedAt = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - startedAt) / ms)
      const eased = 1 - Math.pow(1 - t, 4)
      const current = start + (value - start) * eased
      shown.current = current
      setDisplay(current)
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [ms, value])

  return display
}

/** Steps `value` onto the step grid, so 2,187 + 25 reads 2,200, not 2,212. */
export function stepOnGrid(value: number, step: number, direction: 1 | -1): number {
  return direction > 0
    ? Math.floor(value / step) * step + step
    : Math.ceil(value / step) * step - step
}

type NumberStepperProps = {
  value: number
  onChange: (value: number) => void
  step: number
  min: number
  max: number
  /** Accessible name of the quantity, e.g. "Protein". */
  label: string
  unit?: string
  className?: string
}

/**
 * A number with − / + either side. Tapping the number itself turns it into a
 * field, for anyone who would rather type the figure than step to it.
 */
export function NumberStepper({
  value,
  onChange,
  step,
  min,
  max,
  label,
  unit,
  className,
}: NumberStepperProps) {
  const [text, setText] = useState<string | null>(null)
  const clamp = (n: number) => Math.max(min, Math.min(max, n))
  const commit = () => {
    if (text == null) return
    const parsed = Number.parseFloat(text)
    if (Number.isFinite(parsed)) onChange(clamp(Math.round(parsed)))
    setText(null)
  }
  const bump = (direction: 1 | -1) => {
    hapticSelect()
    onChange(clamp(stepOnGrid(value, step, direction)))
  }

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => bump(-1)}
        className="ob-round size-8"
        data-quiet=""
      >
        <Minus className="size-3.5" />
      </button>
      {text == null ? (
        <button
          type="button"
          aria-label={`${label}: ${value.toLocaleString("en-US")}${unit ? ` ${unit}` : ""}. Tap to type a value.`}
          onClick={() => setText(String(value))}
          className="min-w-0 flex-1 rounded-lg text-center text-base font-semibold leading-8 tabular-nums tracking-tight text-foreground focus-visible:outline-2 focus-visible:outline-white/40"
        >
          <span key={value} className="ob-tick">
            {value.toLocaleString("en-US")}
          </span>
          {unit ? (
            <span className="ml-0.5 text-[11px] font-medium text-muted-foreground">{unit}</span>
          ) : null}
        </button>
      ) : (
        <input
          autoFocus
          inputMode="numeric"
          aria-label={label}
          value={text}
          onChange={(event) => setText(event.target.value.replace(/[^\d.]/g, ""))}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit()
            if (event.key === "Escape") setText(null)
          }}
          onFocus={(event) => event.currentTarget.select()}
          className="h-8 min-w-0 flex-1 rounded-lg border border-white/25 bg-white/[0.05] text-center text-base font-semibold tabular-nums tracking-tight text-foreground outline-none"
        />
      )}
      <button
        type="button"
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => bump(1)}
        className="ob-round size-8"
        data-quiet=""
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  )
}

/* ─── ring instrument ────────────────────────────────────── */

const RING_RADIUS = 34
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS

/**
 * One hub ring: steel bezel, tick marks, an arc in the area's colour, the icon
 * and reading in the middle, and its name underneath. Built to the same
 * measurements as the rings on the overview, so what the wizard shows is what
 * the hub will show.
 */
export function InstrumentRing({
  fraction,
  color,
  icon: Icon,
  value,
  label,
  caption,
  index = 0,
  size = "var(--hub-ring-size)",
}: {
  /** How much of the ring is lit, 0 to 1. */
  fraction: number
  color: string
  icon: LucideIcon
  /** Reading in the middle of the ring. */
  value: ReactNode
  label: string
  caption?: ReactNode
  /** Stagger position among sibling rings. */
  index?: number
  /** Any CSS length. */
  size?: string
}) {
  const gradientId = useId()
  const lit = Math.min(1, Math.max(0, fraction))
  return (
    <div className="flex min-w-0 flex-col items-center gap-1.5">
      <div
        className="ob-ring-pop relative"
        style={{ width: size, height: size, "--i": index } as CSSProperties}
      >
        <div
          className="pointer-events-none absolute inset-[12%] rounded-full opacity-80"
          style={{
            background:
              "radial-gradient(circle, oklch(0.36 0.015 250 / 18%) 0%, oklch(0.22 0.01 250 / 10%) 42%, transparent 72%)",
            boxShadow: "inset 0 0 18px oklch(0.28 0.015 250 / 16%)",
          }}
          aria-hidden
        />
        <svg className="relative z-10 h-full w-full -rotate-90" viewBox="0 0 88 88" aria-hidden>
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={color} stopOpacity="1" />
              <stop offset="55%" stopColor={color} stopOpacity="0.85" />
              <stop offset="100%" stopColor={color} stopOpacity="0.55" />
            </linearGradient>
          </defs>
          <circle cx="44" cy="44" r="40" fill="none" stroke="oklch(0.38 0.015 250)" strokeWidth="0.6" opacity="0.32" />
          <circle cx="44" cy="44" r="38" fill="none" stroke="oklch(0.32 0.01 250)" strokeWidth="2.5" opacity="0.26" />
          <circle cx="44" cy="44" r={RING_RADIUS} fill="none" stroke="currentColor" strokeWidth="5" className="text-muted/25" />
          <circle
            cx="44"
            cy="44"
            r={RING_RADIUS}
            fill="none"
            stroke={`url(#${gradientId})`}
            strokeWidth="5"
            className="ob-ring-arc"
            style={
              {
                "--circ": RING_CIRCUMFERENCE,
                "--off": RING_CIRCUMFERENCE * (1 - lit),
                "--i": index,
                filter: `drop-shadow(0 0 10px ${color}55)`,
              } as CSSProperties
            }
          />
          {Array.from({ length: 12 }, (_, tick) => {
            const major = tick % 3 === 0
            return (
              <line
                key={tick}
                x1="44"
                y1={major ? 2.5 : 4}
                x2="44"
                y2={major ? 7 : 6}
                stroke="oklch(0.40 0.015 250)"
                strokeWidth={major ? 1 : 0.55}
                opacity={major ? 0.42 : 0.22}
                transform={`rotate(${tick * 30} 44 44)`}
              />
            )
          })}
        </svg>
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center">
          <Icon
            className="size-4"
            style={{ color, filter: `drop-shadow(0 0 6px ${color}66)` }}
            aria-hidden
          />
          <span className="type-hud-stat mt-0.5">{value}</span>
        </div>
      </div>
      <div className="min-w-0 text-center">
        <p className="type-hud-label">{label}</p>
        {caption != null ? <p className="type-hud-caption truncate">{caption}</p> : null}
      </div>
    </div>
  )
}

/* ─── training marks ─────────────────────────────────────── */

/**
 * A row of sessions or weekdays, set like the hub's "last 7 days" tiles: a
 * tile per slot, lit and labelled with what is trained, its day underneath.
 * Built from spans so it can sit inside a choice card, which is a button.
 */
export function SessionTiles({ week, compact = false }: { week: WeekDayPlan[]; compact?: boolean }) {
  return (
    <span
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(${week.length}, minmax(0, 1fr))` }}
      aria-hidden
    >
      {week.map((day, index) => (
        <span key={index} className="flex min-w-0 flex-col items-center gap-1">
          <span
            data-on={day.focus ? "" : undefined}
            style={
              day.focus
                ? ({
                    "--i": index,
                    color: "var(--ob-ink)",
                    borderColor: "color-mix(in srgb, var(--ob-area) 32%, transparent)",
                    background: "color-mix(in srgb, var(--ob-area) 12%, transparent)",
                  } as CSSProperties)
                : rise(index)
            }
            className={cn(
              "ob-mark grid w-full place-items-center overflow-hidden rounded-lg border text-center text-[10px] font-semibold tracking-tight whitespace-nowrap",
              compact ? "h-6" : "h-8",
              !day.focus && "border-white/[0.06] bg-white/[0.03] text-muted-foreground/35",
            )}
          >
            {day.focus ?? "·"}
          </span>
          <span className="text-[10px] text-muted-foreground/65">{day.day}</span>
        </span>
      ))}
    </span>
  )
}

/** How a week reads for a screen reader, since the tiles themselves are decorative. */
export function describeWeek(week: WeekDayPlan[]): string {
  const names = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
  return week
    .map((day, index) => (day.focus ? `${names[index]} ${day.focus}` : null))
    .filter(Boolean)
    .join(", ")
}
