/**
 * The composer: mood, a field note, up to five progress photos (camera or
 * library, uploaded as they are picked) and the day's stats to attach. Creates
 * a post or revises one. Port of `ComposeDialog` in src/app/journal/page.tsx;
 * the web swaps it into the panel, here it is a sheet.
 *
 * Mount it with a fresh `key` each time it opens, so the form starts from the
 * entry being edited (or empty).
 */
import { format, parse } from "date-fns"
import { Image } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import { Camera, ImagePlus, Plus, X } from "lucide-react-native"
import { useRef, useState } from "react"
import { ActivityIndicator, StyleSheet, TextInput, View } from "react-native"

import { JOURNAL_CONTENT_MAX, JOURNAL_MAX_IMAGES, type AttachedStats } from "@/lib/journal"

import { apiFetch } from "~/api/client"
import { localFilePart } from "~/api/filePart"
import { apiSend } from "~/data/query"
import { MOODS, photoUri, type JournalEntry } from "~/features/journal/model"
import { StatsPicker } from "~/features/journal/StatsPicker"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T, fontFamily } from "~/ui/Text"

const MAX_IMAGES = JOURNAL_MAX_IMAGES
const NOTE_SIZE = 15
const NOTE_LINE = Math.round(NOTE_SIZE * 1.625 * 100) / 100
/** What the upload route accepts; anything else (iPhone HEIC) is sent as the JPEG the picker re-encodes to. */
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]

/** The picked photo as a multipart file part: a `File` in the browser build, `{ uri, name, type }` on a phone. */
function filePart(asset: ImagePicker.ImagePickerAsset): Blob {
  if (asset.file) return asset.file
  const type = asset.mimeType && ALLOWED_TYPES.includes(asset.mimeType) ? asset.mimeType : "image/jpeg"
  const name = asset.fileName ?? `progress.${type.split("/")[1].replace("jpeg", "jpg")}`
  return localFilePart(asset.uri, name, type)
}

async function uploadPhoto(asset: ImagePicker.ImagePickerAsset): Promise<string> {
  const body = new FormData()
  body.append("file", filePart(asset))
  const res = await apiFetch("/api/journal/upload", { method: "POST", body })
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
  if (!res.ok || !data.url) throw new Error(data.error ?? "Upload failed")
  return data.url
}

/** Remove an uploaded photo that never made it into a saved post. */
function releaseUpload(url: string) {
  apiFetch(`/api/journal/upload?url=${encodeURIComponent(url)}`, { method: "DELETE" }).catch(() => {})
}

export function ComposeSheet({
  open,
  onClose,
  date,
  editEntry,
  onSaved,
}: {
  open: boolean
  onClose: () => void
  /** The post's day, YYYY-MM-DD. */
  date: string
  editEntry: JournalEntry | null
  onSaved: () => void
}) {
  const [content, setContent] = useState(editEntry?.content ?? "")
  const [mood, setMood] = useState<number | null>(editEntry?.mood ?? null)
  const [images, setImages] = useState<string[]>(editEntry?.images ?? [])
  const [attachedStats, setAttachedStats] = useState<AttachedStats>(editEntry?.attachedStats ?? {})
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Photos uploaded in this sitting: removed from the server again if the post is not saved. */
  const uploadedDuringSession = useRef(new Set<string>())

  async function pick(source: "camera" | "library") {
    if (uploading) return
    setError(null)
    const remaining = MAX_IMAGES - images.length
    let result: ImagePicker.ImagePickerResult
    try {
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync()
        if (!permission.granted) {
          setError("Camera access is off. Allow it in Settings, or choose a photo from your library.")
          return
        }
        result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.86, exif: false })
      } else {
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images"],
          quality: 0.86,
          exif: false,
          allowsMultipleSelection: remaining > 1,
          selectionLimit: remaining,
        })
      }
    } catch {
      setError(source === "camera" ? "The camera is not available here." : "Could not open your photos.")
      return
    }
    const assets = result.canceled ? [] : result.assets
    if (assets.length === 0) return
    if (assets.length > remaining) {
      setError(`You can attach up to ${MAX_IMAGES} images.`)
      return
    }
    setUploading(true)
    try {
      const uploaded: string[] = []
      try {
        for (const asset of assets) {
          const url = await uploadPhoto(asset)
          uploaded.push(url)
          uploadedDuringSession.current.add(url)
        }
      } finally {
        // Keep what did upload, as the picker is not reopened for the rest.
        if (uploaded.length > 0) setImages((previous) => [...previous, ...uploaded])
      }
      haptic("light")
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Upload failed.")
      haptic("error")
    } finally {
      setUploading(false)
    }
  }

  function removeImage(url: string) {
    setImages((previous) => previous.filter((u) => u !== url))
    if (uploadedDuringSession.current.delete(url)) releaseUpload(url)
  }

  function handleClose() {
    if (saving) return
    for (const url of uploadedDuringSession.current) releaseUpload(url)
    uploadedDuringSession.current.clear()
    onClose()
  }

  async function handleSave() {
    if (!content.trim() && images.length === 0 && Object.keys(attachedStats).length === 0) {
      setError("Write something or attach an image before saving.")
      return
    }
    setSaving(true)
    setError(null)
    try {
      const payload = { date, content, mood, images, attachedStats }
      if (editEntry) await apiSend("PUT", "/api/journal", { ...payload, id: editEntry.id })
      else await apiSend("POST", "/api/journal", payload)
      uploadedDuringSession.current.clear()
      haptic("success")
      onSaved()
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to save.")
      haptic("error")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      title={editEntry ? "Revise signal" : "New progress signal"}
      subtitle="Pair a clear visual with the smallest useful amount of context."
      footer={
        <>
          {error ? (
            <T size={px(11)} c={colors.destructive} accessibilityRole="alert">
              {error}
            </T>
          ) : null}
          <View style={styles.footerRow}>
            <Press onPress={handleClose} disabled={saving} style={styles.cancel} pressedOpacity={0.6}>
              <T v="hudMicro" c={mutedFg(0.65)}>
                Cancel
              </T>
            </Press>
            <Press
              onPress={() => void handleSave()}
              disabled={saving || uploading}
              feedback="medium"
              accessibilityState={{ disabled: saving || uploading, busy: saving }}
              style={styles.publish}
            >
              <Plus size={sp(3.5)} color={colors.primary} strokeWidth={2} />
              <T v="hudChip" c={colors.primary}>
                {saving ? "Publishing…" : editEntry ? "Update signal" : "Publish signal"}
              </T>
            </Press>
          </View>
        </>
      }
    >
      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <T v="hudLabelSoft">How it felt</T>
          <T v="hudEyebrow" numberOfLines={1}>
            {format(parse(date, "yyyy-MM-dd", new Date()), "EEE, MMM d").toUpperCase()}
          </T>
        </View>
        <View style={styles.moods} accessibilityRole="radiogroup" accessibilityLabel="How it felt">
          {MOODS.map((m, index) => {
            const active = mood === m.value
            return (
              <Press
                key={m.value}
                onPress={() => setMood(active ? null : m.value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                accessibilityLabel={m.label}
                pressedScale={0.96}
                style={[styles.mood, index < MOODS.length - 1 ? styles.moodDivider : null]}
              >
                <m.icon size={sp(4.5)} color={active ? m.color : colors.mutedForeground} strokeWidth={2} />
                <T v="hudMicro" c={active ? colors.primary : colors.mutedForeground} style={styles.moodLabel}>
                  {m.label}
                </T>
                <View style={[styles.moodMark, active ? styles.moodMarkOn : null]} />
              </Press>
            )
          })}
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <T v="hudLabelSoft">Field note</T>
          <T v="hudCaption" tabular>
            {content.length}/{JOURNAL_CONTENT_MAX}
          </T>
        </View>
        <TextInput
          value={content}
          onChangeText={setContent}
          placeholder="What changed? Record the win, the lesson, or the next move…"
          placeholderTextColor={mutedFg(0.35)}
          selectionColor={colors.primary}
          keyboardAppearance="dark"
          accessibilityLabel="Field note"
          multiline
          maxLength={JOURNAL_CONTENT_MAX}
          textAlignVertical="top"
          style={styles.note}
        />
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <T v="hudLabelSoft">Progress photos</T>
          <T v="hudCaption" tabular>
            {images.length}/{MAX_IMAGES}
          </T>
        </View>
        <View style={styles.photos}>
          {images.map((url) => (
            <View key={url} style={styles.thumb}>
              <Image source={{ uri: photoUri(url) }} style={styles.fill} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />
              <Press onPress={() => removeImage(url)} accessibilityLabel="Remove image" style={styles.remove} hitSlop={10}>
                <X size={sp(3)} color={colors.white} strokeWidth={2} />
              </Press>
            </View>
          ))}
          {images.length < MAX_IMAGES ? (
            <View style={styles.sources}>
              <Press
                onPress={() => void pick("camera")}
                disabled={uploading}
                accessibilityLabel="Take progress photo"
                pressedScale={1}
                pressedOpacity={0.6}
                style={styles.source}
              >
                <Camera size={sp(4.5)} color={mutedFg(0.65)} strokeWidth={2} />
                <T v="hudMicro">Camera</T>
              </Press>
              <Press
                onPress={() => void pick("library")}
                disabled={uploading}
                accessibilityLabel="Upload progress photos"
                pressedScale={1}
                pressedOpacity={0.6}
                style={[styles.source, styles.sourceDivider]}
              >
                {uploading ? (
                  <ActivityIndicator size="small" color={mutedFg(0.65)} />
                ) : (
                  <ImagePlus size={sp(4.5)} color={mutedFg(0.65)} strokeWidth={2} />
                )}
                <T v="hudMicro">Library</T>
              </Press>
            </View>
          ) : null}
        </View>
      </View>

      <StatsPicker date={date} selected={attachedStats} onChange={setAttachedStats} />
    </Sheet>
  )
}

const styles = StyleSheet.create({
  fill: { ...absoluteFill },
  section: { paddingBottom: sp(4), borderBottomWidth: 1, borderBottomColor: white(0.06) },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    marginBottom: sp(2.5),
  },
  moods: { flexDirection: "row" },
  mood: { flex: 1, minHeight: sp(14), alignItems: "center", justifyContent: "center", gap: sp(1) },
  moodDivider: { borderRightWidth: 1, borderRightColor: white(0.045) },
  moodLabel: { textTransform: "none", letterSpacing: 9 * 0.025 },
  moodMark: { position: "absolute", left: sp(3), right: sp(3), bottom: 0, height: 1 },
  moodMarkOn: { backgroundColor: colors.primary, boxShadow: `0 0 8px ${colors.primary}` },
  note: {
    minHeight: NOTE_LINE * 5 + sp(2),
    paddingHorizontal: 0,
    paddingVertical: sp(1),
    color: fg(0.88),
    fontFamily: fontFamily.regular,
    fontSize: NOTE_SIZE,
    lineHeight: NOTE_LINE,
  },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  thumb: { width: sp(24), height: sp(24), borderRadius: rem(1), overflow: "hidden", backgroundColor: white(0.03) },
  remove: {
    position: "absolute",
    right: sp(1),
    top: sp(1),
    width: sp(6),
    height: sp(6),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: "rgba(0, 0, 0, 0.65)",
  },
  sources: {
    height: sp(24),
    flexDirection: "row",
    borderRadius: rem(1),
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: white(0.02),
    overflow: "hidden",
  },
  source: { width: sp(20), alignItems: "center", justifyContent: "center", gap: sp(1.5) },
  sourceDivider: { borderLeftWidth: 1, borderLeftColor: white(0.06) },
  footerRow: { flexDirection: "row", gap: sp(2) },
  cancel: { height: sp(10), paddingHorizontal: sp(3), alignItems: "center", justifyContent: "center" },
  publish: {
    flex: 1,
    height: sp(10),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.25),
    backgroundColor: alpha(colors.primary, 0.075),
  },
})
