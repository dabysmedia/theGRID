/**
 * Protocol tools: the per-profile switch that shows or hides the Protocol tracker on the hub.
 * Port of src/components/ProtocolSettings.tsx.
 */
import { ShieldCheck, Syringe } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { Reveal, useHeld } from "~/features/profile/motion"
import { request, serverError, useSessionRefresh } from "~/features/settings/api"
import { BlockTitle, IconChip, Small, Toggle } from "~/features/settings/parts"
import { useUser } from "~/session/SessionContext"
import { alpha, colors, mutedFg, sp } from "~/theme"
import { haptic } from "~/ui/haptics"
import { Swap } from "~/ui/Swap"
import { T } from "~/ui/Text"

export function ProtocolSettings() {
  const user = useUser()
  const refresh = useSessionRefresh()
  // The value just switched to, until the profile has it.
  const [pending, setPending] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  const enabled = pending ?? user.protocolEnabled ?? true
  const heldError = useHeld(error)
  const heldMessage = useHeld(message)

  const update = async (next: boolean) => {
    if (busy || next === enabled) return
    setPending(next)
    setBusy(true)
    setMessage("")
    setError("")
    try {
      const reply = await request("PATCH", "/api/user/protocol", { enabled: next })
      if (!reply.ok) throw new Error(serverError(reply, "Could not save this setting."))
      await refresh()
      setMessage(
        next ? "Protocol tools are visible for this profile." : "Protocol tools are hidden. Existing records were kept.",
      )
      haptic("success")
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this setting.")
      haptic("error")
    } finally {
      setPending(null)
      setBusy(false)
    }
  }

  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <View style={styles.lead}>
          {/* The chip's glyph and tone cross-fade as the switch flips. */}
          <Swap swapKey={enabled} style={styles.chip}>
            <IconChip icon={enabled ? Syringe : ShieldCheck} tone={enabled ? "primary" : "neutral"} />
          </Swap>
          <View style={styles.text}>
            <BlockTitle>Protocol tools</BlockTitle>
            <Small c={mutedFg(0.8)} leading="relaxed" style={styles.description}>
              Show the optional Protocol tracker on the Hub for this profile. Turning it off hides the feature and
              preserves prior records.
            </Small>
          </View>
        </View>
        <View style={styles.toggle}>
          <Toggle value={enabled} onValueChange={(next) => void update(next)} disabled={busy} label="Show Protocol tools" />
        </View>
      </View>
      <T v="hudCaption" c={mutedFg(0.55)}>
        Saved per authenticated profile
      </T>
      <Reveal open={Boolean(error)} gap={BLOCK_GAP}>
        <Small c={colors.destructive} role="alert">
          {heldError}
        </Small>
      </Reveal>
      <Reveal open={Boolean(message)} gap={BLOCK_GAP}>
        <Small c={alpha(colors.primary, 0.9)}>{heldMessage}</Small>
      </Reveal>
    </View>
  )
}

const BLOCK_GAP = sp(3)

const styles = StyleSheet.create({
  block: { gap: BLOCK_GAP },
  row: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: sp(4) },
  lead: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-start", gap: sp(3) },
  chip: { marginTop: sp(0.5) },
  text: { flex: 1, minWidth: 0 },
  description: { marginTop: sp(1) },
  toggle: { marginTop: sp(1) },
})
