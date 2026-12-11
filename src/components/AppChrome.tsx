"use client"

import { useEffect, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { BottomNav } from "@/components/BottomNav"
import { EdgeBackGesture } from "@/components/EdgeBackGesture"
import { PageFooter } from "@/components/PageFooter"
import { PullToRefresh } from "@/components/PullToRefresh"
import { useFullscreenOverlay } from "@/context/FullscreenOverlayContext"
import { isAgentPublicPath } from "@/lib/agent/public-routes"
import { cn } from "@/lib/utils"
import { useAppPreferences } from "@/lib/use-app-preferences"

/** Root shell: main column padding + bottom nav, coordinated with fullscreen overlays. */
export function AppChrome({ children }: { children: ReactNode }) {
  const { fullscreen } = useFullscreenOverlay()
  const pathname = usePathname()
  const agentPublic = isAgentPublicPath(pathname)
  const isHub = pathname === "/"
  const isHubSurface = isHub || pathname === "/journal"
  const { prefs } = useAppPreferences()

  // Settings → App experience → Reduce motion: one class on <html> that the
  // global stylesheet uses to stop animations and transitions app-wide.
  useEffect(() => {
    document.documentElement.classList.toggle("grid-reduce-motion", prefs.reduceMotion)
  }, [prefs.reduceMotion])

  return (
    <EdgeBackGesture
      disabled={fullscreen || agentPublic}
      className={cn(
        "flex min-h-0 flex-1 flex-col",
        // Pin hub/fullscreen shells to the live visual viewport so the card
        // always fills — CSS 100dvh alone can stay short until a scroll reflow.
        (isHubSurface || fullscreen) && "app-shell-height overflow-hidden",
      )}
    >
      <main
        className={cn(
          "mx-auto flex w-full max-w-full min-h-0 flex-1 flex-col",
          isHubSurface
            ? [
                "h-full max-h-full overflow-hidden",
                // Keep the live-height shell, but let the panel sit inside the
                // phone's hardware safe bands instead of touching the glass.
                "pt-[max(0.45rem,env(safe-area-inset-top,0px))] pb-0",
                "ps-[max(0.5rem,env(safe-area-inset-left,0px))] pe-[max(0.5rem,env(safe-area-inset-right,0px))]",
                "sm:p-3 md:max-w-2xl lg:max-w-3xl xl:max-w-5xl",
              ]
            : fullscreen
              ? "h-full max-h-full max-w-none overflow-hidden p-0"
              : [
                  "min-h-0",
                  "ps-[max(0.75rem,env(safe-area-inset-left,0px))] pe-[max(0.75rem,env(safe-area-inset-right,0px))]",
                  "pt-[var(--app-chrome-top)]",
                  agentPublic
                    ? "pb-[max(1rem,env(safe-area-inset-bottom,0px))]"
                    : "pb-0",
                  "sm:ps-4 sm:pe-4 md:ps-6 md:pe-6",
                  "md:max-w-2xl lg:max-w-3xl xl:max-w-5xl",
                  "lg:px-8 xl:px-10",
                ],
        )}
      >
        <div
          key={pathname}
          className={cn(
            "flex min-h-0 flex-1 flex-col",
            isHubSurface ? "hub-route-enter" : "route-enter",
          )}
        >
          <PullToRefresh disabled={fullscreen || agentPublic || !prefs.pullToRefresh}>
            {children}
            {!fullscreen && !agentPublic && !isHubSurface && <PageFooter />}
          </PullToRefresh>
        </div>
      </main>
      {!fullscreen && !agentPublic && !isHubSurface && <BottomNav />}
    </EdgeBackGesture>
  )
}
