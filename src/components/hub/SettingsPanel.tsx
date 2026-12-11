"use client"

import { Suspense } from "react"
import { BellRing, KeyRound, PlugZap, Sparkles } from "lucide-react"
import { SectionHeading } from "@/components/hub/SectionHeading"
import { AgentAccessSettings } from "@/components/AgentAccessSettings"
import { AppPreferencesSettings } from "@/components/AppPreferencesSettings"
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

/**
 * App settings — how THEGRID behaves, not what you're training for. Training
 * plan, goals and targets live on the profile (Profile → Program).
 */
export function SettingsPanel() {
  const { user } = useUser()
  if (!user) return <h2 className="font-kelly-slab text-2xl">Settings</h2>
  return <SettingsContent key={user.id} />
}

const sectionClass = (stagger: number) =>
  cn(glassPanelClass, "animate-fade-up space-y-5", sectionPadClass, `stagger-${stagger}`)

function SettingsContent() {
  return (
    <div className="space-y-6">
      <h2 className="font-kelly-slab text-2xl">Settings</h2>

      <section className={sectionClass(1)}>
        <WorkCycleSettings />
        <div className="hud-divider" />
        <VacationModeSettings />
      </section>

      <section className={sectionClass(2)}>
        <SectionHeading
          icon={Sparkles}
          title="App experience"
          description="How the app feels on this device. Saved per profile."
        />
        <div className="hud-divider" />
        <AppPreferencesSettings />
      </section>

      <section className={sectionClass(3)}>
        <ProtocolSettings />
      </section>

      <section className={sectionClass(4)}>
        <SectionHeading
          icon={PlugZap}
          title="Connections"
          description="Sync steps, sleep, heart rate and workouts from your health apps and devices."
        />
        <div className="hud-divider" />
        <div className="space-y-4">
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
      </section>

      <section className={sectionClass(5)}>
        <SectionHeading
          icon={BellRing}
          title="Alerts"
          description="Choose which reminders and notifications THEGRID can send."
        />
        <div className="hud-divider" />
        <PushNotificationManager />
      </section>

      <section className={sectionClass(6)}>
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
