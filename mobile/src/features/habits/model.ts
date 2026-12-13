/**
 * Habit types, the icon and colour choices, and the streak maths. Ported as is
 * from the top of src/components/hub/HabitsPanel.tsx (they are not exported
 * there, so they cannot be imported).
 */
import { format, subDays } from "date-fns"
import {
  Apple,
  BookOpen,
  Brain,
  CheckSquare,
  Coffee,
  Droplets,
  Dumbbell,
  Eye,
  Flame,
  Heart,
  Moon,
  Pill,
  Star,
  Sun,
  Zap,
  type LucideIcon,
} from "lucide-react-native"

export const HABIT_COLOR = "#22c55e"

export const ICON_MAP: Record<string, LucideIcon> = {
  check: CheckSquare,
  flame: Flame,
  droplets: Droplets,
  book: BookOpen,
  dumbbell: Dumbbell,
  moon: Moon,
  pill: Pill,
  apple: Apple,
  heart: Heart,
  brain: Brain,
  eye: Eye,
  star: Star,
  zap: Zap,
  sun: Sun,
  coffee: Coffee,
}

export const ICON_OPTIONS = Object.keys(ICON_MAP)

export const COLOR_OPTIONS = [
  "#22c55e", "#3b82f6", "#ef4444", "#a855f7", "#f59e0b",
  "#6366f1", "#14b8a6", "#ec4899", "#78716c", "#f97316",
]

export interface HabitCompletion {
  id: string
  habitId: string
  date: string
  createdAt: string
}

export interface Habit {
  id: string
  name: string
  icon: string
  color: string
  frequency: string
  archived: boolean
  sortOrder: number
  createdAt: string
  completions: HabitCompletion[]
}

export function dateKey(d: Date | string): string {
  if (typeof d === "string") return d.split("T")[0]
  return format(d, "yyyy-MM-dd")
}

export function getStreak(completions: HabitCompletion[]): number {
  if (completions.length === 0) return 0
  const dates = new Set(completions.map((c) => dateKey(c.date)))
  let streak = 0
  let d = new Date()
  if (!dates.has(dateKey(d))) d = subDays(d, 1)
  while (dates.has(dateKey(d))) {
    streak++
    d = subDays(d, 1)
  }
  return streak
}

export function getLongestStreak(completions: HabitCompletion[]): number {
  if (completions.length === 0) return 0
  const sorted = [...new Set(completions.map((c) => dateKey(c.date)))].sort()
  let max = 1
  let current = 1
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(sorted[i - 1] + "T12:00:00")
    const curr = new Date(sorted[i] + "T12:00:00")
    const diff = (curr.getTime() - prev.getTime()) / 86400000
    if (Math.round(diff) === 1) {
      current++
      if (current > max) max = current
    } else {
      current = 1
    }
  }
  return max
}

export function getMonthRate(completions: HabitCompletion[], monthDays: Date[], todayStr: string): number {
  const dates = new Set(completions.map((c) => dateKey(c.date)))
  const pastDays = monthDays.filter((d) => dateKey(d) <= todayStr)
  if (pastDays.length === 0) return 0
  let count = 0
  for (const d of pastDays) {
    if (dates.has(dateKey(d))) count++
  }
  return Math.round((count / pastDays.length) * 100)
}

/** The habit with `day` ticked or unticked: what the server's toggle will answer. */
export function withToggled(habit: Habit, day: string, completionId = `pending-${day}`): Habit {
  const done = habit.completions.some((c) => dateKey(c.date) === day)
  if (done) return { ...habit, completions: habit.completions.filter((c) => dateKey(c.date) !== day) }
  return {
    ...habit,
    completions: [
      { id: completionId, habitId: habit.id, date: day + "T12:00:00.000Z", createdAt: new Date().toISOString() },
      ...habit.completions,
    ],
  }
}
