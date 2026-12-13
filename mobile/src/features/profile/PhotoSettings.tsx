/**
 * The profile photo block of the Program tab: pick a picture (the system
 * picker crops it to a square, in place of the web's crop dialog), upload it,
 * or remove it. Port of src/components/ProfilePhotoSettings.tsx.
 */
import * as ImagePicker from "expo-image-picker"
import { Camera, ImageUp, Trash2 } from "lucide-react-native"
import { useState } from "react"
import { Platform, StyleSheet, View } from "react-native"
import Animated, { LayoutAnimationConfig } from "react-native-reanimated"

import { apiFetch } from "~/api/client"
import { apiSend, useLogSaved } from "~/data/query"
import { messageOf, useRefreshUser } from "~/features/profile/data"
import { ProfileAvatar } from "~/features/profile/ProfileAvatar"
import { Btn, HudDivider, NoteReveal, Panel, SectionDescription, SectionHeading, text } from "~/features/profile/ui"
import { useUser } from "~/session/SessionContext"
import { rem, sp } from "~/theme"
import { haptic } from "~/ui/haptics"
import { enter, exit } from "~/ui/motion"

const MAX_FILE_BEFORE_CROP = 12 * 1024 * 1024
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"]

export function PhotoSettings() {
  const user = useUser()
  const refreshUser = useRefreshUser()
  const logSaved = useLogSaved()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const hasPhoto = Boolean(user.avatarUrl)

  async function upload(asset: ImagePicker.ImagePickerAsset) {
    const type = asset.mimeType ?? "image/jpeg"
    const name = type === "image/png" ? "avatar.png" : type === "image/webp" ? "avatar.webp" : "avatar.jpg"
    const form = new FormData()
    if (Platform.OS === "web") {
      // The browser build has a real File (or a blob URL) rather than a file on disk.
      const file = asset.file ?? (await (await fetch(asset.uri)).blob())
      form.append("file", file, name)
    } else {
      form.append("file", { uri: asset.uri, name, type } as unknown as Blob)
    }
    const response = await apiFetch("/api/users/avatar", { method: "POST", body: form })
    const data: { error?: string } = await response.json().catch(() => ({}))
    if (!response.ok) {
      setMessage(data.error || "Upload failed")
      haptic("error")
      return
    }
    await refreshUser()
    void logSaved()
    haptic("success")
  }

  async function pick() {
    if (busy) return
    setMessage("")
    let result: ImagePicker.ImagePickerResult
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      })
    } catch {
      setMessage("Photos are not available here.")
      return
    }
    const asset = result.canceled ? null : result.assets[0]
    if (!asset) return
    if (asset.mimeType && !ALLOWED_TYPES.includes(asset.mimeType)) {
      setMessage("Use a JPEG, PNG, or WebP image.")
      return
    }
    if (asset.fileSize != null && asset.fileSize > MAX_FILE_BEFORE_CROP) {
      setMessage("Image is too large. Choose one under 12 MB.")
      return
    }
    setBusy(true)
    try {
      await upload(asset)
    } catch {
      setMessage("Network error")
      haptic("error")
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!hasPhoto || busy) return
    setBusy(true)
    setMessage("")
    try {
      await apiSend("DELETE", "/api/users/avatar")
      await refreshUser()
      void logSaved()
      haptic("success")
    } catch (caught) {
      setMessage(messageOf(caught, "Remove failed", "Network error"))
      haptic("error")
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel style={styles.panel} accessibilityLabel="Profile photo">
      <SectionHeading
        icon={Camera}
        title="Profile photo"
        description="Shown on your profile, the Crew Board and the leaderboard."
      />
      <HudDivider />
      <View style={styles.row}>
        <ProfileAvatar user={user} size="xl" noPhotoStyle="color" />
        <View style={styles.side}>
          <View style={styles.buttons}>
            <Btn size="sm" icon={ImageUp} onPress={() => void pick()} busy={busy}>
              {busy ? "Saving…" : hasPhoto ? "Change photo" : "Upload photo"}
            </Btn>
            <LayoutAnimationConfig skipEntering>
              {hasPhoto && (
                <Animated.View entering={enter.fade} exiting={exit.fade}>
                  <Btn size="sm" variant="destructive" icon={Trash2} onPress={() => void remove()} disabled={busy}>
                    Remove
                  </Btn>
                </Animated.View>
              )}
            </LayoutAnimationConfig>
          </View>
          <SectionDescription>JPEG, PNG or WebP, up to 12 MB. You can crop it to a square before saving.</SectionDescription>
        </View>
      </View>
      <NoteReveal kind="error" text={message} size={text.xs} gap={PANEL_GAP} />
    </Panel>
  )
}

const PANEL_GAP = sp(5)

const styles = StyleSheet.create({
  panel: { padding: sp(4), gap: PANEL_GAP },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(4), rowGap: sp(3) },
  side: { flex: 1, minWidth: rem(9), gap: sp(2.5) },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
})
