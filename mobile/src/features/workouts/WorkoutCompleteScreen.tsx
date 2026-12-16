/**
 * The recap shown when a workout is finished: the ring and tick, duration /
 * volume / sets, new records, each movement's best set, and the prompt to post
 * a progress photo to the journal. Port of the web app's
 * src/components/workouts/WorkoutCompleteScreen.tsx.
 *
 * Motion follows the web: the recap rises in (`aw-rise`), the ring draws and the tick follows (`aw-ring-draw`,
 * `aw-check-draw`, `aw-burst`), the empty frame scans (`aw-scan`), a new photo flashes and settles in
 * (`aw-shutter`, `aw-photo-reveal` without the blur) and the posted tick pops (`aw-check-pop`). Phone-only,
 * where the web snaps: the sheet's steps and its upload status cross-fade, errors fade in.
 */
import { format } from "date-fns"
import { Image } from "expo-image"
import * as ImagePicker from "expo-image-picker"
import { LinearGradient } from "expo-linear-gradient"
import { ArrowRight, Camera, Check, ImagePlus, PersonStanding, RotateCcw, Trophy } from "lucide-react-native"
import { useEffect, useId, useRef, useState, type ReactNode } from "react"
import { ActivityIndicator, Platform, ScrollView, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from "react-native"
import Animated, {
  Easing,
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg"

import { JOURNAL_CONTENT_MAX, type AttachedStats } from "@/lib/journal"
import type { WorkoutRecap } from "@/lib/workouts/workout-recap"

import { localFilePart } from "~/api/filePart"
import { apiFetch } from "~/api/client"
import { useLogSaved } from "~/data/query"
import { parseDayKey } from "~/state/ActiveDate"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { haptic } from "~/ui/haptics"
import { absoluteFill } from "~/ui/layout"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { Swap } from "~/ui/Swap"
import { T, fontFamily } from "~/ui/Text"
import { enter, exit, useMotionReduced } from "~/ui/motion"

import { CheckPop } from "./motion"

const RING_RADIUS = 52
const RING_LENGTH = 2 * Math.PI * RING_RADIUS
const PHOTO_PROMPT_DELAY_MS = 1400
const PAGE = "#070a0e"
const EASE = Easing.bezier(0.22, 1, 0.36, 1)

const AnimatedCircle = Animated.createAnimatedComponent(Circle)
const AnimatedPath = Animated.createAnimatedComponent(Path)

type UploadState =
  | { status: "idle" }
  | { status: "uploading" }
  | { status: "ready"; url: string }
  | { status: "error"; message: string }

function formatDuration(min: number): string {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  return `${h}h ${String(min % 60).padStart(2, "0")}m`
}

function formatVolume(lb: number): string {
  if (lb >= 1000) return `${(lb / 1000).toFixed(1)}k lb`
  return `${Math.round(lb)} lb`
}

function releaseUpload(url: string | null) {
  if (!url) return
  apiFetch(`/api/journal/upload?url=${encodeURIComponent(url)}`, { method: "DELETE" }).catch(() => {})
}

/** Fades in while rising 14pt (the web's `.aw-rise`). */
function Rise({ delay, children, style }: { delay: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useMotionReduced()
  const t = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    t.value = withDelay(delay, withTiming(1, { duration: 520, easing: EASE, reduceMotion: ReduceMotion.System }))
  }, [delay, t])
  const animated = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateY: (1 - t.value) * 14 }] }))
  return <Animated.View style={[style, animated]}>{children}</Animated.View>
}

/** The ring that draws itself, the burst behind it and the tick. */
function CompleteMark() {
  const reduced = useMotionReduced()
  const ring = useSharedValue(reduced ? 1 : 0)
  const tick = useSharedValue(reduced ? 1 : 0)
  const burst = useSharedValue(0)
  useEffect(() => {
    ring.value = withDelay(120, withTiming(1, { duration: 900, easing: EASE, reduceMotion: ReduceMotion.System }))
    tick.value = withDelay(700, withTiming(1, { duration: 420, easing: EASE, reduceMotion: ReduceMotion.System }))
    if (!reduced) burst.value = withDelay(650, withTiming(1, { duration: 900, easing: EASE }))
  }, [burst, reduced, ring, tick])
  const ringProps = useAnimatedProps(() => ({ strokeDashoffset: RING_LENGTH * (1 - ring.value) }))
  const tickProps = useAnimatedProps(() => ({ strokeDashoffset: 48 * (1 - tick.value) }))
  const burstStyle = useAnimatedStyle(() => ({
    opacity: burst.value === 0 ? 0 : 0.9 * (1 - burst.value),
    transform: [{ scale: 0.4 + burst.value * 1.5 }],
  }))
  return (
    <View style={styles.mark} accessible={false}>
      <Animated.View style={[styles.burst, burstStyle]} />
      <Svg width="100%" height="100%" viewBox="0 0 128 128" style={styles.ring}>
        <Circle cx={64} cy={64} r={RING_RADIUS} fill="none" stroke={white(0.07)} strokeWidth={6} />
        <AnimatedCircle
          cx={64}
          cy={64}
          r={RING_RADIUS}
          fill="none"
          stroke={colors.primary}
          strokeWidth={6}
          strokeLinecap="round"
          strokeDasharray={RING_LENGTH}
          animatedProps={ringProps}
        />
      </Svg>
      <Svg width={sp(14)} height={sp(14)} viewBox="0 0 48 48">
        <AnimatedPath
          d="M12 25 l8 8 l16 -18"
          fill="none"
          stroke={colors.primary}
          strokeWidth={4.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={48}
          animatedProps={tickProps}
        />
      </Svg>
    </View>
  )
}

/** The line sweeping down the empty photo frame (the web's `.aw-scan`). */
function ScanLine() {
  const reduced = useMotionReduced()
  const t = useSharedValue(0)
  useEffect(() => {
    if (reduced) return
    t.value = withRepeat(withTiming(1, { duration: 2800, easing: Easing.inOut(Easing.ease) }), -1)
  }, [reduced, t])
  const animated = useAnimatedStyle(() => ({
    top: `${6 + t.value * 88}%`,
    opacity: t.value < 0.12 ? t.value / 0.12 : t.value > 0.88 ? (1 - t.value) / 0.12 : 1,
  }))
  if (reduced) return null
  return (
    <Animated.View style={[styles.scan, animated]}>
      <LinearGradient
        colors={[alpha(colors.primary, 0), alpha(colors.primary, 0.7), alpha(colors.primary, 0)]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.fill}
      />
    </Animated.View>
  )
}

/** A white flash over a photo that was just taken (the web's `.aw-shutter`). */
function Shutter() {
  const reduced = useMotionReduced()
  const t = useSharedValue(0)
  useEffect(() => {
    // No flash at all with Reduce Motion, as on the web.
    if (reduced) return
    t.value = withSequence(withTiming(0.85, { duration: 84 }), withTiming(0, { duration: 336, easing: Easing.out(Easing.ease) }))
  }, [reduced, t])
  const animated = useAnimatedStyle(() => ({ opacity: t.value }))
  return <Animated.View pointerEvents="none" style={[styles.fill, styles.shutter, animated]} />
}

/** The web's `aw-photo-reveal`: a new photo settles from a touch larger (560ms) as it fades in. */
function PhotoReveal({ children }: { children: ReactNode }) {
  const reduced = useMotionReduced()
  const t = useSharedValue(reduced ? 1 : 0)
  useEffect(() => {
    t.value = withTiming(1, { duration: 560, easing: EASE, reduceMotion: ReduceMotion.System })
  }, [t])
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: 1.04 - 0.04 * t.value }] }))
  return <Animated.View style={[styles.fill, animated]}>{children}</Animated.View>
}

export function WorkoutCompleteScreen({
  sessionName,
  dateKey,
  recap,
  bodyWeightLb,
  onDone,
  onOpenJournal,
}: {
  sessionName: string
  dateKey: string
  recap: WorkoutRecap
  bodyWeightLb: number | null
  onDone: () => void
  onOpenJournal: () => void
}) {
  const insets = useSafeAreaInsets()
  const logSaved = useLogSaved()
  const glowId = "completeGlow" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const frameId = "completeFrame" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const [photoOpen, setPhotoOpen] = useState(false)
  const [stage, setStage] = useState<"capture" | "preview" | "posted">("capture")
  const [previewUri, setPreviewUri] = useState<string | null>(null)
  const [upload, setUpload] = useState<UploadState>({ status: "idle" })
  const [posting, setPosting] = useState(false)
  const [postError, setPostError] = useState<string | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const durationLabel = formatDuration(recap.durationMin)
  const volumeLabel = formatVolume(recap.volume)
  const setsLabel = `${recap.setsDone} ${recap.setsDone === 1 ? "set" : "sets"}`
  const [caption, setCaption] = useState(`${sessionName} · ${durationLabel} · ${setsLabel} · ${volumeLabel}`)
  /** Uploaded but not yet attached to a post: cleaned up if the lifter walks away. */
  const orphanUrlRef = useRef<string | null>(null)
  const uploadTokenRef = useRef(0)

  const dateLabel = format(parseDayKey(dateKey), "EEEE, MMM d")

  useEffect(() => {
    haptic("success")
    const timer = setTimeout(() => setPhotoOpen(true), PHOTO_PROMPT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    return () => {
      releaseUpload(orphanUrlRef.current)
      orphanUrlRef.current = null
    }
  }, [])

  async function pick(source: "camera" | "library") {
    setPickError(null)
    let result: ImagePicker.ImagePickerResult
    try {
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync()
        if (!permission.granted) {
          setPickError("Camera access is off. Allow it in Settings, or choose a photo from your library.")
          return
        }
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ["images"],
          quality: 0.86,
          cameraType: ImagePicker.CameraType.front,
        })
      } else {
        result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.86 })
      }
    } catch {
      setPickError(source === "camera" ? "The camera is not available here." : "Could not open your photos.")
      return
    }
    const asset = result.canceled ? null : result.assets[0]
    if (!asset) return

    releaseUpload(orphanUrlRef.current)
    orphanUrlRef.current = null
    const token = ++uploadTokenRef.current
    setPreviewUri(asset.uri)
    setStage("preview")
    setPostError(null)
    setUpload({ status: "uploading" })
    try {
      const body = new FormData()
      if (Platform.OS === "web" && asset.file) {
        body.append("file", asset.file)
      } else {
        const type = asset.mimeType ?? "image/jpeg"
        const name = asset.fileName ?? `progress.${type === "image/png" ? "png" : "jpg"}`
        body.append("file", localFilePart(asset.uri, name, type))
      }
      const res = await apiFetch("/api/journal/upload", { method: "POST", body })
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
      if (!res.ok || !data.url) throw new Error(data.error ?? "Photo upload failed.")
      if (token !== uploadTokenRef.current) {
        releaseUpload(data.url)
        return
      }
      orphanUrlRef.current = data.url
      setUpload({ status: "ready", url: data.url })
    } catch (error) {
      if (token !== uploadTokenRef.current) return
      setUpload({ status: "error", message: error instanceof Error ? error.message : "Photo upload failed." })
    }
  }

  function retake() {
    uploadTokenRef.current += 1
    releaseUpload(orphanUrlRef.current)
    orphanUrlRef.current = null
    setPreviewUri(null)
    setUpload({ status: "idle" })
    setPostError(null)
    setStage("capture")
  }

  async function post() {
    if (upload.status !== "ready" || posting) return
    setPosting(true)
    setPostError(null)
    const attachedStats: AttachedStats = {
      workouts: { count: 1 },
      ...(bodyWeightLb != null && bodyWeightLb > 0
        ? { weight: { value: Math.round(bodyWeightLb * 10) / 10, unit: "lb" as const } }
        : {}),
    }
    try {
      const res = await apiFetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: dateKey,
          content: caption.trim(),
          mood: null,
          images: [upload.url],
          attachedStats,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) throw new Error(data.error ?? "Could not post to the journal.")
      orphanUrlRef.current = null
      setStage("posted")
      haptic("success")
      void logSaved()
    } catch (error) {
      setPostError(error instanceof Error ? error.message : "Could not post to the journal.")
    } finally {
      setPosting(false)
    }
  }

  const posted = stage === "posted"
  const stats = [
    { label: "Duration", value: durationLabel },
    { label: "Volume", value: volumeLabel },
    { label: "Sets", value: `${recap.setsDone}` },
  ]

  return (
    <View style={styles.page}>
      <Svg width="100%" height="100%" style={styles.glow} pointerEvents="none">
        <Defs>
          <RadialGradient
            id={glowId}
            cx="0"
            cy="0"
            r="1"
            gradientUnits="objectBoundingBox"
            gradientTransform="translate(0.5 0) scale(0.7 0.8)"
          >
            <Stop offset="0" stopColor="#c4d632" stopOpacity={0.16} />
            <Stop offset="0.7" stopColor="#c4d632" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${glowId})`} />
      </Svg>

      <ScrollView
        style={styles.fillFlex}
        contentContainerStyle={[styles.content, { paddingTop: Math.max(rem(2.5), insets.top + rem(1.5)) }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <CompleteMark />
          <Rise delay={260} style={styles.saved}>
            <T v="hudMicro" c={alpha(colors.primary, 0.8)}>
              Session saved
            </T>
          </Rise>
          <Rise delay={320} style={styles.titleWrap}>
            <T size={rem(2)} w="semibold" style={styles.title} accessibilityRole="header">
              Workout complete
            </T>
          </Rise>
          <Rise delay={380} style={styles.subtitle}>
            <T v="sm" c={mutedFg(0.7)} style={styles.centerText}>
              {sessionName} · {dateLabel}
            </T>
          </Rise>
        </View>

        <Rise delay={460} style={styles.stats}>
          {stats.map((stat, index) => (
            <View
              key={stat.label}
              style={[styles.stat, index > 0 && styles.statDivider]}
              accessible
              accessibilityLabel={`${stat.label}: ${stat.value}`}
            >
              <T size={rem(1.35)} w="semibold" tabular style={styles.statValue}>
                {stat.value}
              </T>
              <T v="hudMicro" c={mutedFg(0.55)} style={styles.statLabel}>
                {stat.label}
              </T>
            </View>
          ))}
        </Rise>

        {recap.prCount > 0 ? (
          <Rise delay={540} style={styles.prLine}>
            <Trophy size={sp(4)} color={colors.primary} strokeWidth={2} />
            <T v="sm" w="semibold" c={colors.primary}>
              {recap.prCount === 1 ? "New personal record" : `${recap.prCount} new personal records`}
            </T>
          </Rise>
        ) : null}

        {recap.movements.length > 0 ? (
          <View style={styles.movements}>
            <Rise delay={580}>
              <T v="hudSubsection" accessibilityRole="header">
                Movements
              </T>
            </Rise>
            <View style={styles.movementList}>
              {recap.movements.map((movement, index) => (
                <Rise
                  key={`${movement.name}-${index}`}
                  delay={620 + index * 55}
                  style={[styles.movement, index < recap.movements.length - 1 && styles.movementDivider]}
                >
                  <View style={styles.movementText}>
                    <T size={ui(15)} w="medium" c={fg(0.92)} numberOfLines={1}>
                      {movement.name}
                    </T>
                    <T size={px(12)} c={mutedFg(0.6)} tabular style={styles.movementMeta}>
                      {movement.setsDone} {movement.setsDone === 1 ? "set" : "sets"}
                      {movement.bestSet ? ` · best ${movement.bestSet.weight} × ${movement.bestSet.reps}` : ""}
                    </T>
                  </View>
                  {movement.isPr ? (
                    <View style={styles.prPill}>
                      <Trophy size={sp(3)} color={colors.primary} strokeWidth={2} />
                      <T size={px(10)} w="bold" c={colors.primary} style={styles.prPillText}>
                        PR
                      </T>
                    </View>
                  ) : null}
                </Rise>
              ))}
            </View>
          </View>
        ) : null}

        {posted && previewUri ? (
          <Rise delay={60} style={styles.posted}>
            <Image source={{ uri: previewUri }} style={styles.postedThumb} contentFit="cover" accessible={false} />
            <View style={styles.movementText}>
              <T v="sm" w="semibold">
                Progress photo posted
              </T>
              <T size={px(12)} c={mutedFg(0.6)}>
                Saved to your journal for {dateLabel}.
              </T>
            </View>
            <Check size={sp(5)} color={colors.primary} strokeWidth={2} />
          </Rise>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(rem(1), insets.bottom) }]}>
        {/* "Progress photo" gives way to "View journal" once posted. */}
        <LayoutAnimationConfig skipEntering>
          <Animated.View key={posted ? "journal" : "photo"} entering={enter.swap} exiting={exit.swap} style={styles.footerSlot}>
            {!posted ? (
              <BarButton icon={<Camera size={sp(4)} color={colors.foreground} strokeWidth={2} />} onPress={() => setPhotoOpen(true)}>
                Progress photo
              </BarButton>
            ) : (
              <BarButton onPress={onOpenJournal}>View journal</BarButton>
            )}
          </Animated.View>
        </LayoutAnimationConfig>
        <BarButton accent trailing={<ArrowRight size={sp(4)} color={colors.primary} strokeWidth={2} />} onPress={onDone}>
          Done
        </BarButton>
      </View>

      <Sheet
        open={photoOpen}
        onClose={() => setPhotoOpen(false)}
        title={posted ? "Posted to your journal" : "Capture your progress"}
        subtitle={
          posted ? undefined : "Snap a quick progress photo while the pump is on. It posts straight to your journal."
        }
        accent={colors.primary}
      >
        <Swap swapKey={posted}>
          {posted ? (
            <View style={styles.postedSheet}>
              <CheckPop style={styles.postedCheck}>
                <Check size={sp(8)} color={colors.primary} strokeWidth={2} />
              </CheckPop>
              <T v="sm" c={mutedFg(0.7)} style={[styles.centerText, styles.postedNote]}>
                Your photo and today’s session are on your timeline.
              </T>
              <View style={styles.sheetButtons}>
                <BarButton height={sp(13)} onPress={onOpenJournal}>
                  View journal
                </BarButton>
                <BarButton accent height={sp(13)} onPress={onDone}>
                  Done
                </BarButton>
              </View>
            </View>
          ) : (
            <View>
              <View style={styles.frame}>
                <Svg width="100%" height="100%" style={styles.fill} pointerEvents="none">
                  <Defs>
                    <RadialGradient
                      id={frameId}
                      cx="0"
                      cy="0"
                      r="1"
                      gradientUnits="objectBoundingBox"
                      gradientTransform="translate(0.5 0.35) scale(0.75 0.9)"
                    >
                      <Stop offset="0" stopColor="#161c23" />
                      <Stop offset="0.75" stopColor="#07090c" />
                    </RadialGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill={`url(#${frameId})`} />
                </Svg>
                {stage === "preview" && previewUri ? (
                  <>
                    <PhotoReveal key={previewUri}>
                      <Image
                        source={{ uri: previewUri }}
                        style={styles.fill}
                        contentFit="cover"
                        transition={560}
                        accessibilityLabel="Your progress photo"
                      />
                    </PhotoReveal>
                    <Shutter key={previewUri} />
                    <LinearGradient
                      colors={["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0.45)", "rgba(0, 0, 0, 0.85)"]}
                      style={styles.photoCaption}
                    >
                      <T v="hudMicro" c={alpha(colors.primary, 0.9)}>
                        {dateLabel}
                      </T>
                      <T v="lg" w="semibold" c={colors.white} numberOfLines={1} style={styles.photoName}>
                        {sessionName}
                      </T>
                      <T size={px(12)} c={white(0.7)} tabular style={styles.movementMeta}>
                        {durationLabel} · {setsLabel} · {volumeLabel}
                      </T>
                    </LinearGradient>
                    {upload.status !== "idle" ? (
                      <Animated.View
                        key={upload.status}
                        entering={enter.fade}
                        exiting={exit.fade}
                        style={[
                          styles.uploadPill,
                          upload.status === "ready"
                            ? { backgroundColor: alpha(colors.primary, 0.85) }
                            : upload.status === "error"
                              ? { backgroundColor: alpha(colors.destructive, 0.85) }
                              : null,
                        ]}
                      >
                        {upload.status === "uploading" ? (
                          <ActivityIndicator size="small" color={white(0.85)} style={styles.uploadSpinner} />
                        ) : upload.status === "ready" ? (
                          <Check size={sp(3)} color={colors.primaryForeground} strokeWidth={2.5} />
                        ) : null}
                        <T
                          size={px(10)}
                          w="semibold"
                          c={upload.status === "ready" ? colors.primaryForeground : upload.status === "error" ? colors.white : white(0.85)}
                          style={styles.uploadText}
                        >
                          {upload.status === "uploading" ? "Uploading" : upload.status === "ready" ? "Ready" : "Upload failed"}
                        </T>
                      </Animated.View>
                    ) : null}
                  </>
                ) : (
                  <>
                    {/* Rule-of-thirds guides. */}
                    {[1, 2].map((n) => (
                      <View key={`v${n}`} style={[styles.guideV, { left: `${n * 33.333}%` }]} />
                    ))}
                    {[1, 2].map((n) => (
                      <View key={`h${n}`} style={[styles.guideH, { top: `${n * 33.333}%` }]} />
                    ))}
                    <View style={styles.figure}>
                      <PersonStanding size={sp(40)} color={white(0.07)} strokeWidth={1} />
                    </View>
                    <ScanLine />
                    <T size={px(11)} w="medium" c={white(0.45)} style={styles.frameHint}>
                      Same spot · same light · same pose
                    </T>
                  </>
                )}
                <View style={[styles.corner, styles.cornerTL]} />
                {stage === "preview" ? null : <View style={[styles.corner, styles.cornerTR]} />}
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
              </View>

              <Swap swapKey={stage === "preview"}>
                {stage === "preview" ? (
                  <View style={styles.controls}>
                    <View>
                      <T v="hudMicro" c={mutedFg(0.55)}>
                        Caption
                      </T>
                      <TextInput
                        value={caption}
                        onChangeText={setCaption}
                        maxLength={JOURNAL_CONTENT_MAX}
                        multiline
                        numberOfLines={2}
                        placeholder="How did it feel?"
                        placeholderTextColor={mutedFg(0.4)}
                        accessibilityLabel="Caption"
                        selectionColor={colors.primary}
                        keyboardAppearance="dark"
                        style={styles.caption}
                      />
                    </View>
                    {upload.status === "error" ? (
                      <Animated.View entering={enter.fade} exiting={exit.fade}>
                        <T size={px(12)} c={colors.destructive} accessibilityRole="alert">
                          {upload.message}
                        </T>
                      </Animated.View>
                    ) : null}
                    {postError ? (
                      <Animated.View entering={enter.fade} exiting={exit.fade}>
                        <T size={px(12)} c={colors.destructive} accessibilityRole="alert">
                          {postError}
                        </T>
                      </Animated.View>
                    ) : null}
                    <View style={styles.sheetButtons}>
                      <BarButton
                        height={sp(13)}
                        grow={false}
                        icon={<RotateCcw size={sp(4)} color={colors.foreground} strokeWidth={2} />}
                        onPress={retake}
                      >
                        Retake
                      </BarButton>
                      <BarButton
                        accent
                        height={sp(13)}
                        disabled={upload.status !== "ready" || posting}
                        icon={posting ? <ActivityIndicator size="small" color={colors.primary} /> : undefined}
                        onPress={() => void post()}
                      >
                        {posting ? "Posting" : "Post to journal"}
                      </BarButton>
                    </View>
                  </View>
                ) : (
                  <View style={styles.controls}>
                    <View style={styles.sheetButtons}>
                      <BarButton
                        accent
                        icon={<Camera size={sp(4.5)} color={colors.primary} strokeWidth={2} />}
                        onPress={() => void pick("camera")}
                      >
                        Take photo
                      </BarButton>
                      <BarButton
                        grow={false}
                        icon={<ImagePlus size={sp(4.5)} color={colors.foreground} strokeWidth={2} />}
                        onPress={() => void pick("library")}
                      >
                        Library
                      </BarButton>
                    </View>
                    {pickError ? (
                      <Animated.View entering={enter.fade} exiting={exit.fade}>
                        <T size={px(12)} c={colors.destructive} accessibilityRole="alert" style={styles.centerText}>
                          {pickError}
                        </T>
                      </Animated.View>
                    ) : null}
                    <Press onPress={() => setPhotoOpen(false)} pressedOpacity={0.6} hitSlop={8} style={styles.notToday}>
                      <T size={ui(13)} w="medium" c={mutedFg(0.6)}>
                        Not today
                      </T>
                    </Press>
                  </View>
                )}
              </Swap>
            </View>
          )}
        </Swap>
      </Sheet>
    </View>
  )
}

/** The recap's two button recipes: a quiet outline and the tinted accent CTA. */
function BarButton({
  children,
  onPress,
  accent = false,
  icon,
  trailing,
  height = sp(14),
  grow = true,
  disabled = false,
}: {
  children: ReactNode
  onPress: () => void
  accent?: boolean
  icon?: ReactNode
  trailing?: ReactNode
  height?: number
  /** False for a button that keeps its own width beside a growing one. */
  grow?: boolean
  disabled?: boolean
}) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      feedback={accent ? "medium" : "light"}
      style={[styles.barButton, { height }, grow ? styles.barGrow : styles.barFixed, accent ? styles.barAccent : null]}
    >
      {icon}
      <T v="sm" w="semibold" c={accent ? colors.primary : colors.foreground}>
        {children}
      </T>
      {trailing}
    </Press>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PAGE },
  fill: { ...absoluteFill },
  fillFlex: { flex: 1 },
  glow: { position: "absolute", left: 0, right: 0, top: 0, height: sp(80) },
  content: { paddingHorizontal: sp(5), paddingBottom: sp(6) },
  centerText: { textAlign: "center" },

  hero: { alignItems: "center" },
  mark: { width: sp(32), height: sp(32), alignItems: "center", justifyContent: "center" },
  ring: { ...absoluteFill, transform: [{ rotate: "-90deg" }] },
  burst: {
    position: "absolute",
    left: sp(3),
    right: sp(3),
    top: sp(3),
    bottom: sp(3),
    borderRadius: 9999,
    borderWidth: 2,
    borderColor: alpha(colors.primary, 0.6),
  },
  saved: { marginTop: sp(5) },
  titleWrap: { marginTop: sp(1.5) },
  title: { lineHeight: rem(2) * 1.25, letterSpacing: rem(2) * -0.025, textAlign: "center" },
  subtitle: { marginTop: sp(1) },

  stats: {
    flexDirection: "row",
    marginTop: sp(8),
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: white(0.07),
  },
  stat: { flex: 1, alignItems: "center", paddingHorizontal: sp(2), paddingVertical: sp(4) },
  statDivider: { borderLeftWidth: 1, borderLeftColor: white(0.07) },
  statValue: { lineHeight: rem(1.35) },
  statLabel: { marginTop: sp(2) },

  prLine: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(2), marginTop: sp(4) },

  movements: { marginTop: sp(7) },
  movementList: { marginTop: sp(2) },
  movement: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingVertical: sp(3) },
  movementDivider: { borderBottomWidth: 1, borderBottomColor: white(0.05) },
  movementText: { flex: 1, minWidth: 0 },
  movementMeta: { marginTop: sp(0.5) },
  prPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: 9999,
    backgroundColor: alpha(colors.primary, 0.15),
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(1),
  },
  prPillText: { textTransform: "uppercase", letterSpacing: px(10) * 0.05 },

  posted: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    marginTop: sp(7),
    paddingTop: sp(5),
    borderTopWidth: 1,
    borderTopColor: white(0.07),
  },
  postedThumb: { width: sp(14), height: sp(14), borderRadius: radius.xl },

  footer: {
    flexDirection: "row",
    gap: sp(2.5),
    paddingHorizontal: sp(5),
    paddingTop: sp(3),
    borderTopWidth: 1,
    borderTopColor: white(0.06),
    backgroundColor: alpha(PAGE, 0.95),
  },
  barButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
  },
  barGrow: { flex: 1 },
  footerSlot: { flex: 1, flexDirection: "row" },
  barFixed: { paddingHorizontal: sp(5) },
  barAccent: { borderColor: alpha(colors.primary, 0.25), backgroundColor: alpha(colors.primary, 0.1) },

  postedSheet: { alignItems: "center", paddingVertical: sp(2) },
  postedCheck: {
    width: sp(16),
    height: sp(16),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: alpha(colors.primary, 0.15),
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.4),
    boxShadow: "0 0 40px -8px rgba(196, 214, 50, 0.5)",
  },
  postedNote: { marginTop: sp(4) },
  sheetButtons: { flexDirection: "row", gap: sp(2.5), alignSelf: "stretch" },

  frame: {
    alignSelf: "center",
    width: "100%",
    maxWidth: rem(20),
    aspectRatio: 4 / 5,
    overflow: "hidden",
    borderRadius: rem(1.6),
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: "#07090c",
  },
  guideV: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: white(0.02) },
  guideH: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: white(0.02) },
  figure: { position: "absolute", left: 0, right: 0, top: 0, height: "88%", alignItems: "center", justifyContent: "center" },
  scan: { position: "absolute", left: "8%", right: "8%", height: 1, boxShadow: "0 0 14px rgba(196, 214, 50, 0.6)" },
  shutter: { backgroundColor: colors.white },
  frameHint: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: sp(5),
    textAlign: "center",
    letterSpacing: px(11) * 0.025,
  },
  photoCaption: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: sp(4),
    paddingBottom: sp(4),
    paddingTop: sp(14),
  },
  photoName: { marginTop: sp(1) },
  uploadPill: {
    position: "absolute",
    right: sp(3),
    top: sp(3),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: 9999,
    backgroundColor: "rgba(0, 0, 0, 0.55)",
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(1),
  },
  uploadSpinner: { transform: [{ scale: 0.6 }], width: sp(3), height: sp(3) },
  uploadText: { textTransform: "uppercase", letterSpacing: px(10) * 0.05 },
  corner: { position: "absolute", width: sp(7), height: sp(7), borderColor: alpha(colors.primary, 0.8) },
  cornerTL: { left: sp(3), top: sp(3), borderLeftWidth: 2, borderTopWidth: 2, borderTopLeftRadius: radius.xl },
  cornerTR: { right: sp(3), top: sp(3), borderRightWidth: 2, borderTopWidth: 2, borderTopRightRadius: radius.xl },
  cornerBL: { left: sp(3), bottom: sp(3), borderLeftWidth: 2, borderBottomWidth: 2, borderBottomLeftRadius: radius.xl },
  cornerBR: { right: sp(3), bottom: sp(3), borderRightWidth: 2, borderBottomWidth: 2, borderBottomRightRadius: radius.xl },

  controls: { marginTop: sp(5), gap: sp(3) },
  caption: {
    marginTop: sp(1.5),
    paddingTop: 0,
    paddingBottom: sp(2),
    borderBottomWidth: 1,
    borderBottomColor: white(0.1),
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: ui(15),
    lineHeight: ui(15) * 1.375,
    minHeight: 15 * 1.375 * 2 + sp(2),
    textAlignVertical: "top",
    outlineWidth: 0,
  },
  notToday: { alignSelf: "center", paddingVertical: sp(2) },
})
