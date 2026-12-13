/**
 * Port of the web's PhotoCalorieEstimator.tsx: take or choose a meal photo,
 * upload it (/api/coach/uploads), ask the AI Coach for an estimate
 * (/api/coach/estimate-calories) and show the breakdown: totals, each item
 * with its own "Use", and "Use total". Whatever is used goes back through
 * `onUsePrefill` to fill the Quick add form; nothing is logged here.
 *
 * The web has one file input, which an iPhone answers with its own "Take
 * Photo / Photo Library" menu. Here the same choice is the system action
 * sheet, backed by expo-image-picker's camera and library.
 *
 * Props are the web's. `onClose` is native only: when given, the estimator
 * fills the space it is in, scrolls, and shows a back link at the top.
 */
import type { CoachCalorieEstimateItem, CoachCalorieEstimateResponse } from "@/lib/coach/types"
import { Image } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import { Camera, ChevronDown, RefreshCcw, RotateCw, Sparkles, X } from "lucide-react-native"
import { useEffect, useRef, useState } from "react"
import { ActionSheetIOS, Alert, Linking, Platform, ScrollView, StyleSheet, View } from "react-native"
import Animated, {
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from "react-native-reanimated"

import { apiFetch } from "~/api/client"
import { BackPill, CaptureButton, FOOD_PRIMARY, surfaceCard } from "~/features/foodlog/capture/parts"
import type { PhotoEstimatePrefill } from "~/features/foodlog/types"
import { Pulse, Settle, TW_EASE } from "~/features/profile/motion"
import { alpha, colors, px, radius, rem, sp, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"
import { ease, easeOut, enter, exit, layout } from "~/ui/motion"

export type { PhotoEstimatePrefill }

export type PhotoCalorieEstimatorProps = {
  /** Web: whether the collapsible body is open. Defaults to open. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** When the user picks an item or "Use total", parent fills its form. */
  onUsePrefill: (prefill: PhotoEstimatePrefill) => void
  /** Disable everything (e.g. vacation mode, edit mode). */
  disabled?: boolean
  /** Skip the collapsible header and always show the estimator body. Defaults to true when `onClose` is given. */
  embedded?: boolean
  /** Native only: leave without using an estimate. Shows a back link and makes the estimator fill and scroll. */
  onClose?: () => void
}

type Confidence = CoachCalorieEstimateResponse["confidence"]

const CONFIDENCE_TONE: Record<Confidence, string> = {
  low: "#fcd34d", // amber-300
  med: FOOD_PRIMARY,
  high: "#6ee7b7", // emerald-300
}

const CONFIDENCE_LABEL: Record<Confidence, string> = {
  low: "Low confidence",
  med: "Medium confidence",
  high: "High confidence",
}

/** What the upload route accepts. */
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ["images"],
  allowsMultipleSelection: false,
  // Re-encodes the photo as JPEG: iPhone HEIC is not accepted by the server, and a full-size
  // camera photo would pass its 6 MB limit.
  quality: 0.8,
  exif: false,
}

type Source = "camera" | "library"

/** The picked photo as a multipart file part: a `File` in the browser build, `{ uri, name, type }` on a phone. */
function filePart(asset: ImagePicker.ImagePickerAsset): Blob {
  if (asset.file) return asset.file
  const extension = asset.uri.split("?")[0].split(".").pop()?.toLowerCase() ?? ""
  const fromExtension =
    extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : extension === "gif" ? "image/gif" : "image/jpeg"
  const type = asset.mimeType && ALLOWED_TYPES.includes(asset.mimeType) ? asset.mimeType : fromExtension
  const name = asset.fileName ?? `meal.${type.split("/")[1].replace("jpeg", "jpg")}`
  return { uri: asset.uri, name, type } as unknown as Blob
}

async function readError(response: Response, fallback: string): Promise<{ data: unknown; error: string }> {
  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    // Not JSON: the fallback wording stands.
  }
  const message =
    data && typeof data === "object" && "error" in data && typeof data.error === "string" && data.error ? data.error : fallback
  return { data, error: message }
}

export function PhotoCalorieEstimator({
  open = true,
  onOpenChange,
  onUsePrefill,
  disabled = false,
  embedded: embeddedProp,
  onClose,
}: PhotoCalorieEstimatorProps) {
  const embedded = embeddedProp ?? onClose != null
  const [phase, setPhase] = useState<"idle" | "uploading" | "estimating">("idle")
  const [error, setError] = useState<string | null>(null)
  const [cameraBlocked, setCameraBlocked] = useState(false)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  /** The picked photo on the device: shown at once, while the upload runs. */
  const [localUri, setLocalUri] = useState<string | null>(null)
  const [estimate, setEstimate] = useState<CoachCalorieEstimateResponse | null>(null)
  const busy = phase !== "idle"

  async function cleanupImage(url: string | null) {
    if (!url) return
    try {
      await apiFetch(`/api/coach/uploads?url=${encodeURIComponent(url)}`, { method: "DELETE" })
    } catch {
      /* best-effort */
    }
  }

  async function reset() {
    const prevUrl = imageUrl
    setEstimate(null)
    setError(null)
    setCameraBlocked(false)
    setImageUrl(null)
    setLocalUri(null)
    await cleanupImage(prevUrl)
  }

  async function estimateFrom(url: string) {
    setPhase("estimating")
    const response = await apiFetch("/api/coach/estimate-calories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imagePath: url }),
    })
    const { data, error: message } = await readError(response, "Estimate failed.")
    if (!response.ok) throw new Error(message)
    setEstimate(data as CoachCalorieEstimateResponse)
    haptic("success")
  }

  async function runEstimate(asset: ImagePicker.ImagePickerAsset) {
    setError(null)
    setCameraBlocked(false)
    setPhase("uploading")
    // Replace any previous image / estimate so we don't leave orphan files on disk.
    const prevUrl = imageUrl
    setImageUrl(null)
    setEstimate(null)
    setLocalUri(asset.uri)
    try {
      const form = new FormData()
      form.append("file", filePart(asset))
      const upload = await apiFetch("/api/coach/uploads", { method: "POST", body: form })
      const { data, error: message } = await readError(upload, "Upload failed.")
      if (!upload.ok) throw new Error(message)
      const newUrl = String((data as { url?: unknown } | null)?.url ?? "")
      setImageUrl(newUrl)
      await estimateFrom(newUrl)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Estimate failed.")
      haptic("error")
    } finally {
      setPhase("idle")
      // Clean up the previous photo (if any) once the new flow is settled.
      if (prevUrl) void cleanupImage(prevUrl)
    }
  }

  /** Ask the coach again about the photo that is already uploaded. */
  async function retryEstimate() {
    if (!imageUrl || busy) return
    setError(null)
    try {
      await estimateFrom(imageUrl)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Estimate failed.")
      haptic("error")
    } finally {
      setPhase("idle")
    }
  }

  async function pickFrom(source: Source) {
    try {
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync()
        if (!permission.granted) {
          setCameraBlocked(!permission.canAskAgain)
          setError("Camera access was blocked. Allow camera access or choose a photo from your library.")
          return
        }
      }
      const result =
        source === "camera"
          ? await ImagePicker.launchCameraAsync(PICKER_OPTIONS)
          : await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS)
      const asset = result.canceled ? null : result.assets[0]
      if (asset) void runEstimate(asset)
    } catch {
      setError(source === "camera" ? "The camera could not start. Choose a photo from your library instead." : "The photo could not be opened.")
    }
  }

  function triggerPicker() {
    if (busy || disabled) return
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ["Take photo", "Choose from library", "Cancel"], cancelButtonIndex: 2, userInterfaceStyle: "dark" },
        (index) => {
          if (index === 0) void pickFrom("camera")
          else if (index === 1) void pickFrom("library")
        },
      )
    } else if (Platform.OS === "android") {
      Alert.alert("Meal photo", undefined, [
        { text: "Take photo", onPress: () => void pickFrom("camera") },
        { text: "Choose from library", onPress: () => void pickFrom("library") },
        { text: "Cancel", style: "cancel" },
      ])
    } else {
      // A browser's file dialog already offers the camera on a phone.
      void pickFrom("library")
    }
  }

  function handleUseItem(item: CoachCalorieEstimateItem) {
    const desc = item.qty ? `${item.qty} ${item.name}`.trim() : item.name
    onUsePrefill({
      description: desc,
      calories: Math.round(item.kcal),
      protein: Number.isFinite(item.protein_g) ? item.protein_g : null,
      carbs: Number.isFinite(item.carbs_g) ? item.carbs_g : null,
      fat: Number.isFinite(item.fat_g) ? item.fat_g : null,
      imageUrl,
    })
  }

  function handleUseTotal() {
    if (!estimate) return
    const description =
      estimate.items.length === 1
        ? `${estimate.items[0].qty || ""} ${estimate.items[0].name}`.trim() || "Photo meal"
        : `Photo meal (${estimate.items.length} items): ${estimate.items.map((i) => i.name).join(", ")}`
    onUsePrefill({
      description: description.slice(0, 200),
      calories: Math.round(estimate.totals.kcal),
      protein: Number.isFinite(estimate.totals.protein_g) ? estimate.totals.protein_g : null,
      carbs: Number.isFinite(estimate.totals.carbs_g) ? estimate.totals.carbs_g : null,
      fat: Number.isFinite(estimate.totals.fat_g) ? estimate.totals.fat_g : null,
      imageUrl,
    })
  }

  function handleToggle() {
    if (disabled) return
    if (open) {
      // Closing — leave the result/image in place; reopening should restore it.
      onOpenChange?.(false)
      return
    }
    onOpenChange?.(true)
    // If neither the picker nor an estimate has been used yet, raise the picker on open.
    if (!busy && !estimate && !localUri) setTimeout(triggerPicker, 0)
  }

  // In embedded mode, raise the camera / library choice once when first shown.
  const autoPickRef = useRef(false)
  const triggerRef = useRef(triggerPicker)
  useEffect(() => {
    triggerRef.current = triggerPicker
  })
  useEffect(() => {
    if (!embedded || disabled || autoPickRef.current) return
    autoPickRef.current = true
    // The browser build only opens a file dialog from a tap, so there the first tap is the user's.
    if (Platform.OS === "web") return
    const timer = setTimeout(() => triggerRef.current(), 350)
    return () => clearTimeout(timer)
  }, [embedded, disabled])

  const hasPhoto = localUri != null
  // Each step of the flow (photo picked, estimating, the breakdown) settles in
  // and the rest of the column glides to make room; nothing moves on first show.
  const body = (
    // `animate-in fade-in slide-in-from-top-1 duration-200` when the card opens.
    <Settle animate={!embedded} y={-4} duration={200} easing={ease} style={[styles.body, embedded ? null : styles.bodyCard]}>
      <LayoutAnimationConfig skipEntering>
        {error ? (
          <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth} style={styles.error}>
            <T size={px(11)} c={colors.destructive} accessibilityRole="alert">
              {error}
            </T>
            {cameraBlocked ? (
              <CaptureButton variant="outline" size="xs" textColor={colors.mutedForeground} onPress={() => void Linking.openSettings()}>
                Open Settings
              </CaptureButton>
            ) : null}
          </Animated.View>
        ) : null}

        {!hasPhoto && !busy && !estimate ? (
          <Animated.View entering={enter.fade} exiting={exit.fade} layout={layout.smooth}>
            <Press onPress={triggerPicker} disabled={disabled} pressedScale={0.985} style={styles.dropzone}>
              <View style={styles.dropzoneIcon}>
                <Camera size={sp(5)} color={FOOD_PRIMARY} strokeWidth={2} />
              </View>
              <T v="sm" w="medium">
                Snap or choose a meal photo
              </T>
              <T size={px(11)} c={colors.mutedForeground} style={styles.dropzoneNote}>
                The AI Coach will estimate calories and macros. Review before logging — estimates can be off.
              </T>
            </Press>
          </Animated.View>
        ) : null}

        {hasPhoto ? (
          <Animated.View entering={enter.fade} layout={layout.smooth} style={styles.photoRow}>
            <Image source={{ uri: localUri }} contentFit="cover" style={styles.photo} accessibilityLabel="Meal photo" />
            <View style={styles.photoSide}>
              {busy ? (
                <Animated.View exiting={exit.fade} style={styles.busy} accessibilityLiveRegion="polite">
                  {/* `animate-pulse` while the coach works. */}
                  <Pulse>
                    <Sparkles size={sp(3)} color={FOOD_PRIMARY} strokeWidth={2} />
                  </Pulse>
                  <T size={px(11)} c={colors.mutedForeground}>
                    {phase === "uploading" ? "Uploading photo…" : "Estimating macros…"}
                  </T>
                </Animated.View>
              ) : null}
              {!busy && estimate ? (
                <Animated.View entering={enter.fade}>
                  <T size={px(11)} w="semibold" c={CONFIDENCE_TONE[estimate.confidence]}>
                    {CONFIDENCE_LABEL[estimate.confidence]}
                  </T>
                  {estimate.caveats ? (
                    <T size={px(10)} c={alpha(colors.mutedForeground, 0.7)} style={styles.caveats}>
                      {estimate.caveats}
                    </T>
                  ) : null}
                </Animated.View>
              ) : null}
              <Animated.View layout={layout.smooth} style={styles.photoActions}>
                {!busy && error && imageUrl && !estimate ? (
                  <Animated.View entering={enter.fade} exiting={exit.fade}>
                    <CaptureButton
                      variant="outline"
                      size="xs"
                      icon={RotateCw}
                      textColor={colors.mutedForeground}
                      onPress={() => void retryEstimate()}
                    >
                      Try again
                    </CaptureButton>
                  </Animated.View>
                ) : null}
                <Animated.View layout={layout.smooth}>
                  <CaptureButton
                    variant="outline"
                    size="xs"
                    icon={RefreshCcw}
                    textColor={colors.mutedForeground}
                    onPress={triggerPicker}
                    disabled={busy}
                  >
                    Re-take
                  </CaptureButton>
                </Animated.View>
                <Animated.View layout={layout.smooth}>
                  <CaptureButton variant="ghost" size="xs" icon={X} textColor={colors.mutedForeground} onPress={() => void reset()} disabled={busy}>
                    Discard
                  </CaptureButton>
                </Animated.View>
              </Animated.View>
            </View>
          </Animated.View>
        ) : null}

        {!busy && estimate ? (
          <Animated.View exiting={exit.fade} layout={layout.smooth}>
            <Settle y={10} duration={380} easing={easeOut} style={styles.estimate}>
              <View style={styles.totals}>
                <Stat label="kcal" value={Math.round(estimate.totals.kcal).toString()} />
                <Stat label="P (g)" value={fmt(estimate.totals.protein_g)} />
                <Stat label="C (g)" value={fmt(estimate.totals.carbs_g)} />
                <Stat label="F (g)" value={fmt(estimate.totals.fat_g)} />
              </View>

              <View style={styles.items}>
                {estimate.items.map((it, idx) => (
                  <View key={`${it.name}-${idx}`} style={styles.item}>
                    <View style={styles.itemText}>
                      <T v="xs" w="medium" numberOfLines={1}>
                        {it.name}
                      </T>
                      <T size={px(10)} c={colors.mutedForeground} numberOfLines={1}>
                        {it.qty} · {Math.round(it.kcal)} kcal · P {fmt(it.protein_g)} · C {fmt(it.carbs_g)} · F {fmt(it.fat_g)}
                      </T>
                    </View>
                    <CaptureButton
                      size="xs"
                      color={FOOD_PRIMARY}
                      onPress={() => handleUseItem(it)}
                      accessibilityLabel={`Use ${it.name}`}
                    >
                      Use
                    </CaptureButton>
                  </View>
                ))}
              </View>

              <View style={styles.useTotal}>
                <T size={px(11)} c={colors.mutedForeground} style={styles.useTotalNote}>
                  Pre-fills the form below — review before adding.
                </T>
                <CaptureButton size="sm" color={FOOD_PRIMARY} semibold onPress={handleUseTotal} style={styles.useTotalButton}>
                  Use total · {Math.round(estimate.totals.kcal).toLocaleString()} cal
                </CaptureButton>
              </View>
            </Settle>
          </Animated.View>
        ) : null}
      </LayoutAnimationConfig>
    </Settle>
  )

  const content = (
    <View style={styles.root}>
      {!embedded ? (
        <Press
          onPress={handleToggle}
          disabled={disabled}
          pressedScale={0.985}
          accessibilityState={{ expanded: open, disabled }}
          style={[styles.toggle, estimate || hasPhoto ? styles.toggleReady : null]}
        >
          <View style={styles.toggleLead}>
            <Camera size={sp(3.5)} color={alpha(estimate || hasPhoto ? colors.foreground : colors.mutedForeground, 0.6)} strokeWidth={2} />
            <T v="xs" w="medium" c={estimate || hasPhoto ? colors.foreground : colors.mutedForeground} numberOfLines={1} style={styles.toggleLabel}>
              {estimate ? "Photo estimate ready" : imageUrl ? "Photo uploaded" : "Estimate from photo"}
            </T>
            <View style={styles.aiPill}>
              <T size={px(10)} w="medium" c={FOOD_PRIMARY} style={{ lineHeight: px(10) * 1.2 }}>
                AI
              </T>
            </View>
          </View>
          <Chevron open={open} />
        </Press>
      ) : null}
      {open || embedded ? body : null}
    </View>
  )

  if (!onClose) return content
  return (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={styles.scroll}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <BackPill label="Quick add" onPress={onClose} />
      {content}
    </ScrollView>
  )
}

/** `transition-transform duration-200`: the toggle's chevron turns over as the body opens. */
function Chevron({ open }: { open: boolean }) {
  const turn = useDerivedValue(
    () => withTiming(open ? 1 : 0, { duration: 200, easing: TW_EASE, reduceMotion: ReduceMotion.System }),
    [open],
  )
  const animated = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 180}deg` }] }))
  return (
    <Animated.View style={animated}>
      <ChevronDown size={sp(3.5)} color={alpha(colors.mutedForeground, 0.4)} strokeWidth={2} />
    </Animated.View>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <T v="sm" w="semibold" tabular>
        {value}
      </T>
      <T size={px(11)} c={colors.mutedForeground}>
        {label}
      </T>
    </View>
  )
}

function fmt(n: number): string {
  if (!Number.isFinite(n)) return "0"
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { gap: sp(3), paddingBottom: sp(6) },
  // space-y-2
  root: { gap: sp(2) },
  // surfaceCardInteractive flex items-center justify-between gap-2 px-3 py-2.5
  toggle: {
    ...surfaceCard,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(2),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2.5),
  },
  toggleReady: { borderColor: alpha(FOOD_PRIMARY, 0.3) },
  toggleLead: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(2) },
  toggleLabel: { flexShrink: 1 },
  aiPill: {
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(0.5),
    borderRadius: radius.full,
    backgroundColor: alpha(FOOD_PRIMARY, 0.1),
  },
  // space-y-2.5
  body: { gap: sp(2.5) },
  bodyCard: { ...surfaceCard, padding: sp(3) },
  // rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5
  error: {
    alignItems: "flex-start",
    gap: sp(1.5),
    paddingHorizontal: sp(3),
    paddingVertical: sp(1.5),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: alpha(colors.destructive, 0.3),
    backgroundColor: alpha(colors.destructive, 0.1),
  },
  // rounded-xl border border-dashed border-primary/30 bg-primary/5 px-4 py-6
  dropzone: {
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    paddingHorizontal: sp(4),
    paddingVertical: sp(6),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: alpha(FOOD_PRIMARY, 0.3),
    backgroundColor: alpha(FOOD_PRIMARY, 0.05),
  },
  dropzoneIcon: {
    width: sp(10),
    height: sp(10),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(FOOD_PRIMARY, 0.3),
    backgroundColor: alpha(FOOD_PRIMARY, 0.15),
  },
  dropzoneNote: { maxWidth: rem(18), textAlign: "center", lineHeight: px(11) * 1.375 },
  photoRow: { flexDirection: "row", alignItems: "flex-start", gap: sp(3) },
  // h-20 w-20 rounded-lg border border-white/10 object-cover
  photo: {
    width: sp(20),
    height: sp(20),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
  },
  photoSide: { flex: 1, minWidth: 0, gap: sp(1.5) },
  busy: { flexDirection: "row", alignItems: "center", gap: sp(1.5) },
  caveats: { fontStyle: "italic", lineHeight: px(10) * 1.375 },
  photoActions: { flexDirection: "row", flexWrap: "wrap", gap: sp(1.5) },
  estimate: { gap: sp(2) },
  // surfaceCard grid grid-cols-4 gap-1.5 p-2 text-center
  totals: { ...surfaceCard, flexDirection: "row", gap: sp(1.5), padding: sp(2) },
  stat: { flex: 1, alignItems: "center" },
  items: { gap: sp(1) },
  // surfaceCard flex items-center gap-2 rounded-lg px-2.5 py-2
  item: {
    ...surfaceCard,
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(2),
    borderRadius: radius.lg,
  },
  itemText: { flex: 1, minWidth: 0 },
  // flex flex-wrap items-center gap-2 pt-1
  useTotal: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(2), paddingTop: sp(1) },
  useTotalNote: { flexShrink: 1 },
  useTotalButton: { marginLeft: "auto" },
})
