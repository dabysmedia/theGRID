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
import { ActivityIndicator, StyleSheet, TextInput, View } from "react-native"
import Animated from "react-native-reanimated"

import { ApiError } from "~/api/client"
import { useLogSaved } from "~/data/query"
import { AREA_COLOR } from "~/features/onboarding/areas"
import {
  CardHeading,
  Chip,
  InstrumentRing,
  Reading,
  StepHeading,
  display,
  heroCard,
  relaxed,
  rise,
  useArea,
  usePop,
  useRingSize,
  useWizard,
} from "~/features/onboarding/parts"
import { request, serverError } from "~/features/settings/api"
import { colors, mutedFg, px, radius, rem, sp, tint, wash, white } from "~/theme"
import { Button } from "~/ui/Button"
import { Collapse } from "~/ui/Collapse"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"

/* ─── welcome ────────────────────────────────────────────── */

/** 2342 → "2.3k", the way the hub's calorie ring writes its goal. */
function compactCalories(value: number): string {
  return value >= 1000 ? `${(value / 1000).toFixed(1)}k` : String(Math.round(value))
}

export function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] || ""
}

export function WelcomeStep() {
  const { prefill, mode } = useWizard()
  const { color } = useArea()
  const ringSize = useRingSize()
  const firstName = firstNameOf(prefill.name) || "there"
  const { googleHealth, garmin, others } = prefill.wearables
  const synced = googleHealth.connected || garmin.connected || others.length > 0
  const savedCalories = prefill.targets.calories
  const period = prefill.workCycleEnabled ? "rotation" : "week"

  const title =
    mode === "first" ? `Welcome, ${firstName}.` : mode === "returning" ? `Welcome back, ${firstName}.` : "Update your plan."
  const body =
    mode === "first"
      ? "Your grid is dark. Two minutes to light it up: connect your data, set what you eat and set how you train."
      : mode === "returning"
        ? "theGRID now builds your plan with you. It starts from what you have already logged, so most of this is confirming."
        : "Run through your goal, calories and training again. Everything opens with what you have saved now."

  return (
    <View style={styles.centeredStep}>
      <Animated.View entering={rise(0)}>
        <T v="hudMicro">Takes about two minutes</T>
      </Animated.View>
      <Animated.View entering={rise(1)}>
        <T size={rem(1.75)} style={styles.display} accessibilityRole="header">
          {title}
        </T>
      </Animated.View>
      <Animated.View entering={rise(2)}>
        <T size={px(13)} c={colors.mutedForeground} style={styles.body}>
          {body}
        </T>
      </Animated.View>

      {/* The three instruments this sets, as they will sit on the hub. */}
      <Animated.View entering={rise(3)} style={[heroCard(color), styles.ringsCard]} accessibilityLabel="What this sets up">
        <View style={styles.ringsHeading}>
          <CardHeading title={mode === "first" ? "What gets set" : "What you have now"}>
            <Reading>3 instruments</Reading>
          </CardHeading>
        </View>
        <View style={styles.rings}>
          <InstrumentRing
            index={0}
            size={ringSize}
            icon={Watch}
            color={AREA_COLOR.move}
            fraction={synced ? 1 : 0}
            value={synced ? "Live" : "—"}
            label="Sync"
            caption={synced ? "/ connected" : "/ your watch"}
          />
          <InstrumentRing
            index={1}
            size={ringSize}
            icon={Flame}
            color={AREA_COLOR.food}
            fraction={0}
            value={mode !== "first" && savedCalories != null ? compactCalories(savedCalories) : "—"}
            label="Fuel"
            caption="/ cal + macros"
          />
          <InstrumentRing
            index={2}
            size={ringSize}
            icon={Dumbbell}
            color={AREA_COLOR.accent}
            fraction={0}
            value={mode !== "first" && prefill.returning ? `${prefill.trainingDays}×` : "—"}
            label="Train"
            caption={`/ a ${period}`}
          />
        </View>
      </Animated.View>

      <Animated.View entering={rise(4)}>
        <T v="hudCaption" style={styles.caption}>
          Nothing is saved until the last step. You can redo this any time from your profile.
        </T>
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
        connected && {
          borderColor: wash(color, 40),
          backgroundColor: wash(color, 4),
          backgroundImage: `radial-gradient(120% 110% at 0% 0%, ${wash(color, 13)} 0%, ${wash(color, 0)} 64%)`,
        },
        state === "soon" && styles.sourceSoon,
      ]}
    >
      <View style={styles.sourceRow}>
        <View style={[styles.sourceTile, { borderColor: wash(tone, 28), backgroundColor: wash(tone, 10) }, dim && styles.dimTile]}>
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
            style={[styles.pill, { borderColor: wash(color, 26), backgroundColor: wash(color, 9) }]}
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
      <StepHeading step="devices" title="Connect your health data">
        Steps, sleep, heart rate and weigh-ins come in on their own. The more theGRID can see, the closer your calorie
        numbers get to the truth.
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
        <T v="hudMicro" style={styles.listLabel}>
          Supported sources
        </T>
      </Animated.View>
      <View style={styles.list}>
        <SourceRow
          icon={Activity}
          tint="#2dd4bf"
          name="Google Health / Fitbit"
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
          devices="Forerunner, Fenix, Venu and more"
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
        <T v="xs" c={mutedFg(0.8)} style={styles.footnote}>
          {anyConnected
            ? `${linked} is feeding this profile. One source at a time keeps a night of sleep or a walk from counting twice.`
            : "No watch? Skip this. You can log by hand, and connect a device later in Settings."}
        </T>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { paddingHorizontal: sp(1), paddingTop: sp(3), paddingBottom: sp(6) },
  centeredStep: { flexGrow: 1, justifyContent: "center", paddingHorizontal: sp(1), paddingVertical: sp(8) },
  display: { ...display, marginTop: sp(2), lineHeight: rem(1.75) * 1.1, color: colors.foreground },
  body: { marginTop: sp(3), maxWidth: rem(24), lineHeight: relaxed(px(13)) },
  ringsCard: { marginTop: sp(6), paddingHorizontal: sp(2), paddingTop: sp(3.5), paddingBottom: sp(4) },
  ringsHeading: { paddingHorizontal: sp(1.5) },
  rings: { marginTop: sp(4), flexDirection: "row", gap: sp(1) },
  caption: { marginTop: sp(4) },
  notice: { marginBottom: sp(3), borderRadius: radius.xl, borderWidth: 1, paddingHorizontal: sp(3), paddingVertical: sp(2) },
  snug: { lineHeight: rem(0.75) * 1.375 },
  listLabel: { marginBottom: sp(2), paddingHorizontal: sp(0.5) },
  list: { gap: sp(2) },
  source: { overflow: "hidden", borderRadius: radius["2xl"], borderWidth: 1, borderColor: white(0.1), backgroundColor: white(0.025) },
  sourceSoon: { borderStyle: "dashed", backgroundColor: "transparent" },
  sourceRow: { flexDirection: "row", alignItems: "center", gap: sp(3), padding: sp(3.5) },
  sourceTile: { width: sp(10), height: sp(10), alignItems: "center", justifyContent: "center", borderRadius: radius.xl, borderWidth: 1 },
  dimTile: { opacity: 0.45 },
  sourceText: { flex: 1, minWidth: 0 },
  dimText: { opacity: 0.6 },
  sourceName: { lineHeight: rem(0.875) * 1.25 },
  sourceDevices: { marginTop: sp(1), lineHeight: rem(0.75) * 1.375 },
  pill: {
    minHeight: rem(2.25),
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
    minHeight: sp(10),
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
  formActions: { marginTop: sp(1.5), flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  footnote: { marginTop: sp(4), paddingHorizontal: sp(0.5), lineHeight: relaxed(rem(0.75)) },
})
