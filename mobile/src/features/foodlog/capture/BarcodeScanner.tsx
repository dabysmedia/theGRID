/**
 * Port of the web's BarcodeScanner.tsx: a card pinned to the foot of the space
 * it is given, over a dimmed backdrop, with the live camera in a 4:3 window, a
 * scan frame with a sweeping line, the flashlight toggle, and the "or enter it"
 * fallback for typing the number. It reads EAN-13, EAN-8, UPC-A, UPC-E and
 * Code 128 with expo-camera, and hands the digits to `onDetected` once.
 *
 * The web asks the browser for the camera; here the system permission prompt is
 * raised on mount, and a refusal shows the web's wording with a way into
 * Settings. Where there is no camera to use (the browser build) the camera
 * window says so and the number is typed instead.
 */
import { CameraView, useCameraPermissions, type BarcodeScanningResult, type BarcodeSettings } from "expo-camera"
import { LinearGradient } from "expo-linear-gradient"
import { Flashlight, Keyboard as KeyboardIcon, ScanBarcode, X } from "lucide-react-native"
import { useEffect, useId, useRef, useState } from "react"
import {
  ActivityIndicator,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
} from "react-native"
import Animated, {
  Easing,
  FadeIn,
  LayoutAnimationConfig,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated"
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg"

import { CaptureButton } from "~/features/foodlog/capture/parts"
import { TintSwap } from "~/features/profile/motion"
import { alpha, colors, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { haptic } from "~/ui/haptics"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"
import { ease, enter, exit, timing, useMotionReduced } from "~/ui/motion"

export type BarcodeScannerProps = {
  onClose: () => void
  onDetected: (barcode: string) => void
}

/** The formats on food packaging (the web's reader accepts these too). */
const SCANNER_SETTINGS: BarcodeSettings = { barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "code128"] }

/** The browser build has no camera to scan with: the number is typed there. */
const CAMERA_SUPPORTED = Platform.OS !== "web"

const VALID_BARCODE = /^\d{4,18}$/

// The web's wording for each way the camera can fail (cameraMessage()).
const MESSAGE_BLOCKED = "Camera access was blocked. Allow camera access or enter the barcode below."
const MESSAGE_NO_CAMERA = "No camera was found on this device. Enter the barcode below instead."
const MESSAGE_FAILED = "The camera could not start. You can still enter the barcode below."

export function BarcodeScanner({ onClose, onDetected }: BarcodeScannerProps) {
  const [permission, requestPermission, getPermission] = useCameraPermissions()
  const handledRef = useRef(false)
  const askedRef = useRef(false)
  const [found, setFound] = useState(false)
  const [cameraReady, setCameraReady] = useState(false)
  const [mountFailed, setMountFailed] = useState(false)
  const [manualBarcode, setManualBarcode] = useState("")
  const [torchOn, setTorchOn] = useState(false)
  const [inputFocused, setInputFocused] = useState(false)
  const [box, setBox] = useState({ width: 0, height: 0 })

  const granted = permission?.granted === true
  const undetermined = permission != null && !granted && permission.status === "undetermined"

  // Ask once, as the web does by opening the camera straight away.
  useEffect(() => {
    if (!CAMERA_SUPPORTED || !undetermined || askedRef.current) return
    askedRef.current = true
    void requestPermission()
  }, [undetermined, requestPermission])

  // Coming back from Settings with the camera allowed.
  useEffect(() => {
    if (!CAMERA_SUPPORTED) return
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void getPermission()
    })
    return () => subscription.remove()
  }, [getPermission])

  const error = !CAMERA_SUPPORTED
    ? MESSAGE_NO_CAMERA
    : mountFailed
      ? MESSAGE_FAILED
      : permission != null && !granted && !undetermined
        ? MESSAGE_BLOCKED
        : null
  const status: "starting" | "scanning" | "found" | "error" = found
    ? "found"
    : error
      ? "error"
      : granted && cameraReady
        ? "scanning"
        : "starting"

  function finish(rawBarcode: string) {
    const barcode = rawBarcode.replace(/\D/g, "")
    // The camera reports the same code many times a second: only the first read counts.
    if (!VALID_BARCODE.test(barcode) || handledRef.current) return
    handledRef.current = true
    Keyboard.dismiss()
    setTorchOn(false)
    setFound(true)
    haptic("success")
    setTimeout(() => onDetected(barcode), 220)
  }

  function onLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout
    if (Math.abs(width - box.width) > 0.5 || Math.abs(height - box.height) > 0.5) setBox({ width, height })
  }

  // `inset-x-[10%] top-1/2 aspect-[2.25/1] -translate-y-1/2`
  const frameWidth = box.width * 0.8
  const frameHeight = frameWidth / 2.25
  const frameLeft = box.width * 0.1
  const frameTop = (box.height - frameHeight) / 2
  const blocked = error === MESSAGE_BLOCKED

  return (
    <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={styles.card} accessibilityViewIsModal>
        <LinearGradient colors={["rgba(26, 32, 38, 0.96)", "rgba(8, 12, 16, 0.94)"]} style={absoluteFill} />
        <View style={styles.header}>
          <View style={styles.headerLead}>
            <View style={styles.headerChip}>
              <ScanBarcode size={sp(4.5)} color={colors.primary} strokeWidth={2} />
            </View>
            <View>
              <T v="sm" w="semibold" accessibilityRole="header">
                Scan a barcode
              </T>
              <T size={px(10)} c={mutedFg(0.55)}>
                Powered by Open Food Facts
              </T>
            </View>
          </View>
          <Press onPress={onClose} accessibilityLabel="Close barcode scanner" style={styles.close} hitSlop={4} pressedOpacity={0.6}>
            <X size={sp(4.5)} color={mutedFg(0.7)} strokeWidth={2} />
          </Press>
        </View>

        <View style={styles.body}>
          <View style={styles.camera} onLayout={onLayout}>
            {CAMERA_SUPPORTED && granted && !mountFailed ? (
              <CameraView
                style={absoluteFill}
                facing="back"
                active={!found}
                enableTorch={torchOn}
                barcodeScannerSettings={SCANNER_SETTINGS}
                onBarcodeScanned={found ? undefined : (result: BarcodeScanningResult) => finish(result.data)}
                onCameraReady={() => setCameraReady(true)}
                onMountError={() => setMountFailed(true)}
                accessibilityLabel="Camera preview"
              />
            ) : null}

            {box.width > 0 ? (
              <>
                <FrameShade width={box.width} height={box.height} x={frameLeft} y={frameTop} w={frameWidth} h={frameHeight} />
                <View
                  pointerEvents="none"
                  style={[styles.frame, { left: frameLeft, top: frameTop, width: frameWidth, height: frameHeight }]}
                >
                  <ScanLine frameHeight={frameHeight} />
                  <View style={[styles.corner, styles.cornerTopLeft]} />
                  <View style={[styles.corner, styles.cornerTopRight]} />
                  <View style={[styles.corner, styles.cornerBottomLeft]} />
                  <View style={[styles.corner, styles.cornerBottomRight]} />
                </View>
              </>
            ) : null}

            {/* Each state of the camera window fades over the last instead of cutting in. */}
            <LayoutAnimationConfig skipEntering>
              {status === "starting" ? (
                <Animated.View
                  exiting={exit.fade}
                  style={[styles.overlay, styles.overlayStarting]}
                  accessibilityLiveRegion="polite"
                >
                  <ActivityIndicator color={colors.primary} />
                  <T v="xs" w="medium" c={colors.white}>
                    Starting camera…
                  </T>
                </Animated.View>
              ) : null}
              {status === "found" ? (
                <Animated.View
                  entering={overlayIn}
                  style={[styles.overlay, styles.overlayFound]}
                  accessibilityLiveRegion="polite"
                >
                  <Animated.View entering={enter.pop} style={styles.foundMark}>
                    <T v="xl" w="extrabold" c={colors.primaryForeground}>
                      ✓
                    </T>
                  </Animated.View>
                  <T v="sm" w="semibold" c={colors.white}>
                    Barcode found
                  </T>
                </Animated.View>
              ) : null}
              {status === "error" ? (
                <Animated.View entering={enter.fade} exiting={exit.fade} style={[styles.overlay, styles.overlayError]}>
                  <T v="xs" c={white(0.7)} style={styles.errorText} accessibilityRole="alert">
                    {error}
                  </T>
                  {blocked ? (
                    <CaptureButton
                      size="xs"
                      onPress={() => {
                        if (permission?.canAskAgain) void requestPermission()
                        else void Linking.openSettings()
                      }}
                    >
                      {permission?.canAskAgain ? "Allow camera" : "Open Settings"}
                    </CaptureButton>
                  ) : null}
                </Animated.View>
              ) : null}

              {status === "scanning" ? (
                <Animated.View entering={enter.fade} exiting={exit.fade} style={styles.torchSlot}>
                  <Press
                    onPress={() => setTorchOn((on) => !on)}
                    accessibilityLabel={torchOn ? "Turn flashlight off" : "Turn flashlight on"}
                    accessibilityState={{ selected: torchOn }}
                    style={styles.torch}
                  >
                    <TintSwap
                      on={torchOn}
                      duration={180}
                      style={styles.torchIcon}
                      render={(lit) => (
                        <Flashlight
                          size={sp(4.5)}
                          color={lit ? colors.primary : colors.white}
                          fill={lit ? colors.primary : "none"}
                          strokeWidth={2}
                        />
                      )}
                    />
                  </Press>
                </Animated.View>
              ) : null}
            </LayoutAnimationConfig>
          </View>

          <T size={px(11)} c={mutedFg(0.65)} style={styles.hint}>
            Center the package barcode inside the frame. It will scan automatically.
          </T>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <T size={px(9)} w="semibold" c={mutedFg(0.4)} style={styles.dividerText}>
              or enter it
            </T>
            <View style={styles.dividerLine} />
          </View>

          <View style={styles.form}>
            <View style={styles.inputWrap}>
              <KeyboardIcon size={sp(4)} color={mutedFg(0.45)} strokeWidth={2} style={styles.inputIcon} />
              <TextInput
                value={manualBarcode}
                onChangeText={(value) => setManualBarcode(value.replace(/\D/g, "").slice(0, 18))}
                onSubmitEditing={() => finish(manualBarcode)}
                keyboardType="number-pad"
                inputMode="numeric"
                autoComplete="off"
                autoCorrect={false}
                maxLength={18}
                placeholder="UPC / EAN number"
                placeholderTextColor={mutedFg(0.6)}
                selectionColor={colors.primary}
                keyboardAppearance="dark"
                accessibilityLabel="Barcode number"
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                style={[styles.input, inputFocused ? styles.inputFocused : null]}
              />
            </View>
            <CaptureButton onPress={() => finish(manualBarcode)} disabled={!VALID_BARCODE.test(manualBarcode) || found}>
              Look up
            </CaptureButton>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  )
}

/**
 * The darkening over the camera: the web's radial vignette
 * (`transparent 44%` → `rgba(0,0,0,0.5) 72%`) and the 16% shade outside the
 * scan frame (its `0 0 0 999px` shadow).
 */
function FrameShade({ width, height, x, y, w, h }: { width: number; height: number; x: number; y: number; w: number; h: number }) {
  const id = useId()
  const r = radius["2xl"]
  const hole =
    `M${x + r},${y} H${x + w - r} A${r},${r} 0 0 1 ${x + w},${y + r} V${y + h - r} A${r},${r} 0 0 1 ${x + w - r},${y + h} ` +
    `H${x + r} A${r},${r} 0 0 1 ${x},${y + h - r} V${y + r} A${r},${r} 0 0 1 ${x + r},${y} Z`
  return (
    <Svg width="100%" height="100%" style={absoluteFill} pointerEvents="none">
      <Defs>
        <RadialGradient id={id} cx="0.5" cy="0.5" r="0.7071" gradientUnits="objectBoundingBox">
          <Stop offset="0" stopColor="#000" stopOpacity={0} />
          <Stop offset="0.44" stopColor="#000" stopOpacity={0} />
          <Stop offset="0.72" stopColor="#000" stopOpacity={0.5} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill={`url(#${id})`} />
      <Path d={`M0,0 H${width} V${height} H0 Z ${hole}`} fill="#000" fillOpacity={0.16} fillRule="evenodd" />
    </Svg>
  )
}

/** "Barcode found" lands quickly: the sheet moves on 220ms after a read. */
const overlayIn = FadeIn.duration(timing.fast.duration).easing(ease)

/**
 * `.barcode-scan-line`: sweeps 12% → 88% of the frame and back every 2.4s,
 * brightening on the way down. With motion reduced it rests across the middle.
 */
function ScanLine({ frameHeight }: { frameHeight: number }) {
  const reduced = useMotionReduced()
  const sweep = useSharedValue(0)
  useEffect(() => {
    if (reduced) {
      cancelAnimation(sweep)
      return
    }
    sweep.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.bezier(0.45, 0, 0.55, 1) }), -1, true)
    return () => cancelAnimation(sweep)
  }, [sweep, reduced])
  const animated = useAnimatedStyle(() =>
    reduced
      ? { opacity: 1, transform: [{ translateY: frameHeight * 0.5 }] }
      : { opacity: 0.45 + sweep.value * 0.55, transform: [{ translateY: frameHeight * (0.12 + sweep.value * 0.76) }] },
  )
  return <Animated.View style={[styles.scanLine, animated]} />
}

const CORNER = sp(6)

const styles = StyleSheet.create({
  // fixed inset-0 flex items-end justify-center bg-black/80 p-2
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    alignItems: "center",
    padding: sp(2),
    backgroundColor: "rgba(0, 0, 0, 0.8)",
  },
  // glass-strong w-full max-w-md overflow-hidden rounded-[1.75rem] border border-white/10
  card: {
    width: "100%",
    maxWidth: rem(28),
    overflow: "hidden",
    borderRadius: rem(1.75),
    borderWidth: 1,
    borderColor: white(0.1),
    boxShadow: "0 28px 90px rgba(0, 0, 0, 0.75)",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: sp(4),
    paddingVertical: sp(3.5),
    borderBottomWidth: 1,
    borderBottomColor: white(0.07),
  },
  headerLead: { flexDirection: "row", alignItems: "center", gap: sp(2.5), flexShrink: 1 },
  headerChip: {
    width: sp(9),
    height: sp(9),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.2),
    backgroundColor: alpha(colors.primary, 0.1),
  },
  close: { width: sp(10), height: sp(10), alignItems: "center", justifyContent: "center", borderRadius: radius.xl },
  body: { padding: sp(3.5) },
  // relative aspect-[4/3] overflow-hidden rounded-2xl border border-white/10 bg-black
  camera: {
    aspectRatio: 4 / 3,
    overflow: "hidden",
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: "#000",
  },
  frame: {
    position: "absolute",
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.65),
  },
  scanLine: {
    position: "absolute",
    left: sp(3),
    right: sp(3),
    top: 0,
    height: 1,
    backgroundColor: colors.primary,
    boxShadow: "0 0 12px 2px rgba(200, 255, 0, 0.75)",
  },
  corner: { position: "absolute", width: CORNER, height: CORNER, borderColor: colors.primary },
  cornerTopLeft: { left: -1, top: -1, borderLeftWidth: 2, borderTopWidth: 2, borderTopLeftRadius: radius["2xl"] },
  cornerTopRight: { right: -1, top: -1, borderRightWidth: 2, borderTopWidth: 2, borderTopRightRadius: radius["2xl"] },
  cornerBottomLeft: { left: -1, bottom: -1, borderLeftWidth: 2, borderBottomWidth: 2, borderBottomLeftRadius: radius["2xl"] },
  cornerBottomRight: { right: -1, bottom: -1, borderRightWidth: 2, borderBottomWidth: 2, borderBottomRightRadius: radius["2xl"] },
  overlay: { ...absoluteFill, alignItems: "center", justifyContent: "center", gap: sp(2) },
  overlayStarting: { backgroundColor: "rgba(0, 0, 0, 0.55)" },
  overlayFound: { backgroundColor: alpha(colors.primary, 0.2) },
  overlayError: { backgroundColor: "rgba(0, 0, 0, 0.8)", paddingHorizontal: sp(8), gap: sp(3) },
  errorText: { textAlign: "center", lineHeight: rem(0.75) * 1.625 },
  foundMark: {
    width: sp(14),
    height: sp(14),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  torchSlot: { position: "absolute", right: sp(3), bottom: sp(3) },
  torchIcon: { alignItems: "center", justifyContent: "center" },
  torch: {
    width: sp(11),
    height: sp(11),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: "rgba(0, 0, 0, 0.55)",
  },
  hint: { marginTop: sp(3), textAlign: "center", lineHeight: px(11) * 1.625 },
  divider: { flexDirection: "row", alignItems: "center", gap: sp(2), marginVertical: sp(3) },
  dividerLine: { flex: 1, height: 1, backgroundColor: white(0.07) },
  dividerText: { textTransform: "uppercase", letterSpacing: px(9) * 0.14 },
  form: { flexDirection: "row", gap: sp(2) },
  inputWrap: { flex: 1, minWidth: 0, height: sp(12), justifyContent: "center" },
  inputIcon: { position: "absolute", left: sp(3), zIndex: 1 },
  // h-12 border-white/10 bg-black/25 pl-9 text-base tabular-nums tracking-[0.08em]
  input: {
    flex: 1,
    paddingLeft: sp(9),
    paddingRight: sp(3),
    paddingVertical: 0,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: "rgba(0, 0, 0, 0.25)",
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: rem(1),
    fontVariant: ["tabular-nums"],
    letterSpacing: rem(1) * 0.08,
    outlineWidth: 0,
  },
  // focus-visible:border-primary/50 focus-visible:bg-white/[0.05]
  inputFocused: { borderColor: alpha(colors.primary, 0.5) },
})
