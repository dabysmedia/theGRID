/** Settings shares the Hub header and gear flight. Forms mount on first use
 * and stay mounted so filtering or closing a group preserves unfinished edits. */
import {
  BellRing, CalendarDays, ChevronDown, ChevronRight, Dumbbell, KeyRound, LayoutGrid,
  ListChecks, Palmtree, PlugZap, Search, Settings, SlidersHorizontal, Target, UserRound, X,
  type LucideIcon,
} from "lucide-react-native"
import { useEffect, useState, type ReactNode } from "react"
import { Keyboard, StyleSheet, View } from "react-native"
import Animated, { useAnimatedScrollHandler, type SharedValue } from "react-native-reanimated"

import { TRAINING_SPLIT_DEFINITIONS, normalizeTrainingSplit } from "@/lib/workouts/training-split"
import { TRAINING_STYLE_DEFINITIONS, normalizeTrainingStyle } from "@/lib/workouts/training-style"

import { useApi } from "~/data/query"
import { glassControl, inset, LIME_INK, panel } from "~/features/hub/glass"
import { useHubLayout } from "~/features/hub/layout/hubLayout"
import { openPlanSetup } from "~/features/onboarding/store"
import { TrackingTargetSettings } from "~/features/profile/TargetSettings"
import { TrainingSplitSettings, TrainingStyleSettings } from "~/features/profile/TrainingSettings"
import { VACATION_PATH, VacationModeSettings, vacationSummary, type VacationState } from "~/features/settings/VacationModeSettings"
import { AccountSettings } from "~/features/auth/AccountSettings"
import { AppleHealthSettings } from "~/features/health/AppleHealthSettings"
import { Landed } from "~/features/hub/Flight"
import { PlanModeSettings } from "~/features/inbox/InboxTray"
import { CardWash, PHOTO_SPOT, VIEW_TOP, cardStyles } from "~/features/hub/viewCard"
import { CASCADE, Cascade, ViewCascade } from "~/features/profile/cascade"
import { AccountFooter } from "~/features/profile/AccountFooter"
import { Input } from "~/features/profile/ui"
import { AgentAccessSettings } from "~/features/settings/AgentAccessSettings"
import { AlertsSettings } from "~/features/settings/AlertsSettings"
import { AppPreferencesSettings } from "~/features/settings/AppPreferencesSettings"
import { useAppPreferences } from "~/features/settings/appPreferences"
import { GoogleHealthSettings, StravaSettings, WhoopSettings } from "~/features/settings/Connections"
import { GarminSettings } from "~/features/settings/GarminSettings"
import { HubLayoutSettings } from "~/features/settings/HubLayoutSettings"
import { Hairline, HudDivider, SectionCard } from "~/features/settings/parts"
import { WorkCycleSettings } from "~/features/settings/WorkCycleSettings"
import { useAuthFlags } from "~/session/AuthConfig"
import { useUser } from "~/session/SessionContext"
import { colors, radius, sp, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { ArrivalProvider } from "~/ui/Defer"
import { Press } from "~/ui/Press"
import { SCREEN_GUTTER } from "~/ui/Screen"
import { T } from "~/ui/Text"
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
  const { accountLogin, legacyPinLogin } = useAuthFlags()

  const user = useUser()
  const { layout, visible } = useHubLayout()
  const [query, setQuery] = useState("")
  const split = TRAINING_SPLIT_DEFINITIONS[normalizeTrainingSplit(user.trainingSplit)]
  const style = TRAINING_STYLE_DEFINITIONS[normalizeTrainingStyle(user.trainingStyle)]
  const vacation = vacationSummary(useApi<VacationState>(VACATION_PATH).data)

  useEffect(() => {
    scrollY.set(0)
  }, [scrollY])
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y)
    },
  })

  const sections: SettingGroup[] = [
    {
      title: "Training & goals", color: LIME_INK,
      items: [
        { title: "Plan setup", icon: ListChecks, summary: "Phase, calories, macros and training", action: openPlanSetup },
        { title: "Training plan", icon: Dumbbell, summary: split.label + " · " + style.label,
          keywords: "workout split style", body: <><TrainingSplitSettings /><HudDivider /><TrainingStyleSettings /></> },
        { title: "Goals & targets", icon: Target, summary: "Nutrition, activity, sleep and weight",
          keywords: "protein steps cardio water calories macros privacy", body: <TrackingTargetSettings /> },
        { title: "Schedule & planning", icon: CalendarDays,
          summary: user.workCycleEnabled ? "8-day rotation" : "Standard week",
          keywords: "work shifts weekly training sessions guide", body: <><WorkCycleSettings /><HudDivider /><PlanModeSettings /></> },
        { title: "Vacation mode", icon: Palmtree, summary: vacation, body: <VacationModeSettings heading={false} /> },
      ],
    },
    {
      title: "App & devices", color: "#76decd",
      items: [
        { title: "Your Hub", icon: LayoutGrid, summary: visible.length + " of " + layout.order.length + " areas showing",
          keywords: "order hide arrange layout", body: <HubLayoutSettings /> },
        { title: "App experience", icon: SlidersHorizontal, summary: "Motion, haptics and display",
          keywords: "vibration keep awake refresh", body: <AppPreferencesSettings /> },
        { title: "Connections", icon: PlugZap, summary: "Health apps and wearables",
          keywords: "Apple Health Google Garmin Strava Whoop sync",
          body: <>
            <AppleHealthSettings />
            <GoogleHealthSettings />
            <Hairline />
            <GarminSettings />
            <Hairline />
            <StravaSettings />
            <Hairline />
            <WhoopSettings />
          </> },
        { title: "Alerts", icon: BellRing, summary: "Reminders and notifications", body: <AlertsSettings /> },
      ],
    },
    {
      title: "Privacy & access", color: "#b5bffd",
      items: [
        ...(accountLogin ? [{
          title: "Account", icon: UserRound, summary: "Sign-in, security and account deletion",
          keywords: "email password delete sign out", body: <AccountSettings />,
        }] : []),
        { title: "Agent access", icon: KeyRound, summary: "Manage access to your tracking data",
          keywords: "token api key", body: <AgentAccessSettings /> },
      ],
    },
  ]
  const needle = query.trim().toLowerCase()
  const matches = (group: SettingGroup, item: Setting) =>
    [group.title, item.title, item.summary, item.keywords].join(" ").toLowerCase().includes(needle)
  const showSession = ["account", "sign out", legacyPinLogin && "switch profile", !accountLogin && "delete account"].some(
    (label) => label && label.includes(needle),
  )
  const found = showSession || sections.some((group) => group.items.some((item) => matches(group, item)))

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
        <View style={[cardStyles.card, styles.hero]}>
          <CardWash accent={LIME_INK} strength={0.11} />
          <View style={cardStyles.top}>
            <Landed reveal={reveal}><SettingsCog /></Landed>
            <View style={styles.cardText}>
              <T size={25} w="bold" c="#f6f8fa" accessibilityRole="header" style={styles.title}>Settings</T>
              <T size={13} numberOfLines={1} c="#b0bbc4">{user.name}</T>
            </View>
          </View>
          <View style={styles.search}>
            <Search size={17} color="#a5afbb" />
            <Input
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Search settings"
              placeholderTextColor="#909ba7"
              accessibilityLabel="Search settings"
              returnKeyType="search"
              style={styles.input}
            />
            {!!query && (
              <Press onPress={() => setQuery("")} hitSlop={10} accessibilityLabel="Clear search">
                <X size={17} color={colors.foreground} />
              </Press>
            )}
          </View>
        </View>
      </Cascade>

      {ready && sections.map((group, index) => {
        const first = group.items.findIndex((item) => matches(group, item))
        return (
          <View key={group.title} style={first < 0 && styles.hidden}>
            <SectionCard index={index + 1} still={still}>
              <CardWash accent={group.color} strength={0.055} />
              <T style={styles.eyebrow} w="semibold" c={group.color} accessibilityRole="header">{group.title}</T>
              {group.items.map((item, i) => (
                <View key={item.title} style={!matches(group, item) && styles.hidden}>
                  <SettingRow item={item} color={group.color} first={i === first} />
                </View>
              ))}
            </SectionCard>
          </View>
        )
      })}
      {ready && (
        <Cascade at={0.5} style={!showSession && styles.hidden}><AccountFooter /></Cascade>
      )}
      {ready && !found && (
        <View style={styles.empty}>
          <T w="semibold">No matching settings</T>
          <Press hitSlop={10} onPress={() => setQuery("")}><T c={LIME_INK}>Show all settings</T></Press>
        </View>
      )}
    </Animated.ScrollView>
  )
}

type Setting = {
  title: string
  icon: LucideIcon
  summary: string
  keywords?: string
} & ({ body: ReactNode; action?: never } | { action: () => void; body?: never })

type SettingGroup = { title: string; color: string; items: Setting[] }

function SettingRow({ item, color, first }: { item: Setting; color: string; first: boolean }) {
  const [open, setOpen] = useState(false)
  const Icon = item.icon
  const Arrow = item.action ? ChevronRight : ChevronDown
  return (
    <View>
      {!first && <View style={styles.divider} />}
      <Press
        onPress={() => {
          Keyboard.dismiss()
          if (item.action) item.action()
          else setOpen(!open)
        }}
        accessibilityLabel={item.title + ". " + item.summary}
        accessibilityState={item.action ? undefined : { expanded: open }}
        style={styles.row}
        pressedScale={0.99}
      >
        <View style={[styles.icon, open && glassControl(color)]}>
          <Icon size={18} color={open ? color : "#c4cfd8"} strokeWidth={1.8} />
        </View>
        <View style={styles.cardText}>
          <T size={15} w="semibold" c={open ? color : "#edf2f6"} style={styles.rowTitle}>{item.title}</T>
          <T size={12} c="#a0acb7" numberOfLines={2}>{item.summary}</T>
        </View>
        <Arrow size={17} color={open ? color : "#8f9ca8"} style={open ? styles.up : undefined} />
      </Press>
      {!item.action && (
        <Collapse open={open} lazy>
          <View style={styles.body}>{item.body}</View>
        </Collapse>
      )}
    </View>
  )
}

/** The cog as Settings' card draws it, at the profile photo's size: the header's gear, grown and lit. */
export function SettingsCog() {
  return (
    <View style={styles.cog}>
      <Settings size={COG_ICON} color={LIME_INK} strokeWidth={1.9} />
    </View>
  )
}

const COG_ICON = sp(6.5)

const styles = StyleSheet.create({
  content: { paddingHorizontal: SCREEN_GUTTER, paddingBottom: sp(16), gap: 17 },
  hero: { ...panel, backgroundColor: "transparent", gap: 16 },
  cardText: { flex: 1, minWidth: 0, alignSelf: "center" },
  title: { letterSpacing: -1, lineHeight: 31 },
  cog: {
    ...glassControl(LIME_INK), width: PHOTO_SPOT.size, height: PHOTO_SPOT.size,
    borderRadius: 9999, alignItems: "center", justifyContent: "center",
  },
  search: { ...inset, borderWidth: 1, borderColor: white(0.095), borderRadius: 14, paddingHorizontal: 14, flexDirection: "row", alignItems: "center" },
  input: { flex: 1, fontSize: 14, minHeight: 44, backgroundColor: "transparent", borderWidth: 0 },
  eyebrow: { fontSize: 10, lineHeight: 15, letterSpacing: 1.5, textTransform: "uppercase", paddingTop: 16, paddingBottom: 3 },
  row: { minHeight: 70, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  icon: { width: 37, height: 37, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: white(0.04), borderWidth: 1, borderColor: white(0.08) },
  rowTitle: { letterSpacing: -0.3 },
  up: { transform: [{ rotate: "180deg" }] },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: white(0.13), marginLeft: 49 },
  body: { gap: sp(4), paddingVertical: 16, borderTopWidth: 1, borderTopColor: white(0.07) },
  hidden: { display: "none" },
  empty: { padding: 22, gap: 10, alignItems: "center" },
})
