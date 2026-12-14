/**
 * App settings: how THEGRID behaves, not what you're training for (training plan, goals
 * and targets live on the profile). Port of src/components/hub/SettingsPanel.tsx: the same
 * six sections in the same order. On the web it is a panel that takes over the hub; here
 * it is a pushed screen. One app-only section, Your hub, sits second.
 */
import { useLocalSearchParams } from "expo-router"
import { BellRing, KeyRound, LayoutGrid, PlugZap, Sparkles } from "lucide-react-native"
import { ScrollView, StyleSheet, View } from "react-native"

import { AgentAccessSettings } from "~/features/settings/AgentAccessSettings"
import { AlertsSettings } from "~/features/settings/AlertsSettings"
import { AppPreferencesSettings } from "~/features/settings/AppPreferencesSettings"
import { useAppPreferences } from "~/features/settings/appPreferences"
import { GoogleHealthSettings, StravaSettings, WhoopSettings } from "~/features/settings/Connections"
import { GarminSettings } from "~/features/settings/GarminSettings"
import { HubLayoutSettings } from "~/features/settings/HubLayoutSettings"
import { Hairline, HudDivider, SectionCard, SectionHeading } from "~/features/settings/parts"
import { VacationModeSettings } from "~/features/settings/VacationModeSettings"
import { WorkCycleSettings } from "~/features/settings/WorkCycleSettings"
import { useUser } from "~/session/SessionContext"
import { sp } from "~/theme"
import { Defer } from "~/ui/Defer"
import { useKeptScroll } from "~/ui/keptScroll"
import { SCREEN_GUTTER, Screen } from "~/ui/Screen"
import { useMotionReduced } from "~/ui/motion"

export function SettingsScreen() {
  const user = useUser()
  // Opened from the profile's gear, the back row returns there (the web's "‹ Profile").
  const { from } = useLocalSearchParams<{ from?: string }>()
  const { ready } = useAppPreferences()
  const still = useMotionReduced()
  // Opens where it was left (it is built afresh, ahead, each time it closes).
  const kept = useKeptScroll(`settings:${user.id}`)

  return (
    <Screen title="Settings" backLabel={from === "profile" ? "Profile" : "Overview"} scroll={false}>
      {/* The screen scrolls itself so the keyboard never covers the Garmin key field. */}
      <ScrollView
        {...kept}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        {/* Held for the instant the stored preferences take to load, so Reduce motion is known before anything moves. */}
        {ready ? (
          <View key={user.id} style={styles.sections}>
            <SectionCard index={1} still={still}>
              <WorkCycleSettings />
              {/* Below the fold: built a frame after the schedule. */}
              <Defer>
                <HudDivider />
                <VacationModeSettings />
              </Defer>
            </SectionCard>

            {/* The rest is built a frame apart while the screen slides in (building it all at once held the push back). */}
            <Defer>
              <SectionCard index={2} still={still}>
                <SectionHeading
                  icon={LayoutGrid}
                  title="Your hub"
                  description="Choose which areas your hub shows and put them in your order. Saved per profile on this device."
                />
                <HudDivider />
                <HubLayoutSettings />
              </SectionCard>
            </Defer>

            <Defer>
              <SectionCard index={3} still={still}>
                <SectionHeading
                  icon={Sparkles}
                  title="App experience"
                  description="How the app feels on this device. Saved per profile."
                />
                <HudDivider />
                <AppPreferencesSettings />
              </SectionCard>
            </Defer>

            <Defer>
              <SectionCard index={4} still={still}>
                <SectionHeading
                  icon={PlugZap}
                  title="Connections"
                  description="Sync steps, sleep, heart rate and workouts from your health apps and devices."
                />
                <HudDivider />
                <View style={styles.connections}>
                  <GoogleHealthSettings />
                  <Hairline />
                  <GarminSettings />
                  <Hairline />
                  <StravaSettings />
                  <Hairline />
                  <WhoopSettings />
                </View>
              </SectionCard>
            </Defer>

            <Defer>
              <SectionCard index={5} still={still}>
                <SectionHeading
                  icon={BellRing}
                  title="Alerts"
                  description="Choose which reminders and notifications THEGRID can send."
                />
                <HudDivider />
                <AlertsSettings />
              </SectionCard>
            </Defer>

            <Defer>
              <SectionCard index={6} still={still}>
                <SectionHeading
                  icon={KeyRound}
                  title="Agent access"
                  description="Give a trusted agent access to read and log food, workouts, and other tracking data for your profile."
                />
                <HudDivider />
                <AgentAccessSettings />
              </SectionCard>
            </Defer>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  )
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: SCREEN_GUTTER, paddingTop: sp(4), paddingBottom: sp(16) },
  sections: { gap: sp(6) },
  connections: { gap: sp(4) },
})
