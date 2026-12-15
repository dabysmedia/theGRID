/**
 * Each step of plan setup belongs to one of the hub's areas and wears that
 * area's colour. Port of src/components/onboarding/areas.ts: the colours are
 * the web's CATEGORY_THEME values for workouts, calories, weight and steps.
 */
import {
  CalendarDays,
  CalendarRange,
  Camera,
  Check,
  Crosshair,
  Dumbbell,
  Fingerprint,
  Flame,
  Footprints,
  LayoutGrid,
  Ruler,
  Sparkles,
  Watch,
  Weight,
  type LucideIcon,
} from "lucide-react-native"

import type { MacroKey } from "@/lib/onboarding/nutrition"
import { WIZARD_STEPS, type WizardStep } from "@/lib/onboarding/wizard"

export type StepArea = {
  /** Name shown in the rail beside the status dot. */
  chapter: string
  color: string
  icon: LucideIcon
}

/** CATEGORY_THEME.workouts / calories / weight / steps (src/lib/category-theme.ts). */
const ACCENT = "#c4d632"
const FOOD = "#ef4444"
const BODY = "#14b8a6"
const MOVE = "#22c55e"

export const STEP_AREA: Record<WizardStep, StepArea> = {
  welcome: { chapter: "Plan setup", color: ACCENT, icon: Sparkles },
  devices: { chapter: "Sync", color: MOVE, icon: Watch },
  phase: { chapter: "Nutrition", color: FOOD, icon: Crosshair },
  weight: { chapter: "Nutrition", color: BODY, icon: Weight },
  body: { chapter: "Nutrition", color: BODY, icon: Ruler },
  activity: { chapter: "Nutrition", color: MOVE, icon: Footprints },
  plan: { chapter: "Nutrition", color: FOOD, icon: Flame },
  "training-goal": { chapter: "Training", color: ACCENT, icon: Dumbbell },
  frequency: { chapter: "Training", color: ACCENT, icon: CalendarDays },
  split: { chapter: "Training", color: ACCENT, icon: LayoutGrid },
  commit: { chapter: "Lock in", color: ACCENT, icon: Fingerprint },
  done: { chapter: "Ready", color: ACCENT, icon: Check },
}

/** The steps that count toward progress: everything between the welcome and the last screen. */
export const PROGRESS_STEPS: WizardStep[] = WIZARD_STEPS.filter((step) => step !== "welcome" && step !== "done")

/**
 * The app's own steps, not among the shared wizard's (the web has neither), which the wizard shows
 * as panes of their own around them: after the welcome, for a profile just made with an account,
 * its photo; and once the plan is saved, its first week (the weekly planning wizard's steps).
 */
export type PaneKey = WizardStep | "photo" | "week"

export const PHOTO_AREA: StepArea = { chapter: "Profile", color: ACCENT, icon: Camera }
export const WEEK_AREA: StepArea = { chapter: "Your week", color: ACCENT, icon: CalendarRange }

export function paneArea(pane: PaneKey): StepArea {
  return pane === "photo" ? PHOTO_AREA : pane === "week" ? WEEK_AREA : STEP_AREA[pane]
}

export const AREA_COLOR = { accent: ACCENT, food: FOOD, body: BODY, move: MOVE } as const

/** Same colours, letters and order the food log uses for the three macros. */
export const MACRO_COLOR: Record<MacroKey, string> = { protein: "#38bdf8", fat: "#fbbf24", carbs: "#4ade80" }
export const MACRO_LABEL: Record<MacroKey, string> = { protein: "Protein", carbs: "Carbs", fat: "Fat" }
export const MACRO_LETTER: Record<MacroKey, string> = { protein: "P", fat: "F", carbs: "C" }
export const MACRO_ORDER: MacroKey[] = ["protein", "fat", "carbs"]

/** The amber the hub draws its goal lines in. */
export const GOAL_LINE = "#fbbf24"

/** The emblem's tick colour (oklch(0.6 0.02 250)), as on the grade dial. */
export const DIAL_TICK = "#7c8591"

/** Text in the area colour, lightened the way the hub tints an area title (`--ob-ink`). */
export const INK_PCT = 62
