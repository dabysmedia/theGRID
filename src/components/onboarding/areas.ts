import {
  CalendarDays,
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
} from "lucide-react"
import { CATEGORY_THEME } from "@/lib/category-theme"
import { WIZARD_STEPS, type WizardStep } from "@/lib/onboarding/wizard"

/**
 * Each step of plan setup belongs to one of the hub's areas and wears that
 * area's colour, read from the same table the hub's rings, titles and charts
 * use. A step that sets calories looks like Food; a step that sets training
 * looks like Training.
 */
export type StepArea = {
  /** Name shown in the rail beside the status dot. */
  chapter: string
  color: string
  icon: LucideIcon
}

const ACCENT = CATEGORY_THEME.workouts.color
const FOOD = CATEGORY_THEME.calories.color
const BODY = CATEGORY_THEME.weight.color
const MOVE = CATEGORY_THEME.steps.color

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
export const PROGRESS_STEPS: WizardStep[] = WIZARD_STEPS.filter(
  (step) => step !== "welcome" && step !== "done",
)

export const AREA_COLOR = { accent: ACCENT, food: FOOD, body: BODY, move: MOVE } as const
