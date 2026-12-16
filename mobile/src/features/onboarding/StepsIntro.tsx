/**
 * The welcome and the health-data step. Port of
 * src/components/onboarding/StepsIntro.tsx.
 *
 * Connecting uses the app's own flows (features/settings/Connections.tsx and
 * GarminSettings.tsx): Google Health asks the server for its sign-in address and
 * opens it in the in-app browser, which keeps the wizard on screen underneath;
 * Garmin takes a personal API key, then a first sync.
 */
import * as WebBrowser from "expo-web-browser"
import { Activity, ChevronRight, Dumbbell, Flame, HeartPulse, Watch, type LucideIcon } from "lucide-react-native"
import { useState, type ReactNode } from "react"
import { ActivityIndicator, StyleSheet, TextInput, View, useWindowDimensions } from "react-native"
import Animated from "react-native-reanimated"

import { ApiError } from "~/api/client"
import { useLogSaved } from "~/data/query"
import { AREA_COLOR } from "~/features/onboarding/areas"
import { glassControl, panel } from "~/features/hub/glass"
import { PlanTerrain } from "./PlanTerrain"
import { areaCard, Chip, StepHeading, relaxed, rise, useArea, usePop, useWizard } from "./parts"
import { request, serverError } from "~/features/settings/api"
import { colors, mutedFg, px, radius, rem, sp, tint, wash, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"

/* ─── welcome ────────────────────────────────────────────── */

export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] || ""
}

export function WelcomeStep() {
  const { prefill, mode } = useWizard()
  const firstName = firstNameOf(prefill.name)
  const { googleHealth, garmin, others } = prefill.wearables
  const source = googleHealth.connected ? "Google Health" : garmin.connected ? "Garmin" : others[0]
  const saved = mode !== "first"
  const period = prefill.workCycleEnabled ? "rotation" : "week"
  const { height, width } = useWindowDimensions()
  const compact = height < 775
  const headlineSize = Math.min(compact ? 42 : 60, width * 0.135)
  const rows = [
    { icon: Watch, label: "Health data", color: AREA_COLOR.move, value: source ?? "Optional" },
    { icon: Flame, label: "Nutrition", color: AREA_COLOR.food,
      value: saved && prefill.targets.calories ? `${prefill.targets.calories.toLocaleString("en-US")} cal / day` : "Calories & macros" },
    { icon: Dumbbell, label: "Training", color: AREA_COLOR.accent,
      value: saved && prefill.returning ? `${prefill.trainingDays} days / ${period}` : "Goal & schedule" },
  ]
  return (
    <View style={[styles.centeredStep, compact && { paddingVertical: 16 }]}>
      <Animated.View entering={rise(0)}>
        <T v="hudTitle" size={11} c="#c6d0d7">
          {saved ? "Welcome back" : "Welcome"}{firstName ? `, ${firstName}` : ""}
        </T>
        <T size={headlineSize} w="bold" maxFontSizeMultiplier={1.08} c="#f6f8fa"
          style={[styles.display, { lineHeight: headlineSize * 1.04 }]} accessibilityRole="header">
          {saved ? "Refine" : "One day."}{"\n"}
          <T size={headlineSize} w="bold" c={AREA_COLOR.accent}
            style={[styles.display, { lineHeight: headlineSize * 1.04 }]}>
            {saved ? "your plan." : "One grade."}
          </T>
        </T>
        <T size={16} c="#b4bdc6" style={styles.body}>
          {saved ? "Start with your current targets and adjust them to fit your routine."
            : "Set your nutrition and training targets in about two minutes."}
        </T>
      </Animated.View>
      <Animated.View entering={rise(1)}>
        <PlanTerrain height={compact ? 88 : Math.min(196, height * 0.19)} />
      </Animated.View>
      <Animated.View entering={rise(2)} style={[areaCard(AREA_COLOR.accent), styles.overview]}>
        {rows.map(({ icon: Icon, label, color, value }, i) => (
          <View key={label} style={[styles.overviewRow, compact && { minHeight: 50, paddingVertical: 6 }, i > 0 && styles.divider]}>
            <View style={[styles.overviewIcon, glassControl(color)]}>
              <Icon size={18} color={color} strokeWidth={1.9} />
            </View>
            <T size={15} w="semibold">{label}</T>
            <T size={13} c="#acb5bf" style={styles.overviewValue}>{value}</T>
          </View>
        ))}
      </Animated.View>
      <Animated.View entering={rise(3)}>
        <T size={12} c="#97a2ae" style={[styles.caption, compact && { marginTop: 9 }]}>You can revisit Plan Setup in Settings.</T>
      </Animated.View>
    </View>
  )
}

/* ─── devices ────────────────────────────────────────────── */

const GARMIN_KEY_URL = "https://connect.garmin.com/app/settings/personalApiToken"

type Notice = { kind: "ok" | "err"; text: string }

type SourceRowProps = {
  icon: LucideIcon
  tint: string
  name: string
  devices: string
  index: number
  state: "connected" | "available" | "blocked" | "soon" | "unavailable"
  /** Shown under the name when connected. */
  connectedNote?: string
  busy?: boolean
  onConnect?: () => void
  /** Set while the row's own form is open: the pill then closes it. */
  open?: boolean
  children?: ReactNode
}

/** "Live", popping in when a source connects. */
function LiveChip() {
  const pop = usePop(0)
  return (
    <Animated.View style={pop}>
      <Chip dot>Live</Chip>
    </Animated.View>
  )
}

function SourceRow({ icon: Icon, tint: tone, name, devices, index, state, connectedNote, busy, onConnect, open, children }: SourceRowProps) {
  const { color } = useArea()
  const connected = state === "connected"
  const dim = state === "soon" || state === "blocked" || state === "unavailable"
  return (
    <Animated.View
      entering={rise(index)}
      style={[
        styles.source,
        connected && areaCard(color, true),
        state === "soon" && styles.sourceSoon,
      ]}
    >
      <View style={styles.sourceRow}>
        <View style={[styles.sourceTile, glassControl(tone), dim && styles.dimTile]}>
          <Icon size={rem(1)} color={tone} strokeWidth={1.75} />
        </View>
        <View style={[styles.sourceText, dim && styles.dimText]}>
          <T v="sm" w="semibold" style={styles.sourceName}>
            {name}
          </T>
          {(connected && connectedNote) || devices ? (
            <T v="xs" c={colors.mutedForeground} style={styles.sourceDevices}>
              {connected && connectedNote ? connectedNote : devices}
            </T>
          ) : null}
        </View>
        {state === "connected" ? (
          <LiveChip />
        ) : state === "available" ? (
          <Press
            onPress={() => {
              haptic("select")
              onConnect?.()
            }}
            feedback={false}
            pressedScale={0.96}
            disabled={busy}
            accessibilityLabel={open ? `Cancel ${name}` : `Connect ${name}`}
            accessibilityState={{ expanded: open, busy }}
            style={[styles.pill, glassControl(color, true)]}
          >
            {busy ? (
              <ActivityIndicator size="small" color={tint(color, 68)} />
            ) : (
              <>
                <T v="xs" w="semibold" c={tint(color, 68)}>
                  {open ? "Cancel" : "Connect"}
                </T>
                {open ? <View style={styles.pillSpacer} /> : <ChevronRight size={sp(3.5)} color={tint(color, 68)} strokeWidth={2} />}
              </>
            )}
          </Press>
        ) : state === "soon" ? (
          <Chip tone="quiet">Coming soon</Chip>
        ) : state === "unavailable" ? (
          <Chip tone="quiet">Unavailable</Chip>
        ) : null}
      </View>
      {children}
    </Animated.View>
  )
}

export function DevicesStep() {
  const { prefill, reloadPrefill, persistNow, resumed } = useWizard()
  const { color, ink } = useArea()
  const logSaved = useLogSaved()
  const { googleHealth, garmin, others } = prefill.wearables

  const [busy, setBusy] = useState<"google" | "garmin" | null>(null)
  const [garminOpen, setGarminOpen] = useState(false)
  const [key, setKey] = useState("")
  const [error, setError] = useState<{ source: "google" | "garmin"; text: string } | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  // One wearable feeds a profile, so the same night or step never counts twice.
  const linked = googleHealth.connected ? "Google Health" : garmin.connected ? "Garmin" : (others[0] ?? null)
  const anyConnected = linked != null

  const unreachable = (caught: unknown) =>
    caught instanceof ApiError && caught.message ? caught.message : "Could not reach the server. Try again."

  async function connectGoogle() {
    if (busy) return
    setBusy("google")
    setError(null)
    try {
      const reply = await request<{ url: string }>("GET", "/api/google-health/connect")
      if (!reply.ok || !reply.data.url) {
        setError({ source: "google", text: serverError(reply, "Could not start Google sign-in.") })
        haptic("error")
        return
      }
      // The sign-in opens over the wizard; if iOS closes the app meanwhile, it reopens here.
      persistNow()
      const browser = await WebBrowser.openBrowserAsync(reply.data.url)
      resumed()
      const status = await request<{ connected: boolean; lastSyncAt: string | null }>("GET", "/api/google-health/status")
      if (status.ok && status.data.connected) {
        setNotice({
          kind: "ok",
          text: status.data.lastSyncAt
            ? "Google Health connected. Your steps, sleep and vitals are in."
            : "Google Health connected. The first sync is still catching up.",
        })
        haptic("success")
        void logSaved()
        await reloadPrefill()
      } else if (browser.type !== "opened") {
        // The browser keeps its own session, so the server may have asked to unlock the profile there first.
        setError({
          source: "google",
          text: "Not connected yet. If the browser asked you to sign in, unlock this profile there, then tap Connect again.",
        })
      }
    } catch (caught) {
      setError({ source: "google", text: unreachable(caught) })
      haptic("error")
    } finally {
      setBusy(null)
    }
  }

  async function connectGarmin() {
    if (busy) return
    const trimmed = key.trim()
    if (!trimmed) {
      setError({ source: "garmin", text: "Enter a Garmin Personal API key." })
      return
    }
    setBusy("garmin")
    setError(null)
    try {
      const reply = await request("POST", "/api/garmin", { key: trimmed })
      if (!reply.ok) throw new Error(serverError(reply, "Garmin did not accept that key."))
      // First sync is best effort: the connection stands even if Garmin is slow.
      await request("POST", "/api/garmin", { action: "sync" }).catch(() => null)
      setKey("")
      setGarminOpen(false)
      setNotice({ kind: "ok", text: "Garmin connected. Your last week is syncing in." })
      haptic("success")
      void logSaved()
      await reloadPrefill()
    } catch (caught) {
      setError({ source: "garmin", text: caught instanceof Error ? caught.message : "Garmin connection failed." })
      haptic("error")
    } finally {
      setBusy(null)
    }
  }

  return (
    <View style={styles.step}>
      <StepHeading step="devices" title="Connect a device">
        Sync steps, sleep and heart rate from one source. You can also log by hand.
      </StepHeading>

      {notice ? (
        <Animated.View
          entering={rise(2)}
          accessibilityRole="alert"
          style={[
            styles.notice,
            notice.kind === "ok"
              ? { borderColor: wash(color, 26), backgroundColor: wash(color, 9) }
              : { borderColor: wash(colors.destructive, 25), backgroundColor: wash(colors.destructive, 10) },
          ]}
        >
          <T v="xs" c={notice.kind === "ok" ? ink : colors.destructive} style={styles.snug}>
            {notice.text}
          </T>
        </Animated.View>
      ) : null}

      <Animated.View entering={rise(2)}>
        <T v="hudLabel" size={11} style={styles.listLabel}>
          Available connections
        </T>
      </Animated.View>
      <View style={styles.list}>
        <SourceRow
          icon={Activity}
          tint="#2dd4bf"
          name="Google Health"
          devices="Fitbit, Pixel Watch"
          index={3}
          state={
            googleHealth.connected ? "connected" : !googleHealth.configured ? "unavailable" : anyConnected ? "blocked" : "available"
          }
          connectedNote={googleHealth.account ?? "Syncing every 15 minutes"}
          busy={busy === "google"}
          onConnect={() => void connectGoogle()}
        >
          {error?.source === "google" ? (
            <T v="xs" c={colors.destructive} accessibilityRole="alert" style={styles.rowError}>
              {error.text}
            </T>
          ) : null}
        </SourceRow>

        <SourceRow
          icon={Watch}
          tint="#60a5fa"
          name="Garmin Connect"
          devices="Garmin watches"
          index={4}
          state={garmin.connected ? "connected" : anyConnected ? "blocked" : "available"}
          connectedNote="Syncing activity, sleep and weigh-ins"
          busy={busy === "garmin"}
          open={garminOpen}
          onConnect={() => {
            setGarminOpen((value) => !value)
            if (error?.source === "garmin") setError(null)
          }}
        >
          <Collapse open={garminOpen && !garmin.connected} duration={380}>
            <View style={styles.form}>
              <T v="xs" w="medium" c={colors.mutedForeground}>
                Personal API key
              </T>
              <TextInput
                accessibilityLabel="Personal API key"
                value={key}
                onChangeText={setKey}
                editable={busy !== "garmin" && garminOpen}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                textContentType="none"
                returnKeyType="go"
                onSubmitEditing={() => void connectGarmin()}
                placeholder="Paste your key"
                placeholderTextColor={mutedFg(0.6)}
                selectionColor={color}
                keyboardAppearance="dark"
                style={styles.input}
              />
              <View style={styles.formActions}>
                <Press
                  onPress={() => void WebBrowser.openBrowserAsync(GARMIN_KEY_URL)}
                  accessibilityRole="link"
                  hitSlop={10}
                  pressedOpacity={0.6}
                  pressedScale={1}
                >
                  <T v="xs" w="medium" c={ink}>
                    Get a key from Garmin
                  </T>
                </Press>
                <Button
                  variant="outline"
                  size="sm"
                  onPress={() => void connectGarmin()}
                  loading={busy === "garmin"}
                  disabled={!garminOpen}
                >
                  {busy === "garmin" ? "Connecting" : "Connect Garmin"}
                </Button>
              </View>
              {error?.source === "garmin" ? (
                <T v="xs" c={colors.destructive} accessibilityRole="alert">
                  {error.text}
                </T>
              ) : null}
            </View>
          </Collapse>
        </SourceRow>

        <SourceRow icon={HeartPulse} tint="#fb7185" name="Apple Health" devices="Apple Watch, iPhone" index={5} state="soon" />

        {others.map((name, index) => (
          <SourceRow
            key={name}
            icon={Activity}
            tint="#94a3b8"
            name={name}
            devices=""
            index={6 + index}
            state="connected"
            connectedNote="Already syncing to this profile"
          />
        ))}
      </View>

      <Animated.View entering={rise(7)}>
        <T v="xs" c="#a6afb9" style={styles.footnote}>
          {anyConnected
            ? `${linked} is feeding this profile. One source keeps your activity from counting twice.`
            : "You can connect a device later in Settings."}
        </T>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { paddingTop: 16, paddingBottom: 28 },
  centeredStep: { flexGrow: 1, justifyContent: "center", paddingVertical: 24 },
  display: { marginTop: 13, letterSpacing: -2.4 },
  body: { marginTop: 14, lineHeight: 23, maxWidth: 337, letterSpacing: -0.2 },
  overview: { marginTop: -14, paddingHorizontal: 16, paddingVertical: 4 },
  overviewIcon: { height: 35, width: 35, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  overviewRow: { flexDirection: "row", alignItems: "center", gap: 11, minHeight: 63, paddingVertical: 10 },
  overviewValue: { flexShrink: 1, marginLeft: "auto", textAlign: "right" },
  divider: { borderTopWidth: 1, borderTopColor: white(0.08) },
  caption: { marginTop: 16, textAlign: "center" },
  notice: { marginBottom: sp(3), borderRadius: radius.xl, borderWidth: 1, paddingHorizontal: sp(3), paddingVertical: sp(2) },
  snug: { lineHeight: rem(0.75) * 1.375 },
  listLabel: { marginBottom: sp(2), paddingHorizontal: sp(0.5) },
  list: { gap: sp(2) },
  source: { ...panel, overflow: "hidden", borderRadius: 21 },
  sourceSoon: { opacity: 0.8 },
  sourceRow: { flexDirection: "row", alignItems: "center", gap: sp(3), padding: sp(3.5) },
  sourceTile: { width: sp(10), height: sp(10), alignItems: "center", justifyContent: "center", borderRadius: radius.xl, borderWidth: 1 },
  dimTile: { opacity: 0.45 },
  sourceText: { flex: 1, minWidth: 0 },
  dimText: { opacity: 0.6 },
  sourceName: { lineHeight: rem(0.875) * 1.25 },
  sourceDevices: { marginTop: sp(1), lineHeight: rem(0.75) * 1.375 },
  pill: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1),
    borderRadius: radius.xl,
    borderWidth: 1,
    paddingLeft: rem(0.75),
    paddingRight: rem(0.5),
  },
  pillSpacer: { width: sp(1) },
  rowError: { paddingHorizontal: sp(3.5), paddingBottom: sp(3) },
  form: { gap: sp(1.5), borderTopWidth: 1, borderTopColor: white(0.07), paddingHorizontal: sp(3.5), paddingTop: sp(3), paddingBottom: sp(3.5) },
  input: {
    minHeight: 46,
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: rem(1),
  },
  formActions: { flexWrap: "wrap", marginTop: sp(1.5), flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  footnote: { marginTop: sp(4), paddingHorizontal: sp(0.5), lineHeight: relaxed(rem(0.75)) },
})
