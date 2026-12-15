/**
 * Edit profile: how the top of your profile looks. The banner (a design, or a photo of your own),
 * your photo, and the line under your name. A design or a photo saves as soon as it's picked;
 * the bio saves with its button.
 */
import { Check, ImagePlus, Trash2, X } from "lucide-react-native"
import { useEffect, useState } from "react"
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"

import { BIO_MAX, COVER_PRESETS, coverPresetOf, type CoverPreset } from "@/lib/profile-look"

import { apiSend, useLogSaved } from "~/data/query"
import { pickCoverImage, uploadCover } from "~/features/profile/avatarUpload"
import { Cover, COVER_LABEL, CoverArt } from "~/features/profile/Cover"
import { messageOf, useRefreshUser } from "~/features/profile/data"
import { PhotoSettings } from "~/features/profile/PhotoSettings"
import { Btn, FieldLabel, Input, NoteReveal, Panel, text } from "~/features/profile/ui"
import { useUser } from "~/session/SessionContext"
import { colors, radius, rem, sp, ui, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { kellySlab, T } from "~/ui/Text"

export function EditProfile({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaProvider>
        <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
          {visible ? <Body onClose={onClose} /> : null}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  )
}

function Body({ onClose }: { onClose: () => void }) {
  const user = useUser()
  const refreshUser = useRefreshUser()
  const logSaved = useLogSaved()
  const preset = coverPresetOf(user.coverPreset)
  const [bio, setBio] = useState(user.bio ?? "")
  const [busy, setBusy] = useState<"cover" | "bio" | null>(null)
  const [message, setMessage] = useState("")
  const [saved, setSaved] = useState(false)
  const bioChanged = bio.trim() !== (user.bio ?? "")
  useEffect(() => setSaved(false), [bio])

  async function choose(next: CoverPreset) {
    if (busy || (next === preset && !user.coverUrl)) return
    setBusy("cover")
    setMessage("")
    try {
      await apiSend("PATCH", "/api/user/profile-look", { coverPreset: next })
      await refreshUser()
      void logSaved()
      haptic("select")
    } catch (caught) {
      setMessage(messageOf(caught, "Couldn't change the banner", "Network error"))
      haptic("error")
    } finally {
      setBusy(null)
    }
  }

  async function upload() {
    if (busy) return
    setMessage("")
    const picked = await pickCoverImage()
    if (picked.kind === "refused") return setMessage(picked.message)
    if (picked.kind !== "picked") return
    setBusy("cover")
    try {
      const result = await uploadCover(picked.asset)
      if (!result.ok) {
        setMessage(result.message)
        haptic("error")
        return
      }
      await refreshUser()
      void logSaved()
      haptic("success")
    } catch {
      setMessage("Network error")
      haptic("error")
    } finally {
      setBusy(null)
    }
  }

  async function removePhoto() {
    if (busy) return
    setBusy("cover")
    setMessage("")
    try {
      await apiSend("DELETE", "/api/users/cover")
      await refreshUser()
      haptic("success")
    } catch (caught) {
      setMessage(messageOf(caught, "Couldn't remove the banner", "Network error"))
      haptic("error")
    } finally {
      setBusy(null)
    }
  }

  async function saveBio() {
    if (busy || !bioChanged) return
    setBusy("bio")
    setMessage("")
    try {
      await apiSend("PATCH", "/api/user/profile-look", { bio })
      await refreshUser()
      void logSaved()
      setSaved(true)
      haptic("success")
    } catch (caught) {
      setMessage(messageOf(caught, "Couldn't save your bio", "Network error"))
      haptic("error")
    } finally {
      setBusy(null)
    }
  }

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.header}>
        <T size={rem(1.5)} style={styles.title} accessibilityRole="header">
          Edit profile
        </T>
        <Press onPress={onClose} accessibilityLabel="Done editing profile" style={styles.close} hitSlop={8}>
          <X size={sp(4.5)} color={colors.foreground} strokeWidth={2} />
        </Press>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Panel style={styles.panel} accessibilityLabel="Banner">
          <FieldLabel>Banner</FieldLabel>
          <Cover preset={user.coverPreset} photo={user.coverUrl} style={styles.preview} fade={false} />
          <View style={styles.buttons}>
            <Btn size="sm" icon={ImagePlus} onPress={() => void upload()} busy={busy === "cover"}>
              {user.coverUrl ? "Change photo" : "Use a photo"}
            </Btn>
            {user.coverUrl ? (
              <Btn size="sm" variant="outline" icon={Trash2} color={colors.mutedForeground} onPress={() => void removePhoto()} disabled={busy != null}>
                Remove photo
              </Btn>
            ) : null}
          </View>
          <T v="xs" c={colors.mutedForeground}>
            {user.coverUrl ? "Your photo is up. Pick a design to use one instead." : "Or pick a design:"}
          </T>
          <View style={styles.presets}>
            {COVER_PRESETS.map((key) => {
              const active = !user.coverUrl && key === preset
              return (
                <Press
                  key={key}
                  onPress={() => void choose(key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${COVER_LABEL[key]} banner`}
                  style={styles.preset}
                  pressedScale={0.96}
                  disabled={busy != null}
                >
                  <View style={[styles.swatch, active && styles.swatchActive]}>
                    <CoverArt preset={key} />
                    {active ? (
                      <View style={styles.tick}>
                        <Check size={sp(3)} color={colors.primaryForeground} strokeWidth={3} />
                      </View>
                    ) : null}
                  </View>
                  <T v="xs" c={active ? colors.foreground : colors.mutedForeground}>
                    {COVER_LABEL[key]}
                  </T>
                </Press>
              )
            })}
          </View>
        </Panel>

        <PhotoSettings />

        <Panel style={styles.panel} accessibilityLabel="Bio">
          <View style={styles.bioHead}>
            <FieldLabel>Bio</FieldLabel>
            <T v="xs" c={colors.mutedForeground} tabular>
              {Array.from(bio).length}/{BIO_MAX}
            </T>
          </View>
          <Input
            value={bio}
            onChangeText={(value) => setBio(Array.from(value.replace(/\s*\n\s*/g, " ")).slice(0, BIO_MAX).join(""))}
            placeholder="Training for my first half. Early mornings, heavy squats."
            multiline
            style={styles.bio}
            accessibilityLabel="Bio"
            maxLength={BIO_MAX * 2}
          />
          <View style={styles.buttons}>
            <Btn size="sm" icon={saved && !bioChanged ? Check : undefined} onPress={() => void saveBio()} busy={busy === "bio"} disabled={!bioChanged}>
              {saved && !bioChanged ? "Saved" : "Save bio"}
            </Btn>
          </View>
        </Panel>
        <NoteReveal kind="error" text={message} size={text.xs} />
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: { flex: 1, backgroundColor: "rgba(6, 8, 11, 0.985)" },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: sp(5), paddingTop: sp(4), paddingBottom: sp(3) },
  title: { flex: 1, fontFamily: kellySlab, letterSpacing: 0, lineHeight: rem(1.85) },
  close: {
    width: sp(10),
    height: sp(10),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: white(0.08),
    borderWidth: 1,
    borderColor: white(0.1),
  },
  content: { paddingHorizontal: sp(4), paddingBottom: sp(12), gap: sp(4) },
  panel: { padding: sp(4), gap: sp(3) },
  preview: { height: ui(96), borderRadius: radius.xl },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  presets: { flexDirection: "row", flexWrap: "wrap", gap: sp(2.5) },
  preset: { width: ui(92), gap: sp(1) },
  swatch: { height: ui(40), borderRadius: radius.lg, overflow: "hidden", borderWidth: 1.5, borderColor: white(0.08) },
  swatchActive: { borderColor: colors.primary },
  tick: {
    position: "absolute",
    right: sp(1),
    top: sp(1),
    width: sp(4.5),
    height: sp(4.5),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
  },
  bioHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  bio: { minHeight: ui(72), textAlignVertical: "top", paddingTop: sp(2.5) },
})
