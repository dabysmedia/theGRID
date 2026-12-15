import { ChevronLeft, ChevronRight, WifiOff } from "lucide-react-native"
import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, StyleSheet, TextInput, View } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated"

import { ApiError, API_URL } from "~/api/client"
import { listProfiles, type Profile } from "~/api/session"
import { Avatar } from "~/components/Avatar"
import { AccountStart } from "~/features/auth/AccountStart"
import { FIELD_PROPS, digits, fieldStyles } from "~/features/auth/fields"
import { StartFrame, StartSpacer } from "~/features/auth/StartFrame"
import { clearStartHint, peekStartHint } from "~/features/auth/startHint"
import { StartCard, StartError, StartFooterButton, StartHeading } from "~/features/auth/startKit"
import { rise } from "~/features/onboarding/parts"
import { useAuthConfig } from "~/session/AuthConfig"
import { useSession } from "~/session/SessionContext"
import { alpha, colors, fg, mutedFg, px, radius, sp, ui, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; profiles: Profile[] }

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/** A profile's colour when it is one we can wash a card in; a quiet grey otherwise. */
function cardColor(profile: Profile): string {
  return /^#[0-9a-f]{6}$/i.test(profile.avatarColor) ? profile.avatarColor : colors.mutedForeground
}

/**
 * The start screen, for anyone signed out (a device that is signed in goes straight to the hub).
 *
 * With accounts on, it opens on email sign-in and names no one. While the PIN picker lasts, a pill
 * at the foot ("Sign in with your PIN") opens it; only then is the list of profiles fetched. A
 * profile that has an account goes from the picker to sign-in instead of to the PIN. With accounts
 * off the picker is the whole way in, and with the picker off, sign-in is.
 */
export default function UnlockScreen() {
  const { restore, unlock } = useSession()
  const { flags, reload, learn } = useAuthConfig()
  const signInOnly = !flags.legacyPinLogin
  const [load, setLoad] = useState<Load>({ status: "loading" })
  const [pickerOpen, setPickerOpen] = useState(false)
  const [selected, setSelected] = useState<Profile | null>(null)
  const [pin, setPin] = useState("")
  const [pinError, setPinError] = useState("")
  const [submitting, setSubmitting] = useState(false)
  // The line the sign-in form opens with, and whether it takes the cursor at once.
  const [hint] = useState(peekStartHint)
  const [note, setNote] = useState<string | null>(hint?.view === "account" ? (hint.note ?? null) : null)
  const [focusForm, setFocusForm] = useState(false)
  useEffect(() => clearStartHint(), [])

  const showPicker = !signInOnly && (!flags.accountLogin || pickerOpen)

  const loadProfiles = useCallback(async () => {
    try {
      setLoad({ status: "ready", profiles: await listProfiles() })
    } catch (error) {
      // The picker is off on the server: email sign-in is the way in now.
      if (error instanceof ApiError && error.code === "legacy-off") {
        learn({ legacyPinLogin: false })
        setPickerOpen(false)
        setNote(error.message || null)
        return
      }
      setLoad({ status: "error", message: messageOf(error, "Could not load profiles.") })
    }
  }, [learn])

  // The login switches may have changed since launch (this screen also follows a sign-out).
  useEffect(() => {
    void reload()
  }, [reload])

  // The list of profiles is read only when the picker shows, and afresh each time it opens.
  useEffect(() => {
    if (showPicker) void loadProfiles()
  }, [loadProfiles, showPicker])

  const retry = useCallback(async () => {
    setLoad({ status: "loading" })
    // The server may have been unreachable at launch while a session was still
    // stored. If so this signs straight back in and the screen goes away.
    if (await restore()) return
    const latest = await reload()
    if (latest.legacyPinLogin) await loadProfiles()
  }, [restore, reload, loadProfiles])

  const choose = useCallback((profile: Profile | null) => {
    setSelected(profile)
    setPin("")
    setPinError("")
  }, [])

  const openPicker = useCallback(() => {
    setLoad({ status: "loading" })
    choose(null)
    setPickerOpen(true)
  }, [choose])

  const closePicker = useCallback(() => {
    choose(null)
    setFocusForm(false)
    setPickerOpen(false)
  }, [choose])

  const toEmail = useCallback(
    (line: string | null) => {
      choose(null)
      setNote(line)
      setFocusForm(true)
      setPickerOpen(false)
    },
    [choose],
  )

  // A wrong PIN shakes the field, as a refused passcode does.
  const shake = useSharedValue(0)
  const shaking = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }))

  const submit = useCallback(async () => {
    if (!selected || submitting) return
    setSubmitting(true)
    setPinError("")
    try {
      await unlock(selected.id, pin)
    } catch (error) {
      if (error instanceof ApiError && error.code === "claimed") {
        // Claimed since the list loaded: this profile signs in with its account now.
        learn({ accountLogin: true })
        toEmail(error.message)
      } else if (error instanceof ApiError && error.code === "legacy-off") {
        learn({ legacyPinLogin: false })
        choose(null)
        setPickerOpen(false)
        setNote(error.message)
      } else {
        setPinError(messageOf(error, "Could not unlock this profile."))
        setPin("")
        haptic("error")
        const step = { duration: 55, reduceMotion: ReduceMotion.System }
        shake.value = withSequence(
          withTiming(-9, step),
          withTiming(9, step),
          withTiming(-6, step),
          withTiming(6, step),
          withTiming(0, step),
        )
      }
    } finally {
      setSubmitting(false)
    }
  }, [selected, submitting, unlock, pin, learn, toEmail, choose, shake])

  const pick = useCallback(
    (profile: Profile) => {
      if (flags.accountLogin && profile.claimed) toEmail(`${profile.name} signs in with email now.`)
      else choose(profile)
    },
    [flags.accountLogin, toEmail, choose],
  )

  if (!showPicker) {
    return (
      <StartFrame>
        <AccountStart
          // A new line (a claimed profile picked, the picker switched off) starts the form over.
          key={note ?? "account"}
          note={note}
          focusFirst={focusForm}
          onUsePin={flags.accountLogin && flags.legacyPinLogin ? openPicker : undefined}
        />
      </StartFrame>
    )
  }

  // Back to sign-in, while there is one to go back to.
  const backToSignIn = flags.accountLogin ? (
    <StartFooterButton icon={ChevronLeft} label="Back to sign in" onPress={closePicker} />
  ) : null

  return (
    <StartFrame>
      {load.status === "loading" && (
        <>
          <ActivityIndicator color={colors.primary} style={styles.spinner} />
          <StartSpacer />
          {backToSignIn}
        </>
      )}

      {load.status === "error" && (
        <>
          <StartCard>
            <View style={styles.offlineTile}>
              <WifiOff size={ui(20)} color={fg(0.85)} strokeWidth={2} />
            </View>
            <StartHeading eyebrow="Connection" title="Can't reach the server">
              {load.message}
            </StartHeading>
            {API_URL ? (
              <T size={px(11)} c={mutedFg(0.7)} selectable>
                {API_URL}
              </T>
            ) : null}
            <Button size="lg" onPress={() => void retry()}>
              Try again
            </Button>
          </StartCard>
          <StartSpacer />
          {backToSignIn}
        </>
      )}

      {load.status === "ready" && !selected && (
        <>
          <StartCard>
            <StartHeading
              eyebrow={flags.accountLogin ? "Legacy sign-in" : "Sign in"}
              title={load.profiles.length > 0 ? "Choose your profile" : "No profiles yet"}
            >
              {load.profiles.length === 0
                ? "There are no profiles on this server yet."
                : flags.accountLogin
                  ? "PIN sign-in is going away. Once you're in, add an email and password from the hub."
                  : null}
            </StartHeading>
            {load.profiles.length > 0 ? (
              <View style={styles.rows}>
                {load.profiles.map((profile, index) => (
                  <ProfileRow
                    key={profile.id}
                    profile={profile}
                    index={index}
                    byEmail={flags.accountLogin && profile.claimed === true}
                    onPress={() => pick(profile)}
                  />
                ))}
              </View>
            ) : null}
          </StartCard>
          <StartSpacer />
          {backToSignIn}
        </>
      )}

      {load.status === "ready" && selected && (
        <>
          <StartCard color={cardColor(selected)}>
            <View style={styles.who}>
              <View style={[styles.ring, styles.ringLarge, { borderColor: alpha(cardColor(selected), 0.55) }]}>
                <Avatar profile={selected} size={ui(72)} />
              </View>
              <StartHeading eyebrow="Enter your PIN" title={selected.name} center />
            </View>
            <Animated.View style={shaking}>
              <PinInput
                name={selected.name}
                value={pin}
                invalid={pinError !== ""}
                editable={!submitting}
                onChange={(text) => {
                  setPin(text)
                  if (pinError) setPinError("")
                }}
                onSubmit={() => void submit()}
              />
            </Animated.View>
            <StartError message={pinError} />
            <Button
              size="lg"
              // Grey until there is a PIN to send, then the hub's yellow.
              variant={pin.length === 0 ? "outline" : "tinted"}
              onPress={() => void submit()}
              loading={submitting}
              disabled={pin.length === 0}
            >
              {submitting ? "Unlocking…" : "Unlock"}
            </Button>
          </StartCard>
          <StartSpacer />
          <StartFooterButton icon={ChevronLeft} label="Choose another profile" onPress={() => choose(null)} />
        </>
      )}
    </StartFrame>
  )
}

/** One profile in the picker: its avatar in a ring of its colour, its name, and where it leads. */
function ProfileRow({
  profile,
  index,
  byEmail,
  onPress,
}: {
  profile: Profile
  index: number
  byEmail: boolean
  onPress: () => void
}) {
  return (
    <Animated.View entering={rise(index)}>
      <Press
        onPress={onPress}
        accessibilityLabel={byEmail ? `Sign in as ${profile.name} with email` : `Unlock ${profile.name}`}
        style={styles.row}
      >
        <View style={[styles.ring, { borderColor: alpha(cardColor(profile), 0.5) }]}>
          <Avatar profile={profile} size={ui(38)} />
        </View>
        <View style={styles.rowText}>
          <T v="base" w="semibold" numberOfLines={1}>
            {profile.name}
          </T>
          {byEmail ? (
            <T v="hudMicro" c={mutedFg(0.9)}>
              Signs in with email
            </T>
          ) : null}
        </View>
        <ChevronRight size={ui(18)} color={mutedFg(0.7)} strokeWidth={2} />
      </Press>
    </Animated.View>
  )
}

/** The PIN, in the start screen's field: digits only, hidden, large and centred. */
function PinInput({
  name,
  value,
  invalid,
  editable,
  onChange,
  onSubmit,
}: {
  name: string
  value: string
  invalid: boolean
  editable: boolean
  onChange: (value: string) => void
  onSubmit: () => void
}) {
  const [focused, setFocused] = useState(false)
  return (
    <View
      style={[
        fieldStyles.wrap,
        focused ? fieldStyles.wrapFocused : null,
        invalid ? fieldStyles.wrapInvalid : null,
      ]}
    >
      <TextInput
        {...FIELD_PROPS.pin}
        value={value}
        onChangeText={(text) => onChange(digits(text))}
        onSubmitEditing={onSubmit}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="••••"
        placeholderTextColor={mutedFg(0.45)}
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        keyboardAppearance="dark"
        autoFocus
        editable={editable}
        accessibilityLabel={`PIN for ${name}`}
        style={[fieldStyles.input, fieldStyles.code]}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  spinner: { marginTop: sp(6) },
  offlineTile: {
    width: sp(11),
    height: sp(11),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.05),
  },
  rows: { gap: sp(2) },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    minHeight: sp(15),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.035),
  },
  rowText: { flex: 1, minWidth: 0, gap: 1 },
  ring: { padding: 2, borderRadius: radius.full, borderWidth: 1.5 },
  ringLarge: { padding: 3, borderWidth: 2 },
  who: { alignItems: "center", gap: sp(3), paddingTop: sp(1) },
})
