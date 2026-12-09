"use client"

import { Suspense } from "react"
import { BellRing, CalendarRange, KeyRound, PlugZap, SlidersHorizontal } from "lucide-react"
import { SectionHeading } from "@/components/hub/SectionHeading"
import { AgentAccessSettings } from "@/components/AgentAccessSettings"
import { TrackingTargetSettings } from "@/components/TrackingTargetSettings"
import { TrainingStyleSettings } from "@/components/TrainingStyleSettings"
import { TrainingSplitSettings } from "@/components/TrainingSplitSettings"
import { ProtocolSettings } from "@/components/ProtocolSettings"
import { VacationModeSettings } from "@/components/VacationModeSettings"
import { WorkCycleSettings } from "@/components/WorkCycleSettings"
import { GoogleHealthSettings } from "@/components/GoogleHealthSettings"
import { GarminSettings } from "@/components/GarminSettings"
import { StravaSettings } from "@/components/StravaSettings"
import { WhoopSettings } from "@/components/WhoopSettings"
import { PushNotificationManager } from "@/components/PushNotificationManager"
import { sectionPadClass } from "@/components/ui/styles"
import { cn, glassPanelClass } from "@/lib/utils"
import { useUser } from "@/context/UserContext"

export function SettingsPanel() {
  const { user } = useUser()
  if (!user) return <h2 className="font-kelly-slab text-2xl">Settings</h2>
  return <SettingsContent key={user.id} />
}

function SettingsContent() {
  return (
    <div className="space-y-6">
      <h2 className="font-kelly-slab text-2xl">Settings</h2>

      <section className={cn(glassPanelClass, "animate-fade-up space-y-5", sectionPadClass)}>
        <SectionHeading
          icon={SlidersHorizontal}
          title="Targets & training"
          description="These values drive dashboard rings, remaining totals, goal nights, hydration, recovery, and training progress."
        />
        <div className="hud-divider" />
        <TrackingTargetSettings />
        <div className="hud-divider" />
        <TrainingStyleSettings />
        <div className="hud-divider" />
        <TrainingSplitSettings />
        <div className="hud-divider" />
        <ProtocolSettings />
        <div className="hud-divider" />
        <WorkCycleSettings />
      </section>

      <div>
        <section
          className={cn(glassPanelClass, "animate-fade-up stagger-2 space-y-5", sectionPadClass)}
        >
          <SectionHeading
            icon={CalendarRange}
            title="Schedule controls"
            description="Pause selected tracking during time away without deleting or rewriting existing history."
          />
          <div className="hud-divider" />
          <VacationModeSettings />
        </section>
      </div>

      <section
        className={cn(glassPanelClass, "animate-fade-up stagger-3 space-y-5", sectionPadClass)}
      >
        <SectionHeading
          icon={PlugZap}
          title="Connections & alerts"
          description="Control health-data sync and decide which notifications THEGRID can send."
        />
        <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground [&>svg]:text-muted-foreground">
              <PlugZap className="h-3.5 w-3.5" />
              Health connection
            </div>
            <Suspense fallback={null}>
              <GoogleHealthSettings />
            </Suspense>
            <GarminSettings />
            <Suspense fallback={null}>
              <StravaSettings />
            </Suspense>
            <Suspense fallback={null}>
              <WhoopSettings />
            </Suspense>
          </div>
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground [&>svg]:text-muted-foreground">
              <BellRing className="h-3.5 w-3.5" />
              Notifications
            </div>
            <PushNotificationManager />
          </div>
        </div>
      </section>

      <section className={cn(glassPanelClass, "animate-fade-up stagger-3 space-y-5", sectionPadClass)}>
        <SectionHeading
          icon={KeyRound}
          title="Agent access"
          description="Give a trusted agent access to read and log food, workouts, and other tracking data for your profile."
        />
        <div className="hud-divider" />
        <AgentAccessSettings />
      </section>
    </div>
  )
}
