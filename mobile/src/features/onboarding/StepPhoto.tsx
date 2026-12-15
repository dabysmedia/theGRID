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
import { StepHeading, heroCard, rise, useArea } from "~/features/onboarding/parts"
import { pickAvatarImage, uploadAvatar } from "~/features/profile/avatarUpload"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { useSession } from "~/session/SessionContext"
import { colors, px, sp } from "~/theme"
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
      <StepHeading step="photo" title="Add your photo">
        It&apos;s how your crew spots you on the Crew Board and the leaderboard. You can change it any time from your
        profile.
      </StepHeading>
      <Animated.View entering={rise(2)} style={[heroCard(color), styles.card]}>
        {user ? <ProfileAvatar user={user} size="xl" noPhotoStyle="color" /> : null}
        <Button color={color} icon={ImageUp} onPress={() => void choose()} loading={busy}>
          {busy ? "Saving…" : hasPhoto ? "Choose another photo" : "Choose a photo"}
        </Button>
        {message ? (
          <T size={px(12)} c={colors.destructive} accessibilityRole="alert" style={styles.center}>
            {message}
          </T>
        ) : (
          <T v="hudCaption" style={styles.center}>
            JPEG, PNG or WebP, up to 12 MB. Cropped to a square.
          </T>
        )}
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  step: { paddingHorizontal: sp(1), paddingTop: sp(3), paddingBottom: sp(6) },
  card: { alignItems: "center", gap: sp(4), paddingVertical: sp(6), paddingHorizontal: sp(4) },
  center: { textAlign: "center" },
})
