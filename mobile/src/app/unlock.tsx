import { useCallback, useEffect, useState } from "react"
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, Text, TextInput, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { ApiError, API_URL } from "~/api/client"
import { listProfiles, type Profile } from "~/api/session"
import { Avatar } from "~/components/Avatar"
import { AccountStart } from "~/features/auth/AccountStart"
import { clearStartHint, peekStartHint } from "~/features/auth/startHint"
import { startStyles as styles } from "~/features/auth/startStyles"
import { useAuthConfig } from "~/session/AuthConfig"
import { useSession } from "~/session/SessionContext"
import { colors, ui } from "~/theme"

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; profiles: Profile[] }

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

/**
 * The start screen. With today's login switches it is the profile picker and its PIN pad.
 * While accounts are rolling out (both ways in open) the picker also offers "Sign in with email",
 * and a profile that has an account goes there instead of to the PIN. Once the picker is off,
 * email sign-in is the whole screen.
 */
export default function UnlockScreen() {
  const { restore, unlock } = useSession()
  const { flags, reload, learn } = useAuthConfig()
  const signInOnly = !flags.legacyPinLogin
  const [load, setLoad] = useState<Load>({ status: "loading" })
  const [selected, setSelected] = useState<Profile | null>(null)
  const [pin, setPin] = useState("")
  const [pinError, setPinError] = useState("")
  const [submitting, setSubmitting] = useState(false)
  // Email sign-in under the picker, and the line it opens with.
  const [hint] = useState(peekStartHint)
  const [account, setAccount] = useState<{ note: string | null } | null>(
    hint?.view === "account" ? { note: hint.note ?? null } : null,
  )
  useEffect(() => clearStartHint(), [])

  const loadProfiles = useCallback(async () => {
    try {
      setLoad({ status: "ready", profiles: await listProfiles() })
    } catch (error) {
      // The picker is off on the server: email sign-in is the way in now.
      if (error instanceof ApiError && error.code === "legacy-off") {
        learn({ legacyPinLogin: false })
        return
      }
      setLoad({ status: "error", message: messageOf(error, "Could not load profiles.") })
    }
  }, [learn])

  // The login switches may have changed since launch (this screen also follows a sign-out).
  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (signInOnly) return
    void loadProfiles()
  }, [loadProfiles, signInOnly])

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

  const toEmail = useCallback((note: string | null) => {
    setSelected(null)
    setPin("")
    setPinError("")
    setAccount({ note })
  }, [])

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
        setAccount({ note: error.message })
      } else {
        setPinError(messageOf(error, "Could not unlock this profile."))
        setPin("")
      }
    } finally {
      setSubmitting(false)
    }
  }, [selected, submitting, unlock, pin, learn, toEmail])

  const pick = useCallback(
    (profile: Profile) => {
      if (flags.accountLogin && profile.claimed) toEmail(`${profile.name} signs in with email now.`)
      else choose(profile)
    },
    [flags.accountLogin, toEmail, choose],
  )

  const showAccount = signInOnly || (flags.accountLogin && account !== null)

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>theGRID</Text>

          {showAccount ? (
            <AccountStart
              // A new note (another claimed profile picked) starts the form over.
              key={account?.note ?? "account"}
              signInOnly={signInOnly}
              note={account?.note}
              onBack={signInOnly ? undefined : () => setAccount(null)}
            />
          ) : (
            <>
              {load.status === "loading" && <ActivityIndicator color={colors.primary} style={styles.spinner} />}

              {load.status === "error" && (
                <View style={styles.card}>
                  <Text style={styles.heading}>Can&apos;t reach the server</Text>
                  <Text style={styles.body}>{load.message}</Text>
                  {API_URL && <Text style={styles.detail}>{API_URL}</Text>}
                  <Pressable style={styles.button} onPress={retry} accessibilityRole="button">
                    <Text style={styles.buttonText}>Try again</Text>
                  </Pressable>
                </View>
              )}

              {load.status === "ready" && !selected && (
                <>
                  <Text style={styles.subtitle}>
                    {load.profiles.length > 0 ? "Choose your profile" : "There are no profiles on this server yet."}
                  </Text>
                  {load.profiles.map((profile) => {
                    const byEmail = flags.accountLogin && profile.claimed === true
                    return (
                      <Pressable
                        key={profile.id}
                        style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                        onPress={() => pick(profile)}
                        accessibilityRole="button"
                        accessibilityLabel={byEmail ? `Sign in as ${profile.name} with email` : `Unlock ${profile.name}`}
                      >
                        <Avatar profile={profile} />
                        {byEmail ? (
                          <View style={styles.rowText}>
                            <Text style={styles.rowName}>{profile.name}</Text>
                            <Text style={styles.rowNote}>Signs in with email</Text>
                          </View>
                        ) : (
                          <Text style={styles.rowName}>{profile.name}</Text>
                        )}
                      </Pressable>
                    )
                  })}
                  {flags.accountLogin && (
                    <Pressable
                      style={({ pressed }) => [styles.outlineButton, pressed && styles.rowPressed]}
                      onPress={() => toEmail(null)}
                      accessibilityRole="button"
                    >
                      <Text style={styles.outlineButtonText}>Sign in with email</Text>
                    </Pressable>
                  )}
                </>
              )}

              {load.status === "ready" && selected && (
                <View style={styles.card}>
                  <View style={styles.selected}>
                    <Avatar profile={selected} size={ui(56)} />
                    <Text style={styles.heading}>{selected.name}</Text>
                  </View>
                  <TextInput
                    style={styles.input}
                    value={pin}
                    onChangeText={(text) => setPin(text.replace(/\D/g, ""))}
                    onSubmitEditing={submit}
                    placeholder="PIN"
                    placeholderTextColor={colors.mutedForeground}
                    keyboardType="number-pad"
                    secureTextEntry
                    maxLength={8}
                    autoFocus
                    editable={!submitting}
                    accessibilityLabel={`PIN for ${selected.name}`}
                  />
                  {pinError !== "" && (
                    <Text style={styles.error} accessibilityRole="alert">
                      {pinError}
                    </Text>
                  )}
                  <Pressable
                    style={[styles.button, submitting && styles.buttonBusy]}
                    onPress={submit}
                    disabled={submitting}
                    accessibilityRole="button"
                  >
                    <Text style={styles.buttonText}>{submitting ? "Unlocking…" : "Unlock"}</Text>
                  </Pressable>
                  <Pressable style={styles.link} onPress={() => choose(null)} accessibilityRole="button">
                    <Text style={styles.linkText}>Choose another profile</Text>
                  </Pressable>
                </View>
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}
