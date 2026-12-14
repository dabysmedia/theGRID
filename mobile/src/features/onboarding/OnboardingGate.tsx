/**
 * Decides when plan setup shows. Port of src/components/onboarding/OnboardingGate.tsx.
 *
 * - First run: a profile created after the wizard shipped whose `onboardingCompletedAt`
 *   is null gets the wizard (autoPrompt.ts, the web's new-profiles-only rule).
 * - "Not now" on such a profile hides it for 24 hours (kept on the device).
 * - Profile → Program → Plan setup opens it again ("redo" once completed).
 * - A provider sign-in that iOS interrupted reopens it where it was.
 * - Never on top of a workout in progress.
 *
 * Mount once in the root layout, after the navigator; it renders nothing until
 * the wizard opens, and the wizard then covers every screen.
 */
import { usePathname } from "expo-router"
import { useCallback, useEffect, useRef, useState } from "react"

import type { OnboardingPrefill } from "@/lib/onboarding/types"

import { apiJson } from "~/api/client"
import { useLogSaved } from "~/data/query"
import { shouldAutoPromptSetup } from "~/features/onboarding/autoPrompt"
import { OnboardingWizard } from "~/features/onboarding/OnboardingWizard"
import type { WizardMode } from "~/features/onboarding/parts"
import {
  clearDraft,
  clearResume,
  clearSnooze,
  isSnoozed,
  onPlanSetupRequest,
  readDraft,
  snooze,
  takeResume,
} from "~/features/onboarding/store"
import { useSession } from "~/session/SessionContext"

/** Matches the wizard's own fade out. */
const CLOSE_MS = 420

type Session = {
  userId: string
  mode: WizardMode
  prefill: OnboardingPrefill
  storedDraft: unknown
}

const fetchPrefill = () => apiJson<OnboardingPrefill>(`/api/onboarding?_=${Date.now()}`)

export function OnboardingGate() {
  const { state, refresh } = useSession()
  const logSaved = useLogSaved()
  const pathname = usePathname()

  const [session, setSession] = useState<Session | null>(null)
  const [closing, setClosing] = useState(false)

  const sessionRef = useRef(session)
  const pendingRef = useRef<string | null>(null)
  const finishedRef = useRef(new Set<string>())
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    sessionRef.current = session
  }, [session])
  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current)
    },
    [],
  )

  const user = state.status === "signedIn" ? state.user : null
  const userId = user?.id ?? null
  // New profiles only: existing ones open it from Profile → Program → Plan setup, never on
  // their own. A server that does not send onboardingCompletedAt and createdAt opens nothing.
  const needsSetup = shouldAutoPromptSetup(user)

  const open = useCallback(async (targetUserId: string, requested: WizardMode | "auto") => {
    if (pendingRef.current === targetUserId || sessionRef.current?.userId === targetUserId) return
    pendingRef.current = targetUserId
    try {
      const [prefill, storedDraft] = await Promise.all([fetchPrefill(), readDraft(targetUserId)])
      const mode: WizardMode =
        requested !== "auto" ? requested : prefill.completedAt ? "redo" : prefill.returning ? "returning" : "first"
      if (closeTimer.current) clearTimeout(closeTimer.current)
      setClosing(false)
      setSession({ userId: targetUserId, mode, prefill, storedDraft })
    } catch {
      /* offline: the next screen change tries again */
    } finally {
      pendingRef.current = null
    }
  }, [])

  // First run, and the run for profiles from before the wizard.
  useEffect(() => {
    if (!userId || sessionRef.current?.userId === userId) return
    let cancelled = false
    void (async () => {
      const resumeMode = await takeResume(userId)
      if (resumeMode) {
        void open(userId, resumeMode)
        return
      }
      if (cancelled || !needsSetup || finishedRef.current.has(userId)) return
      if (await isSnoozed(userId)) return
      // Never land on top of a workout in progress (the workout guard is about to bring it back).
      if (cancelled || pathname.startsWith("/workouts")) return
      try {
        const active = await apiJson<unknown>(`/api/workout-sessions?status=active&_=${Date.now()}`)
        if (Array.isArray(active) && active.length > 0) return
      } catch {
        return
      }
      if (!cancelled) void open(userId, "auto")
    })()
    return () => {
      cancelled = true
    }
  }, [needsSetup, open, pathname, userId])

  // Profile → Program → Plan setup.
  useEffect(() => {
    if (!userId) return
    return onPlanSetupRequest(() => void open(userId, "auto"))
  }, [open, userId])

  const reloadPrefill = useCallback(async () => {
    const current = sessionRef.current
    if (!current) return
    try {
      const prefill = await fetchPrefill()
      setSession((existing) => (existing && existing.userId === current.userId ? { ...existing, prefill } : existing))
    } catch {
      /* keep what is on screen */
    }
  }, [])

  const handleSaved = useCallback(() => {
    const current = sessionRef.current
    if (current) {
      finishedRef.current.add(current.userId)
      clearSnooze(current.userId)
    }
    // The profile (training style, split, goals) and every screen's data: rings, food targets, the coach.
    void refresh()
    void logSaved()
  }, [logSaved, refresh])

  const handleClose = useCallback((reason: "completed" | "dismissed") => {
    const current = sessionRef.current
    if (!current) return
    clearResume(current.userId)
    if (reason === "dismissed") {
      // Closing a re-run throws its half-made answers away; Not now on a first run only puts it off.
      if (current.mode === "redo") clearDraft(current.userId)
      else snooze(current.userId)
    }
    setClosing(true)
    if (closeTimer.current) clearTimeout(closeTimer.current)
    closeTimer.current = setTimeout(() => {
      setSession((existing) => (existing === current ? null : existing))
      setClosing(false)
    }, CLOSE_MS)
  }, [])

  // Latched: once open it stays until it closes itself, whatever the profile reloads to.
  const active = session && session.userId === userId ? session : null
  if (!active) return null

  return (
    <OnboardingWizard
      key={active.userId}
      userId={active.userId}
      prefill={active.prefill}
      storedDraft={active.storedDraft}
      mode={active.mode}
      closing={closing}
      reloadPrefill={reloadPrefill}
      onSaved={handleSaved}
      onClose={handleClose}
    />
  )
}
