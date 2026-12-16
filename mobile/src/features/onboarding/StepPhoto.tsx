/**
 * Plan setup's photo step, for a profile just made with an account (sign-up): the picture the
 * crew sees. Optional: the wizard's action reads "Skip for now" until a photo is in. Uses the
 * profile's own photo upload (features/profile/avatarUpload); nothing native beyond the photo
 * picker the app already has.
 */
import { ImageUp } from "lucide-react-native"
import { useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"

import { useLogSaved } from "~/data/query"
import { glassControl } from "~/features/hub/glass"
import { StepHeading, areaCard, rise, useArea } from "~/features/onboarding/parts"
import { pickAvatarImage, uploadAvatar } from "~/features/profile/avatarUpload"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { useSession } from "~/session/SessionContext"
import { colors, px } from "~/theme"
import { Button } from "~/ui/Button"
import { haptic } from "~/ui/haptics"
import { T } from "~/ui/Text"

export function PhotoStep() {
  const { state, refresh } = useSession()
  const user = state.status === "signedIn" ? state.user : null
  const logSaved = useLogSaved()
  const { color } = useArea()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const hasPhoto = Boolean(user?.avatarUrl)

  async function choose() {
    if (busy) return
    setMessage("")
    const picked = await pickAvatarImage()
    if (picked.kind === "refused") {
      setMessage(picked.message)
      return
    }
    if (picked.kind !== "picked") return
    setBusy(true)
    try {
      const uploaded = await uploadAvatar(picked.asset)
      if (!uploaded.ok) {
        setMessage(uploaded.message)
        haptic("error")
        return
      }
      await refresh()
      void logSaved()
      haptic("success")
    } catch {
      setMessage("Network error")
      haptic("error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.step}>
      <StepHeading step="photo" title="Add a profile photo">
        Help friends recognize you on the leaderboard. You can change your photo anytime.
      </StepHeading>
      <Animated.View entering={rise(2)} style={[areaCard(color, true), styles.card]}>
        <View style={styles.halo}>
          {user ? <ProfileAvatar user={user} size="xl" noPhotoStyle="color" /> : null}
        </View>
        <T size={21} w="semibold" style={styles.center}>{user?.name}</T>
        <Button style={[glassControl(color, true), styles.choose]} color={color} icon={ImageUp} onPress={() => void choose()} loading={busy}>
          {busy ? "Saving…" : hasPhoto ? "Change photo" : "Choose a photo"}
        </Button>
        {message ? (
          <T size={px(12)} c={colors.destructive} accessibilityRole="alert" style={styles.center}>
            {message}
          </T>
        ) : (
          <T size={12} c="#aeb6c0" style={styles.center}>
            JPEG, PNG or WebP · Up to 25 MB
          </T>
        )}
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { paddingTop: 16, paddingBottom: 28 },
  card: { alignItems: "center", gap: 16, paddingVertical: 36, paddingHorizontal: 18 },
  halo: { borderRadius: 100, padding: 11, backgroundColor: "#0c1015", borderWidth: 1, borderColor: "#ddea4166", boxShadow: "0 0 32px rgba(216,234,40,0.17)" },
  choose: { minHeight: 46, borderRadius: 26, paddingHorizontal: 24 },
  center: { textAlign: "center" },
})
