/**
 * Colours and corner radii the grade and crew areas share. The Tailwind
 * palette names are the ones the web components use (`text-amber-300`,
 * `bg-teal-300/20`); the radii are the web theme's (`--radius: 0.875rem`
 * scaled per step in globals.css), which differ from Tailwind's defaults.
 */
import type { DailyGrade } from "@/lib/grid-progress"

import { alpha, colors, rem, white } from "~/theme"

export const tw = {
  amber200: "#fde68a",
  amber300: "#fcd34d",
  amber400: "#fbbf24",
  teal200: "#99f6e4",
  teal300: "#5eead4",
  sky200: "#bae6fd",
  sky300: "#7dd3fc",
  sky400: "#38bdf8",
  blue400: "#60a5fa",
  indigo300: "#a5b4fc",
  violet200: "#ddd6fe",
  violet300: "#c4b5fd",
  violet400: "#a78bfa",
  orange200: "#fed7aa",
  orange300: "#fdba74",
  orange400: "#fb923c",
  rose200: "#fecdd3",
  rose300: "#fda4af",
  rose400: "#fb7185",
  emerald200: "#a7f3d0",
  emerald300: "#6ee7b7",
  emerald400: "#34d399",
  lime300: "#bef264",
  pink300: "#f9a8d4",
  slate400: "#94a3b8",
} as const

/** `rounded-*` as the web theme resolves them. */
export const round = {
  sm: rem(0.4375),
  md: rem(0.65625),
  lg: rem(0.875),
  xl: rem(1.09375),
  "2xl": rem(1.3125),
  "3xl": rem(1.53125),
  full: 9999,
} as const

/** One colour per grade, shared by the emblem ring, glow, hero wash and leaderboard bars. */
export const GRADE_COLOR: Record<DailyGrade, string> = {
  S: "#facc15",
  A: tw.emerald400,
  B: tw.sky400,
  C: tw.violet400,
  F: tw.rose400,
}

/** The crew's colour (its header icon, toggle and member accents). */
export const CREW_COLOR = tw.teal300

/** The rainbow that runs round an S badge and the S ring. */
export const S_RAINBOW = ["#f43f5e", "#f59e0b", "#facc15", "#22c55e", "#22d3ee", "#6366f1", "#d946ef", "#f43f5e"] as const

/** How a day's training colours its calendar cell (the web's `trainingDayStyle`). */
export type TrainingTone = {
  label: string
  /** One fill, or two for the diagonal lift / cardio split. */
  fill: string | readonly [string, string]
  /** Text colour; undefined keeps the foreground. */
  color?: string
  bold: boolean
}

export function trainingDayStyle(workouts: number, cardioMinutes: number): TrainingTone {
  if (workouts > 0 && cardioMinutes > 0) {
    return {
      label: "Workout and cardio completed",
      fill: [alpha(tw.amber300, 0.2), alpha(tw.teal300, 0.2)],
      bold: true,
    }
  }
  if (workouts > 0) {
    return { label: "Workout completed", fill: alpha(tw.amber300, 0.2), color: tw.amber200, bold: true }
  }
  if (cardioMinutes > 0) {
    return { label: "Cardio only", fill: alpha(tw.teal300, 0.2), color: tw.teal200, bold: true }
  }
  return { label: "No training logged", fill: white(0.05), color: colors.mutedForeground, bold: false }
}

/** Vacation pink: a vacation day's cell, its palm tree and the hero's time-off card. */
export const VACATION = { fill: "#f472b6", text: tw.pink300, soft: "#fbcfe8" } as const

/** A vacation day's calendar cell: pink whatever was logged, and no grade. */
export const VACATION_TONE: TrainingTone = {
  label: "On vacation",
  fill: alpha(VACATION.fill, 0.24),
  color: VACATION.soft,
  bold: true,
}
