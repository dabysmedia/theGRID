"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { usePathname, useRouter } from "next/navigation"
import { useUser } from "@/context/UserContext"
import { apiFetch } from "@/lib/api-fetch"
import { isAgentPublicPath } from "@/lib/agent/public-routes"
import type { OnboardingPrefill } from "@/lib/onboarding/types"
import { shouldAutoPromptSetup } from "@/lib/onboarding/auto-prompt"
import {
  OnboardingWizard,
  onboardingDraftKey,
  onboardingResumeKey,
} from "@/components/onboarding/OnboardingWizard"
import type { WizardContextValue, WizardMode } from "@/components/onboarding/parts"

/** Fired by settings to run setup again. */
export const ONBOARDING_OPEN_EVENT = "grid:onboarding-open"

/** "Not now" on an existing profile hides the wizard for this long. */
const SNOOZE_MS = 24 * 60 * 60 * 1000
/** A sign-in that takes longer than this no longer reopens the wizard. */
const RESUME_MAX_AGE_MS = 30 * 60 * 1000
/** Matches the `.ob-root[data-closing]` fade in onboarding.css. */
const CLOSE_MS = 420

const WIZARD_MODES: readonly WizardMode[] = ["first", "returning", "redo"]

type Notice = WizardContextValue["wearableNotice"]

type Session = {
  userId: string
  mode: WizardMode
  prefill: OnboardingPrefill
  notice: Notice
}

function snoozeKey(userId: string): string {
  return `theGRID_onboardingSnooze_${userId}`
}

function isSnoozed(userId: string): boolean {
  try {
    const until = Number(localStorage.getItem(snoozeKey(userId)))
    return Number.isFinite(until) && until > Date.now()
  } catch {
    return false
  }
}

/** Reads and clears the flag left before a health-provider sign-in. */
function takeResume(userId: string): WizardMode | null {
  try {
    const key = onboardingResumeKey(userId)
    const raw = sessionStorage.getItem(key)
    if (!raw) return null
    sessionStorage.removeItem(key)
    const stored = JSON.parse(raw) as { mode?: unknown; at?: unknown }
    if (typeof stored.at !== "number" || Date.now() - stored.at > RESUME_MAX_AGE_MS) return null
    return WIZARD_MODES.find((mode) => mode === stored.mode) ?? null
  } catch {
    return null
  }
}

/** The Google Health callback reports its result in the URL it sends the browser back to. */
function readWearableNotice(): Notice {
  if (typeof window === "undefined") return null
  const params = new URLSearchParams(window.location.search)
  const flag = params.get("google_health")
  if (flag === "connected") {
    return params.get("sync") === "ok"
      ? { kind: "ok", text: "Google Health connected. Your steps, sleep and vitals are in." }
      : { kind: "ok", text: "Google Health connected. The first sync is still catching up." }
  }
  if (flag === "error") {
    return { kind: "err", text: params.get("message") || "Google Health did not connect. Try again." }
  }
  return null
}

export function OnboardingGate() {
  const { user, loading, refreshUsers } = useUser()
  const pathname = usePathname()
  const router = useRouter()

  const [session, setSession] = useState<Session | null>(null)
  const [closing, setClosing] = useState(false)
  // Captured on mount, before a settings screen tidies the query string away.
  const [returnNotice] = useState(readWearableNotice)

  const sessionRef = useRef(session)
  const pendingRef = useRef<string | null>(null)
  const finishedRef = useRef(new Set<string>())
  useEffect(() => {
    sessionRef.current = session
  }, [session])

  const userId = user?.id ?? null
  // New profiles only: existing ones open it from Profile → Plan setup, never on their own.
  const needsSetup = shouldAutoPromptSetup(user)

  const open = useCallback(async (targetUserId: string, requested: WizardMode | "auto", notice: Notice) => {
    if (pendingRef.current === targetUserId || sessionRef.current?.userId === targetUserId) return
    pendingRef.current = targetUserId
    try {
      const response = await apiFetch("/api/onboarding", { cache: "no-store" })
      if (!response.ok) return
      const prefill = (await response.json()) as OnboardingPrefill
      const mode: WizardMode =
        requested !== "auto"
          ? requested
          : prefill.completedAt
            ? "redo"
            : prefill.returning
              ? "returning"
              : "first"
      setClosing(false)
      setSession({ userId: targetUserId, mode, prefill, notice })
    } catch {
      /* offline: the next navigation tries again */
    } finally {
      pendingRef.current = null
    }
  }, [])

  // First run for new profiles, and resuming after a health-provider sign-in.
  useEffect(() => {
    if (loading || !userId || isAgentPublicPath(pathname)) return

    const resumeMode = takeResume(userId)
    if (resumeMode) {
      void open(userId, resumeMode, returnNotice)
      if (returnNotice) router.replace("/")
      return
    }

    if (!needsSetup || finishedRef.current.has(userId) || isSnoozed(userId)) return
    // Never land on top of a workout in progress.
    if (pathname.startsWith("/workouts")) return
    void open(userId, "auto", null)
  }, [loading, needsSetup, open, pathname, returnNotice, router, userId])

  useEffect(() => {
    const onOpen = () => {
      if (userId) void open(userId, "auto", null)
    }
    window.addEventListener(ONBOARDING_OPEN_EVENT, onOpen)
    return () => window.removeEventListener(ONBOARDING_OPEN_EVENT, onOpen)
  }, [open, userId])

  // Latched: once open it stays until it closes itself, whatever the profile reloads to.
  const active = session && session.userId === userId ? session : null
  const isOpen = active != null

  useEffect(() => {
    if (!isOpen) return
    const html = document.documentElement
    const body = document.body
    const previous = {
      htmlOverflow: html.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyOverflow: body.style.overflow,
    }
    html.style.overflow = "hidden"
    html.style.overscrollBehavior = "contain"
    body.style.overflow = "hidden"
    return () => {
      html.style.overflow = previous.htmlOverflow
      html.style.overscrollBehavior = previous.htmlOverscroll
      body.style.overflow = previous.bodyOverflow
    }
  }, [isOpen])

  const reloadPrefill = useCallback(async () => {
    const current = sessionRef.current
    if (!current) return
    try {
      const response = await apiFetch("/api/onboarding", { cache: "no-store" })
      if (!response.ok) return
      const prefill = (await response.json()) as OnboardingPrefill
      setSession((existing) =>
        existing && existing.userId === current.userId ? { ...existing, prefill } : existing,
      )
    } catch {
      /* keep what is on screen */
    }
  }, [])

  const handleSaved = useCallback(() => {
    const current = sessionRef.current
    if (current) {
      finishedRef.current.add(current.userId)
      try {
        localStorage.removeItem(snoozeKey(current.userId))
      } catch {
        /* nothing to clear */
      }
    }
    void refreshUsers()
    for (const name of ["grid:goals-updated", "grid:log-saved", "grid:training-style-updated"]) {
      window.dispatchEvent(new CustomEvent(name))
    }
  }, [refreshUsers])

  const handleClose = useCallback((reason: "completed" | "dismissed") => {
    const current = sessionRef.current
    if (!current) return
    if (reason === "dismissed") {
      try {
        if (current.mode === "redo") {
          // Closing a re-run throws its half-made answers away.
          sessionStorage.removeItem(onboardingDraftKey(current.userId))
        } else {
          localStorage.setItem(snoozeKey(current.userId), String(Date.now() + SNOOZE_MS))
        }
      } catch {
        /* storage unavailable */
      }
    }
    setClosing(true)
    window.setTimeout(() => {
      setSession((existing) => (existing === current ? null : existing))
      setClosing(false)
    }, CLOSE_MS)
  }, [])

  if (!active) return null

  return createPortal(
    <OnboardingWizard
      key={active.userId}
      userId={active.userId}
      prefill={active.prefill}
      mode={active.mode}
      closing={closing}
      wearableNotice={active.notice}
      reloadPrefill={reloadPrefill}
      onSaved={handleSaved}
      onClose={handleClose}
    />,
    document.body,
  )
}
