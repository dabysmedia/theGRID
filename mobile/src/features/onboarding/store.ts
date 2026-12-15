/**
 * Plan setup's small shared state: the "open it again" request the profile's
 * Plan setup row sends (the web's `grid:onboarding-open` event), and what the
 * wizard keeps on the device: the "Not now" snooze, the half-made draft, and
 * the flag left before a health-provider sign-in.
 *
 * The web keeps the draft and the resume flag in `sessionStorage` (one browser
 * tab) and the snooze in `localStorage`. The app has one store, AsyncStorage,
 * so the draft carries its save time and is only read back while it is fresh:
 * that stands in for the tab's lifetime.
 */
import AsyncStorage from "@react-native-async-storage/async-storage"

import type { WizardMode } from "~/features/onboarding/parts"

/* ── "Plan setup" from the profile ─────────────────────────────────────── */

const listeners = new Set<() => void>()

/** Opens plan setup for the signed-in profile (Profile → Program → Plan setup). */
export function openPlanSetup(): void {
  for (const listener of listeners) listener()
}

export function onPlanSetupRequest(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/* ── Snooze ───────────────────────────────────────────────────────────── */

/** "Not now" on an existing profile hides the wizard for this long. */
const SNOOZE_MS = 24 * 60 * 60 * 1000

const snoozeKey = (userId: string) => `theGRID_onboardingSnooze_${userId}`

export async function isSnoozed(userId: string): Promise<boolean> {
  try {
    const until = Number(await AsyncStorage.getItem(snoozeKey(userId)))
    return Number.isFinite(until) && until > Date.now()
  } catch {
    return false
  }
}

export function snooze(userId: string): void {
  AsyncStorage.setItem(snoozeKey(userId), String(Date.now() + SNOOZE_MS)).catch(() => {})
}

export function clearSnooze(userId: string): void {
  AsyncStorage.removeItem(snoozeKey(userId)).catch(() => {})
}

/* ── Draft ────────────────────────────────────────────────────────────── */

/** A draft older than this is a session long gone: the wizard starts fresh. */
const DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000

const draftKey = (userId: string) => `theGRID_onboardingDraft_${userId}`

/** The stored draft, raw (the wizard validates it with `restoreDraft`), or null. */
export async function readDraft(userId: string): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(draftKey(userId))
    if (!raw) return null
    const stored = JSON.parse(raw) as { at?: unknown; draft?: unknown }
    if (typeof stored.at !== "number" || Date.now() - stored.at > DRAFT_MAX_AGE_MS) return null
    return stored.draft ?? null
  } catch {
    return null
  }
}

export function writeDraft(userId: string, draft: unknown): void {
  try {
    AsyncStorage.setItem(draftKey(userId), JSON.stringify({ at: Date.now(), draft })).catch(() => {})
  } catch {
    /* not serialisable: the wizard still works, it just will not resume */
  }
}

export function clearDraft(userId: string): void {
  AsyncStorage.removeItem(draftKey(userId)).catch(() => {})
}

/* ── Resume after a provider sign-in ──────────────────────────────────── */

/** A sign-in that takes longer than this no longer reopens the wizard. */
const RESUME_MAX_AGE_MS = 30 * 60 * 1000
const WIZARD_MODES: readonly WizardMode[] = ["first", "returning", "redo"]

const resumeKey = (userId: string) => `theGRID_onboardingResume_${userId}`

/**
 * Left before the sign-in page opens. The in-app browser keeps the wizard on
 * screen, so this only matters when iOS closes the app while the browser is up:
 * the wizard then reopens where it was, in the same mode, next launch.
 */
export function markResume(userId: string, mode: WizardMode): void {
  AsyncStorage.setItem(resumeKey(userId), JSON.stringify({ mode, at: Date.now() })).catch(() => {})
}

export function clearResume(userId: string): void {
  AsyncStorage.removeItem(resumeKey(userId)).catch(() => {})
}

/** Reads and clears the flag left before a health-provider sign-in. */
export async function takeResume(userId: string): Promise<WizardMode | null> {
  try {
    const raw = await AsyncStorage.getItem(resumeKey(userId))
    if (!raw) return null
    await AsyncStorage.removeItem(resumeKey(userId))
    const stored = JSON.parse(raw) as { mode?: unknown; at?: unknown }
    if (typeof stored.at !== "number" || Date.now() - stored.at > RESUME_MAX_AGE_MS) return null
    return WIZARD_MODES.find((mode) => mode === stored.mode) ?? null
  } catch {
    return null
  }
}
