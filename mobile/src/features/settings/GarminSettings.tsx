/**
 * Settings → Connections → Garmin Connect: connect with a personal API key, sync, disconnect.
 * Port of src/components/GarminSettings.tsx.
 */
import * as WebBrowser from "expo-web-browser"
import { useState } from "react"
import { StyleSheet, TextInput, View } from "react-native"

import { useApi, useLogSaved } from "~/data/query"
import { Reveal, useHeld } from "~/features/profile/motion"
import { request, serverError } from "~/features/settings/api"
import { confirmAction, tones } from "~/features/settings/parts"
import { colors, mutedFg, radius, rem, sp, white } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { Swap } from "~/ui/Swap"
import { T, fontFamily } from "~/ui/Text"

type Status = { connected: boolean; lastSyncAt?: string | null; lastError?: string | null }

const KEY_PAGE = "https://connect.garmin.com/app/settings/personalApiToken"

export function GarminSettings() {
  const { data: status, error: loadError, refetch } = useApi<Status>("/api/garmin")
  const logSaved = useLogSaved()
  const [key, setKey] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const submit = async (action: "connect" | "sync" | "disconnect") => {
    if (busy) return
    if (action === "connect" && !key.trim()) {
      setError("Enter a Garmin Personal API key.")
      return
    }
    if (action === "disconnect") {
      const sure = await confirmAction({
        title: "Disconnect Garmin?",
        message: "THEGRID stops syncing from Garmin Connect.",
        confirmLabel: "Disconnect",
      })
      if (!sure) return
    }
    setBusy(true)
    setError("")
    const send = async (method: "POST" | "DELETE", body?: object) => {
      const reply = await request(method, "/api/garmin", body)
      if (!reply.ok) throw new Error(serverError(reply, "Garmin request failed."))
    }
    try {
      if (action === "disconnect") {
        await send("DELETE")
      } else {
        if (action === "connect") {
          await send("POST", { key: key.trim() })
          setKey("")
          await refetch()
        }
        await send("POST", { action: "sync" })
      }
      haptic("success")
    } catch (e) {
      setError(e instanceof Error ? e.message : "Garmin request failed.")
      haptic("error")
    } finally {
      // The synced days reach every screen, and this block reads its status again.
      await logSaved()
      setBusy(false)
    }
  }

  const shownError = error || status?.lastError || (!status && loadError ? "Could not load Garmin connection." : "")
  const heldError = useHeld(shownError)

  return (
    <View style={styles.block}>
      <T v="sm" w="semibold" accessibilityRole="header">
        Garmin Connect
      </T>
      <T v="xs" c={colors.mutedForeground}>
        Sync the last seven days of activity, steps, sleep, heart rate, HRV and weigh-ins for this profile.
      </T>
      {/* Connected and the key form give way to each other in place. */}
      <Swap swapKey={status?.connected ? "connected" : status ? "form" : "none"}>
      {status?.connected ? (
        <View style={styles.block}>
          <T v="sm">
            Connected
            {status.lastSyncAt ? " · Last synced " + new Date(status.lastSyncAt).toLocaleString() : ""}
          </T>
          <View style={styles.actions}>
            <Button variant="solid" onPress={() => void submit("sync")} disabled={busy}>
              Sync now
            </Button>
            <Button variant="ghost" onPress={() => void submit("disconnect")} disabled={busy}>
              Disconnect Garmin
            </Button>
          </View>
        </View>
      ) : status ? (
        <View style={styles.form}>
          <View>
            <T v="xs">Personal API key</T>
            <TextInput
              accessibilityLabel="Personal API key"
              value={key}
              onChangeText={setKey}
              editable={!busy}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              textContentType="none"
              returnKeyType="go"
              onSubmitEditing={() => void submit("connect")}
              selectionColor={colors.primary}
              keyboardAppearance="dark"
              placeholderTextColor={mutedFg(0.6)}
              style={[styles.input, busy ? styles.inputBusy : null]}
            />
          </View>
          <Press
            onPress={() => void WebBrowser.openBrowserAsync(KEY_PAGE)}
            accessibilityRole="link"
            style={styles.link}
            hitSlop={10}
            pressedOpacity={0.6}
          >
            <T v="xs" c={colors.primary} style={styles.linkText}>
              Create a key in Garmin Connect
            </T>
          </Press>
          <View style={styles.actions}>
            <Button onPress={() => void submit("connect")} disabled={busy}>
              Connect Garmin
            </Button>
          </View>
        </View>
      ) : null}
      </Swap>
      <Reveal open={busy} gap={BLOCK_GAP}>
        <T v="xs" accessibilityLiveRegion="polite">
          Contacting Garmin…
        </T>
      </Reveal>
      <Reveal open={Boolean(shownError)} gap={BLOCK_GAP}>
        <T v="xs" c={tones.red} accessibilityRole="alert">
          {heldError}
        </T>
      </Reveal>
      {!status && loadError ? (
        <View style={styles.actions}>
          <Button
            variant="solid"
            onPress={() => {
              setError("")
              void refetch()
            }}
          >
            Retry
          </Button>
        </View>
      ) : null}
    </View>
  )
}

const BLOCK_GAP = sp(3)

const styles = StyleSheet.create({
  block: { gap: BLOCK_GAP },
  form: { gap: sp(2) },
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
  inputBusy: { opacity: 0.5 },
  link: { alignSelf: "flex-start" },
  linkText: { textDecorationLine: "underline" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
})
