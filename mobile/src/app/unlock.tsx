import { useCallback, useEffect, useState } from "react"
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"

import { API_URL } from "~/api/client"
import { listProfiles, type Profile } from "~/api/session"
import { Avatar } from "~/components/Avatar"
import { useSession } from "~/session/SessionContext"
import { colors, radius, ui } from "~/theme"

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; profiles: Profile[] }

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

export default function UnlockScreen() {
  const { restore, unlock } = useSession()
  const [load, setLoad] = useState<Load>({ status: "loading" })
  const [selected, setSelected] = useState<Profile | null>(null)
  const [pin, setPin] = useState("")
  const [pinError, setPinError] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const loadProfiles = useCallback(async () => {
    try {
      setLoad({ status: "ready", profiles: await listProfiles() })
    } catch (error) {
      setLoad({ status: "error", message: messageOf(error, "Could not load profiles.") })
    }
  }, [])

  useEffect(() => {
    void loadProfiles()
  }, [loadProfiles])

  const retry = useCallback(async () => {
    setLoad({ status: "loading" })
    // The server may have been unreachable at launch while a session was still
    // stored. If so this signs straight back in and the screen goes away.
    if (await restore()) return
    await loadProfiles()
  }, [restore, loadProfiles])

  const choose = useCallback((profile: Profile | null) => {
    setSelected(profile)
    setPin("")
    setPinError("")
  }, [])

  const submit = useCallback(async () => {
    if (!selected || submitting) return
    setSubmitting(true)
    setPinError("")
    try {
      await unlock(selected.id, pin)
    } catch (error) {
      setPinError(messageOf(error, "Could not unlock this profile."))
      setPin("")
    } finally {
      setSubmitting(false)
    }
  }, [selected, submitting, unlock, pin])

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.fill} behavior="padding">
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>theGRID</Text>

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
              {load.profiles.map((profile) => (
                <Pressable
                  key={profile.id}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                  onPress={() => choose(profile)}
                  accessibilityRole="button"
                  accessibilityLabel={`Unlock ${profile.name}`}
                >
                  <Avatar profile={profile} />
                  <Text style={styles.rowName}>{profile.name}</Text>
                </Pressable>
              ))}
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
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", padding: 24, gap: 12 },
  title: {
    color: colors.foreground,
    fontSize: ui(34),
    fontWeight: "800",
    letterSpacing: 1,
    textAlign: "center",
    marginBottom: 12,
  },
  subtitle: { color: colors.mutedForeground, fontSize: ui(15), textAlign: "center", marginBottom: 4 },
  spinner: { marginTop: 24 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: 20,
    gap: 12,
  },
  heading: { color: colors.foreground, fontSize: ui(18), fontWeight: "700" },
  body: { color: colors.foreground, fontSize: ui(15), lineHeight: ui(21) },
  detail: { color: colors.mutedForeground, fontSize: ui(13) },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 68,
    paddingHorizontal: 16,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
  },
  rowPressed: { backgroundColor: colors.muted },
  rowName: { color: colors.foreground, fontSize: ui(17), fontWeight: "600" },
  selected: { alignItems: "center", gap: 10 },
  input: {
    minHeight: 52,
    borderRadius: radius.lg,
    backgroundColor: colors.muted,
    color: colors.foreground,
    fontSize: ui(22),
    letterSpacing: 6,
    textAlign: "center",
  },
  error: { color: colors.destructive, fontSize: ui(14), textAlign: "center" },
  button: {
    minHeight: 50,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonBusy: { opacity: 0.6 },
  buttonText: { color: colors.primaryForeground, fontSize: ui(16), fontWeight: "700" },
  link: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  linkText: { color: colors.mutedForeground, fontSize: ui(15) },
})
