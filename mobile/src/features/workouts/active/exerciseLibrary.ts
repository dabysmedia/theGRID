/**
 * The exercise library the live workout picks from: the web's `loadExerciseLibrary`
 * (src/components/workouts/ExercisePickerDialog.tsx). It asks /api/exercise-library and falls back to the
 * built-in list, rebuilt here from the snapshot in fallbackLibraryData.ts with the web's `makeExercise` shape.
 */
import type { ApiExercise } from "@/lib/workouts/exercise-library"

import { apiJson } from "~/api/client"

import { FALLBACK_CATEGORIES, FALLBACK_MUSCLES, FALLBACK_ROWS } from "./fallbackLibraryData"

const SOURCE_SUFFIX = ["", "-legacy", "-curated"] as const

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/['`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

function muscleTag(index: number) {
  const [name, color] = FALLBACK_MUSCLES[index] ?? ["Other", "#888888"]
  return {
    id: name.toLowerCase().replace(/\s+/g, "-"),
    code: name.toUpperCase().replace(/\s+/g, "_"),
    color,
    name,
  }
}

function categoryTag(index: number) {
  const name = FALLBACK_CATEGORIES[index] ?? "Free weight"
  return {
    id: name.toLowerCase().replace(/\s+/g, "-"),
    code: name.toUpperCase().replace(/\s+/g, "_"),
    name,
  }
}

let fallbackCache: ApiExercise[] | null = null

function fallbackExercises(): ApiExercise[] {
  if (fallbackCache) return fallbackCache
  fallbackCache = FALLBACK_ROWS.map((row) => {
    const [name = "", muscle = "0", category = "0", secondary = "", source = "0"] = row.split("|")
    const suffix = SOURCE_SUFFIX[Number(source)] ?? ""
    const slug = normalizeName(name).replace(/\s+/g, "-")
    const codeBase = name
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
    return {
      id: `local-${slug}${suffix}`,
      code: `${codeBase}${suffix}`,
      name,
      primaryMuscles: [muscleTag(Number(muscle))],
      secondaryMuscles: secondary ? secondary.split(".").map((index) => muscleTag(Number(index))) : [],
      types: [],
      categories: [categoryTag(Number(category))],
    }
  })
  return fallbackCache
}

let libraryCache: ApiExercise[] | null = null

/** Cached exercise library; falls back to the built-in list when the API is unavailable. */
export async function loadExerciseLibrary(): Promise<{ exercises: ApiExercise[]; fallback: boolean }> {
  if (libraryCache) return { exercises: libraryCache, fallback: false }
  try {
    const data = await apiJson<unknown>("/api/exercise-library")
    if (Array.isArray(data) && data.length > 0) {
      libraryCache = data as ApiExercise[]
      return { exercises: libraryCache, fallback: false }
    }
  } catch {
    /* fall through to the built-in list */
  }
  return { exercises: fallbackExercises(), fallback: true }
}

/** Muscle swatch colours: the library's hex at 12.5%, or the accent when it has none. */
export function muscleSwatch(hex: string | null | undefined): { soft: string; dot: string } {
  const c = hex?.trim()
  if (c && /^#[0-9A-Fa-f]{6}$/.test(c)) return { soft: `${c}20`, dot: c }
  return { soft: "rgba(204, 205, 0, 0.14)", dot: "#cccd00" }
}
