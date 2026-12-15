/**
 * App settings: how THEGRID behaves, not what you're training for (training plan, goals
 * and targets live on the profile). Port of src/components/hub/SettingsPanel.tsx: the same
 * six sections in the same order. One app-only section, Your hub, sits second.
 *
 * As on the web it takes over the hub rather than being a screen of its own: the hub
 * shows it in place of the profile, under its floating header (see HubScreen and
 * features/hub/hubView), the way the profile replaces the feed. It arrives from the top
 * down on its own timeline (features/profile/cascade): its card first, the cog flown
 * into it from the header's circle (features/hub/Flight), then its sections, row by row.
 * It is built ahead, out of sight, and kept, so it opens where it was left.
 */
import { BellRing, KeyRound, LayoutGrid, PlugZap, Settings, Sparkles, UserRound } from "lucide-react-native"
import { useEffect } from "react"
import { StyleSheet, View } from "react-native"
import Animated, { useAnimatedScrollHandler, type SharedValue } from "react-native-reanimated"

import { AccountSettings } from "~/features/auth/AccountSettings"
import { AppleHealthSettings } from "~/features/health/AppleHealthSettings"
import { Landed } from "~/features/hub/Flight"
import { CardWash, PHOTO_SPOT, VIEW_TOP, cardStyles } from "~/features/hub/viewCard"
import { CASCADE, Cascade, ViewCascade } from "~/features/profile/cascade"
import { leading, text } from "~/features/profile/ui"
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
import { useAuthFlags } from "~/session/AuthConfig"
import { useUser } from "~/session/SessionContext"
import { alpha, colors, sp } from "~/theme"
import { ArrivalProvider, Defer } from "~/ui/Defer"
import { SCREEN_GUTTER } from "~/ui/Screen"
import { T, kellySlab } from "~/ui/Text"
import { useMotionReduced } from "~/ui/motion"

/**
 * Settings as the hub shows it. `topInset` is the height of the hub's floating header (the content
 * starts below it and scrolls up under it); `scrollY` receives the scroll offset, for the header's frost
 * and the cog's flight; `reveal` is Settings' timeline, 0 (the profile) to 1; `arrivedAt` is when it was
 * first shown (null until then: its late parts are built only while the app is idle).
 */
export function SettingsView({
  topInset,
  scrollY,
  reveal,
  arrivedAt,
}: {
  topInset: number
  scrollY: SharedValue<number>
  reveal: SharedValue<number>
  arrivedAt: number | null
}) {
  const user = useUser()
  return (
    <ArrivalProvider value={arrivedAt}>
      <ViewCascade reveal={reveal}>
        {/* Another profile signed in starts at the top. */}
        <SettingsContent key={user.id} topInset={topInset} scrollY={scrollY} reveal={reveal} />
      </ViewCascade>
    </ArrivalProvider>
  )
}

function SettingsContent({
  topInset,
  scrollY,
  reveal,
}: {
  topInset: number
  scrollY: SharedValue<number>
  reveal: SharedValue<number>
}) {
  const { ready } = useAppPreferences()
  const still = useMotionReduced()
  // Account sign-in is rolling out: its section shows only once the server turns accounts on.
  const { accountLogin } = useAuthFlags()

  useEffect(() => {
    scrollY.set(0)
  }, [scrollY])
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y)
    },
  })

  return (
    // It scrolls itself so the keyboard never covers the Garmin key field.
    <Animated.ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={[styles.content, { paddingTop: topInset + VIEW_TOP }]}
      scrollIndicatorInsets={{ top: topInset }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets
    >
      <Cascade at={CASCADE.card}>
        <SettingsCard reveal={reveal} />
      </Cascade>

      {/* Held for the instant the stored preferences take to load, so Reduce motion is known before anything moves. */}
      {ready ? (
        <View style={styles.sections}>
          <SectionCard index={1} still={still}>
            <WorkCycleSettings />
            {/* Below the fold: built a frame after the schedule. */}
            <Defer>
              <HudDivider />
              <VacationModeSettings />
            </Defer>
          </SectionCard>

          {/* The rest is built a part at a time: while the app is idle when built ahead, else a frame apart. */}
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
                <AppleHealthSettings />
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

          {accountLogin ? (
            <Defer>
              <SectionCard index={7} still={still}>
                <SectionHeading
                  icon={UserRound}
                  title="Account"
                  description="How you sign in to THEGRID, and leaving it."
                />
                <HudDivider />
                <AccountSettings />
              </SectionCard>
            </Defer>
          ) : null}
        </View>
      ) : null}
    </Animated.ScrollView>
  )
}

/** Settings' card: the cog, flown in from the header's circle, where the profile's photo sits, and the title. */
function SettingsCard({ reveal }: { reveal: SharedValue<number> }) {
  return (
    <View style={cardStyles.card}>
      <CardWash accent={colors.primary} strength={0.14} />
      <View style={cardStyles.top}>
        {/* The cog is the header's, flown here: it shows once the flight has landed. */}
        <Landed reveal={reveal}>
          <SettingsCog />
        </Landed>
        <View style={styles.cardText}>
          <T size={text["2xl"]} accessibilityRole="header" style={styles.title}>
            Settings
          </T>
          <T size={text.sm} c={colors.mutedForeground} style={styles.subtitle}>
            How THEGRID behaves. Your plan and targets live on your profile.
          </T>
        </View>
      </View>
    </View>
  )
}

/** The cog as Settings' card draws it, at the profile photo's size: the header's gear, grown and lit. */
export function SettingsCog() {
  return (
    <View style={styles.cog}>
      <Settings size={COG_ICON} color={colors.foreground} strokeWidth={1.9} />
    </View>
  )
}

const COG_ICON = sp(6.5)

const styles = StyleSheet.create({
  content: { paddingHorizontal: SCREEN_GUTTER, paddingBottom: sp(16), gap: sp(6) },
  sections: { gap: sp(6) },
  connections: { gap: sp(4) },
  cardText: { flex: 1, minWidth: 0 },
  title: { fontFamily: kellySlab, letterSpacing: 0, lineHeight: leading.tight(text["2xl"]) },
  subtitle: { marginTop: sp(1), lineHeight: leading.snug(text.sm) },
  cog: {
    width: PHOTO_SPOT.size,
    height: PHOTO_SPOT.size,
    borderRadius: 9999,
    borderWidth: 1.5,
    borderColor: alpha(colors.primary, 0.55),
    backgroundColor: "#12161b",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: `0 0 16px ${alpha(colors.primary, 0.2)}`,
  },
})
