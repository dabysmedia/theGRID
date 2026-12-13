/**
 * Settings → Agent access: the profile's personal agent key (generate, replace, revoke),
 * the one-time view of a new key, and how to connect an agent to the server.
 * Port of src/components/AgentAccessSettings.tsx.
 *
 * No clipboard package is installed, so "Copy" hands the text to the share sheet (which has
 * Copy); the key and the address can also be selected in place.
 */
import * as WebBrowser from "expo-web-browser"
import { Copy, KeyRound } from "lucide-react-native"
import { useState } from "react"
import { Platform, Share, StyleSheet, View } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"

import { API_URL, ApiError } from "~/api/client"
import { useApi } from "~/data/query"
import { Reveal, useHeld } from "~/features/profile/motion"
import { request, serverError } from "~/features/settings/api"
import { Hairline, confirmAction } from "~/features/settings/parts"
import { colors, radius, rem, sp, wash } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"
import { enter, exit } from "~/ui/motion"

type KeyStatus = { prefix: string; createdAt: string }
type KeyResponse = { status: KeyStatus | null; key?: string; error?: string }

const endpoint = "/api/agent/key"
const mono = Platform.select({ ios: "Menlo", default: "monospace" })

export function AgentAccessSettings() {
  const { data, isLoading, error: loadError, refetch } = useApi<KeyResponse>(endpoint, { staleTime: 0 })
  // The full key, shown once after it is issued.
  const [key, setKey] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  const status = data?.status ?? null
  const connectorUrl = `${API_URL ?? ""}/api/agent/mcp`

  const update = async (method: "POST" | "DELETE") => {
    if (status) {
      const sure = await confirmAction(
        method === "POST"
          ? {
              title: "Replace your key?",
              message: "Existing connectors will need the new key.",
              confirmLabel: "Replace key",
            }
          : {
              title: "Revoke your key?",
              message: "This removes access for any connector using it.",
              confirmLabel: "Revoke key",
            },
      )
      if (!sure) return
    }
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const reply = await request<KeyResponse>(method, endpoint)
      if (!reply.ok) throw new Error(serverError(reply, "Could not update your agent key."))
      setKey(reply.data.key ?? "")
      await refetch()
      if (method === "DELETE") setNotice("Agent key revoked.")
      haptic("success")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update your agent key.")
      haptic("error")
    } finally {
      setBusy(false)
    }
  }

  const copy = async (value: string, label: string) => {
    setError("")
    try {
      if (Platform.OS === "web") {
        await (globalThis as { navigator?: { clipboard?: { writeText: (text: string) => Promise<void> } } }).navigator
          ?.clipboard?.writeText(value)
        setNotice(`${label} copied.`)
        return
      }
      await Share.share({ message: value })
    } catch {
      setError("Clipboard unavailable. Select the text to copy it.")
    }
  }

  const shownError = error || (!data && loadError ? loadErrorText(loadError) : "")
  // Held so the key panel and the result lines fold away with their words still on them.
  const heldKey = useHeld(key)
  const heldNotice = useHeld(notice)
  const heldError = useHeld(shownError)

  return (
    <View style={styles.block}>
      {!data && isLoading ? (
        <T v="sm" c={colors.mutedForeground}>
          Loading agent access…
        </T>
      ) : null}
      <LayoutAnimationConfig skipEntering>
      {data ? (
        <Animated.View entering={enter.fade} style={styles.block}>
          <View style={styles.keyRow}>
            <Swap swapKey={status ? status.prefix : "none"}>
            <View style={styles.keyText}>
              <T v="sm" w="medium">
                {status ? "Active key" : "No active key"}
              </T>
              {status ? (
                <T v="xs" c={colors.mutedForeground}>
                  <T v="xs" c={colors.mutedForeground} style={styles.mono}>
                    {status.prefix}…
                  </T>{" "}
                  · Issued {new Date(status.createdAt).toLocaleDateString()}
                </T>
              ) : null}
            </View>
            </Swap>
            <View style={styles.actions}>
              <Button
                variant={status ? "outline" : "tinted"}
                icon={KeyRound}
                onPress={() => void update("POST")}
                disabled={busy}
              >
                {status ? "Replace key" : "Generate key"}
              </Button>
              {status ? (
                <Animated.View entering={enter.fade} exiting={exit.fade}>
                  <Button color={colors.destructive} onPress={() => void update("DELETE")} disabled={busy}>
                    Revoke key
                  </Button>
                </Animated.View>
              ) : null}
            </View>
          </View>

          {/* The new key grows in once, and folds away when hidden. */}
          <Reveal open={Boolean(key)} gap={BLOCK_GAP}>
            <View style={styles.newKey}>
              <T v="sm" w="medium">
                Copy your new key now
              </T>
              <T v="xs" c={colors.mutedForeground}>
                The full key is shown once. Share it only with an agent you trust with your tracking data.
              </T>
              <T v="xs" selectable style={styles.mono} accessibilityLabel="Your new agent key">
                {heldKey}
              </T>
              <View style={styles.actions}>
                <Button variant="outline" icon={Copy} onPress={() => void copy(key, "Key")}>
                  Copy key
                </Button>
                <Button
                  variant="ghost"
                  onPress={() => {
                    setKey("")
                    setNotice("")
                  }}
                >
                  Hide key
                </Button>
              </View>
            </View>
          </Reveal>

          <View style={styles.connect}>
            <Hairline />
            <T v="sm" w="medium" accessibilityRole="header" style={styles.connectTitle}>
              Connect your agent
            </T>
            <T v="xs" c={colors.mutedForeground}>
              Add a custom MCP connector using Streamable HTTP. Use this URL and paste your key into the agent’s bearer
              token field. If it asks for a custom header, use{" "}
              <T v="xs" c={colors.mutedForeground} style={styles.mono}>
                Authorization
              </T>{" "}
              with the value{" "}
              <T v="xs" c={colors.mutedForeground} style={styles.mono}>
                Bearer YOUR_KEY
              </T>
              .
            </T>
            <T v="xs" selectable style={styles.mono}>
              {connectorUrl}
            </T>
            <View style={styles.actions}>
              <Button variant="ghost" icon={Copy} onPress={() => void copy(connectorUrl, "Connector URL")}>
                Copy URL
              </Button>
            </View>
            <T v="xs" c={colors.mutedForeground}>
              For an HTTP integration, see the{" "}
              <T
                v="xs"
                c={colors.primary}
                accessibilityRole="link"
                onPress={() => void WebBrowser.openBrowserAsync(`${API_URL ?? ""}/api/agent/act`)}
                style={styles.link}
              >
                command reference
              </T>
              .
            </T>
          </View>
        </Animated.View>
      ) : null}
      </LayoutAnimationConfig>
      <Reveal open={Boolean(notice)} gap={BLOCK_GAP}>
        <T v="xs" c={colors.primary} accessibilityLiveRegion="polite">
          {heldNotice}
        </T>
      </Reveal>
      <Reveal open={Boolean(shownError)} gap={BLOCK_GAP}>
        <T v="sm" c={colors.destructive} accessibilityRole="alert">
          {heldError}
        </T>
      </Reveal>
    </View>
  )
}

function loadErrorText(error: ApiError): string {
  return error.message || "Could not load your agent key."
}

const BLOCK_GAP = sp(4)

const styles = StyleSheet.create({
  block: { gap: BLOCK_GAP },
  keyRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  keyText: { gap: sp(1) },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(2) },
  newKey: {
    gap: sp(2),
    padding: sp(3),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: wash(colors.primary, 25),
    backgroundColor: wash(colors.primary, 6),
  },
  mono: { fontFamily: mono, fontSize: rem(0.75) },
  connect: { gap: sp(2) },
  connectTitle: { marginTop: sp(1) },
  link: { textDecorationLine: "underline" },
})
