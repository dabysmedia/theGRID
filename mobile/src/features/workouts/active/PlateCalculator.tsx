/**
 * The plate calculator of the live workout (src/components/workouts/PlateCalculatorDialog.tsx): set a total,
 * see the stack to load on each side of the bar, and write the loadable weight back into the set.
 *
 * Motion follows the web: each plate slides onto the sleeve and grows to height (`plate-calc-plate-in`, 720ms,
 * staggered 65ms), and the bar options shade between states (`transition-colors`). The dialog stays on screen
 * while it closes.
 */
import {
  BAR_WEIGHT_OPTIONS_LB,
  calculatePlatesPerSide,
  closestLoadableTotal,
  formatPlateSummary,
  groupPlatesPerSide,
  PLATE_COLORS_LB,
} from "@/lib/plate-calculator"
import { LinearGradient } from "expo-linear-gradient"
import { Calculator, Minus, Plus, Scale } from "lucide-react-native"
import { useEffect, useState } from "react"
import { ScrollView, StyleSheet, TextInput, View } from "react-native"
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated"

import { alpha, colors, fg, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { easeOut } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { fontFamily, T } from "~/ui/Text"

import { TintLayer, type Tint } from "../motion"
import { loadBarWeightLb, saveBarWeightLb } from "./storage"
import { AwDialog, DialogButton, lime } from "./ui"

export type PlateCalculatorProps = {
  /** False once the caller has dismissed it: it stays mounted a moment so the dialog can close. */
  open?: boolean
  initialWeight: number | null
  onApply: (weightLb: number) => void
  onClose: () => void
}

const LIME_TEXT = "#dce95c"
const AMBER_300 = "#fcd34d"
const SLATE_500 = "#64748b"
const PLATE_PAIRS = [2.5, 5, 10, 25, 35, 45] as const
const COLLAR_WIDTH = 16

const PLATE_HEIGHT_LB: Record<number, number> = { 45: 132, 35: 124, 25: 112, 10: 98, 5: 88, 2.5: 80 }
const PLATE_WIDTH_LB: Record<number, number> = { 45: 34, 35: 32, 25: 29, 10: 25, 5: 23, 2.5: 20 }

/** `color-mix(in srgb, <hex> <pct>%, <other>)` for two #rrggbb colours. */
function mix(hex: string, share: number, other: string): string {
  const parse = (value: string) => {
    const n = parseInt(value.slice(1), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const a = parse(hex)
  const b = parse(other)
  return `#${a.map((c, i) => Math.round(c * share + b[i] * (1 - share)).toString(16).padStart(2, "0")).join("")}`
}

export function PlateCalculator({ open = true, initialWeight, onApply, onClose }: PlateCalculatorProps) {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const [targetWeight, setTargetWeight] = useState(() =>
    initialWeight != null && Number.isFinite(initialWeight) && initialWeight > 0 ? String(initialWeight) : "",
  )
  const [barWeight, setBarWeight] = useState(() => loadBarWeightLb())
  const [focused, setFocused] = useState(false)

  const targetNum = parseFloat(targetWeight)
  const loadableTarget = Number.isFinite(targetNum) && targetNum > 0 ? closestLoadableTotal(targetNum, barWeight) : null
  const result = loadableTarget != null ? calculatePlatesPerSide(loadableTarget, barWeight) : null
  const plateGroups = result?.ok === true ? groupPlatesPerSide(result.perSide) : []

  function bumpTarget(delta: number) {
    setTargetWeight(String(closestLoadableTotal((loadableTarget ?? barWeight) + delta, barWeight)))
  }

  function selectBarWeight(lb: number) {
    setBarWeight(lb)
    saveBarWeightLb(lb)
  }

  return (
    <AwDialog open={mounted && open} onClose={onClose} label="Plate calculator" closeButton maxWidth={rem(28)}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.headerIcon}>
            <Calculator size={sp(4)} color={LIME_TEXT} strokeWidth={2} />
          </View>
          <View>
            <T v="hudMicro" c={lime(0.7)}>
              Loadout
            </T>
            <T v="base" w="semibold" accessibilityRole="header" style={styles.title}>
              Plate calculator
            </T>
          </View>
        </View>
        <T v="sm" c={colors.mutedForeground}>
          Set the total and build the same stack on both sides.
        </T>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.panel}>
          <View style={styles.panelHead}>
            <T v="hudCaption">Target total</T>
            <T v="hudMicro" c={mutedFg(0.45)}>
              Pounds
            </T>
          </View>
          <View style={styles.targetRow}>
            <Press onPress={() => bumpTarget(-5)} style={styles.step} accessibilityLabel="Decrease weight by 5 lb">
              <Minus size={sp(5)} color={colors.foreground} strokeWidth={2} />
            </Press>
            <TextInput
              value={targetWeight}
              onChangeText={(text) => setTargetWeight(text.replace(/,/g, ".").replace(/[^0-9.]/g, ""))}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              placeholder={String(barWeight)}
              placeholderTextColor={mutedFg(0.45)}
              keyboardType="decimal-pad"
              inputMode="decimal"
              keyboardAppearance="dark"
              selectTextOnFocus
              selectionColor={colors.primary}
              maxLength={7}
              maxFontSizeMultiplier={1.25}
              accessibilityLabel="Target total weight in pounds"
              style={[styles.target, focused ? styles.targetFocused : null]}
            />
            <Press onPress={() => bumpTarget(5)} style={styles.step} accessibilityLabel="Increase weight by 5 lb">
              <Plus size={sp(5)} color={colors.foreground} strokeWidth={2} />
            </Press>
          </View>
        </View>

        <BarbellLoadGraphic
          plates={result?.ok ? result.perSide : []}
          totalWeight={result?.ok ? result.totalWeight : null}
          barWeight={barWeight}
        />

        <View style={styles.group}>
          <View style={styles.panelHeadTight}>
            <T v="hudCaption">Add a plate pair</T>
            <T v="hudMicro" c={mutedFg(0.45)}>
              One per side
            </T>
          </View>
          <View style={styles.pairs}>
            {PLATE_PAIRS.map((plate) => (
              <Press
                key={plate}
                onPress={() => bumpTarget(plate * 2)}
                pressedScale={0.96}
                style={styles.pair}
                accessibilityLabel={`Add one ${plate} pound plate per side`}
              >
                <View style={[styles.pairSwatch, { backgroundColor: PLATE_COLORS_LB[plate] ?? SLATE_500 }]} />
                <T size={px(10)} w="semibold" tabular c={mutedFg(0.7)} style={styles.pairLabel}>
                  {plate}
                </T>
              </Press>
            ))}
          </View>
        </View>

        <View>
          <T v="hudCaption" style={styles.barTitle}>
            Bar
          </T>
          <View style={styles.pairs}>
            {BAR_WEIGHT_OPTIONS_LB.map((lb) => {
              const selected = barWeight === lb
              return (
                <Press
                  key={lb}
                  onPress={() => selectBarWeight(lb)}
                  pressedScale={0.97}
                  style={styles.bar}
                  accessibilityState={{ selected }}
                >
                  <TintLayer on={selected} off={BAR_IDLE} onTint={BAR_SELECTED} radius={radius.xl} />
                  <T v="xs" w="semibold" tabular c={selected ? LIME_TEXT : mutedFg(0.65)}>
                    {lb} lb
                  </T>
                </Press>
              )
            })}
          </View>
        </View>

        <View style={styles.result}>
          <LinearGradient
            colors={[white(0.035), "transparent"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.cover}
          />
          <View style={styles.resultHead}>
            <Scale size={sp(3.5)} color={lime(0.7)} strokeWidth={2} />
            <T v="hudCaption">Per side</T>
          </View>
          {result?.ok ? (
            <>
              {plateGroups.length === 0 ? (
                <T v="base" w="medium" c={fg(0.9)} style={styles.resultLine}>
                  Bar only
                </T>
              ) : (
                <View style={styles.chips}>
                  {plateGroups.map(({ weight, count }) => (
                    <View key={weight} style={styles.chip}>
                      <View style={[styles.chipSwatch, { backgroundColor: PLATE_COLORS_LB[weight] ?? SLATE_500 }]} />
                      <T v="sm" w="bold" tabular>
                        {weight}
                        {count > 1 ? (
                          <T v="xs" w="semibold" c={mutedFg(0.7)}>
                            {" "}
                            ×{count}
                          </T>
                        ) : null}
                      </T>
                    </View>
                  ))}
                </View>
              )}
              {Number.isFinite(targetNum) && targetNum > 0 && Math.abs(targetNum - result.totalWeight) > 0.001 ? (
                <T v="xs" w="medium" c={alpha(AMBER_300, 0.85)} style={styles.resultNote}>
                  {targetNum} lb can&apos;t be loaded exactly — closest is {result.totalWeight} lb.
                </T>
              ) : null}
              <T v="xs" c={mutedFg(0.65)} style={styles.resultNote}>
                {formatPlateSummary(result.perSide)} · {barWeight} lb bar ·{" "}
                <T v="xs" w="semibold" c={fg(0.85)}>
                  {result.totalWeight} lb total
                </T>
              </T>
            </>
          ) : result?.ok === false ? (
            <T v="sm" c={mutedFg(0.7)} style={styles.resultMessage}>
              {result.reason === "too_light"
                ? `Weight must be at least ${barWeight} lb (empty bar).`
                : result.reason === "not_loadable"
                  ? result.shortByLb != null
                    ? `Can't load exactly — add ${result.shortByLb} lb more (2.5 lb increments).`
                    : "Can't load exactly with standard plates."
                  : "Enter a target weight above the bar."}
            </T>
          ) : (
            <T v="sm" c={mutedFg(0.55)} style={styles.resultLine}>
              Enter weight to see plates.
            </T>
          )}
        </View>
      </ScrollView>

      <View style={[styles.footer, styles.footerPad]}>
        <DialogButton variant="outline" onPress={onClose}>
          <T v="base" w="medium">
            Cancel
          </T>
        </DialogButton>
        <DialogButton
          variant="glass"
          disabled={!result?.ok}
          onPress={() => {
            if (!result?.ok) return
            onApply(result.totalWeight)
          }}
        >
          <T v="base" w="medium" c={colors.primary}>
            Apply weight
          </T>
        </DialogButton>
      </View>
    </AwDialog>
  )
}

/** The loaded bar: collar and plates centred, the bar running in from the left and the sleeve out to the right. */
function BarbellLoadGraphic({
  plates,
  totalWeight,
  barWeight,
}: {
  plates: number[]
  totalWeight: number | null
  barWeight: number
}) {
  const [width, setWidth] = useState(0)
  const stackWidth = plates.reduce((sum, weight) => sum + Math.max(1, (PLATE_WIDTH_LB[weight] ?? 10) - 2), 0)
  // The collar and plates sit in the middle 54% of the panel, which clips the sleeve.
  const windowLeft = width * 0.23
  const windowWidth = width * 0.54
  const collarLeft = windowWidth / 2 - (stackWidth / 2 + COLLAR_WIDTH)

  return (
    <View style={styles.graphic} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={styles.graphicHead}>
        <View>
          <T v="hudMicro" c={mutedFg(0.55)}>
            Loaded bar
          </T>
          <T v="xl" w="semibold" tabular c={fg(0.95)} style={styles.graphicTotal}>
            {totalWeight != null ? totalWeight : barWeight}
            <T size={px(10)} w="medium" c={mutedFg(0.45)} style={styles.graphicUnit}>
              {" "}
              LB
            </T>
          </T>
        </View>
        <View style={styles.graphicChip}>
          <T v="hudMicro" c={alpha(LIME_TEXT, 0.75)}>
            {plates.length > 0 ? `${plates.length} plate${plates.length === 1 ? "" : "s"} shown` : "Bar only"}
          </T>
        </View>
      </View>

      {width > 0 ? (
        <>
          <View style={[styles.shaft, { width: Math.max(0, windowLeft + collarLeft + 24) }]} />
          <View style={[styles.window, { left: windowLeft, width: windowWidth }]}>
            <LinearGradient
              colors={["rgba(203, 213, 225, 0.8)", "rgba(100, 116, 139, 0.85)", "#1e293b"]}
              style={[styles.sleeve, { left: collarLeft, width: stackWidth + COLLAR_WIDTH + 72 }]}
            />
            <View style={[styles.stack, { left: collarLeft }]}>
              <LinearGradient
                colors={["#475569", "rgba(226, 232, 240, 0.85)", "#334155"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.collar}
              />
              {plates.map((weight, index) => (
                <Plate key={`${weight}-${index}`} weight={weight} index={index} />
              ))}
            </View>
          </View>
        </>
      ) : null}
      <LinearGradient
        colors={["transparent", lime(0.35), "transparent"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.graphicLine}
      />
    </View>
  )
}

/** One plate, sliding onto the sleeve after the one before it (the web's `plate-calc-plate`). */
function Plate({ weight, index }: { weight: number; index: number }) {
  const settle = useSharedValue(0)
  useEffect(() => {
    settle.value = withDelay(
      90 + index * 65,
      withTiming(1, { duration: 720, easing: easeOut, reduceMotion: ReduceMotion.System }),
      ReduceMotion.System,
    )
  }, [index, settle])
  const motion = useAnimatedStyle(() => ({
    opacity: settle.value,
    transform: [{ translateX: (1 - settle.value) * 14 }, { scaleY: 0.82 + settle.value * 0.18 }],
  }))
  const color = PLATE_COLORS_LB[weight] ?? SLATE_500
  const plateWidth = PLATE_WIDTH_LB[weight] ?? 10
  return (
    <Animated.View style={[styles.plate, { width: plateWidth, height: PLATE_HEIGHT_LB[weight] ?? 54 }, motion]}>
      <LinearGradient
        colors={[mix(color, 0.7, "#000000"), color, mix(color, 0.75, "#ffffff")]}
        locations={[0, 0.48, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.cover}
      />
      <T maxFontSizeMultiplier={1} style={[styles.plateLabel, { fontSize: plateWidth < 18 ? px(6) : px(8) }]}>
        {weight}
      </T>
    </Animated.View>
  )
}

const BAR_IDLE: Tint = { background: white(0.02), border: white(0.07) }
const BAR_SELECTED: Tint = { background: lime(0.1), border: lime(0.35) }

const styles = StyleSheet.create({
  header: { gap: sp(2), paddingLeft: sp(4), paddingRight: sp(12), paddingTop: sp(4), paddingBottom: sp(3) },
  headerRow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  headerIcon: {
    width: sp(9),
    height: sp(9),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: lime(0.2),
    backgroundColor: lime(0.1),
    alignItems: "center",
    justifyContent: "center",
  },
  title: { marginTop: sp(0.5) },
  scroll: { flexShrink: 1 },
  body: { gap: sp(4), paddingHorizontal: sp(4), paddingBottom: sp(4) },
  panel: { borderRadius: radius["2xl"], borderWidth: 1, borderColor: white(0.07), backgroundColor: white(0.025), padding: sp(3) },
  panelHead: { marginBottom: sp(2), flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  panelHeadTight: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: sp(3) },
  targetRow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  step: {
    width: sp(12),
    height: sp(12),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
    alignItems: "center",
    justifyContent: "center",
  },
  target: {
    flex: 1,
    minWidth: 0,
    height: sp(14),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: lime(0.25),
    backgroundColor: "rgba(0, 0, 0, 0.25)",
    padding: 0,
    textAlign: "center",
    fontFamily: fontFamily.semibold,
    fontSize: rem(1.5),
    fontVariant: ["tabular-nums"],
    color: colors.foreground,
  },
  targetFocused: { borderColor: lime(0.5) },
  group: { gap: sp(2) },
  pairs: { flexDirection: "row", gap: sp(1.5) },
  pair: {
    flex: 1,
    minHeight: sp(11),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.07),
    backgroundColor: white(0.022),
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1),
  },
  pairSwatch: { width: sp(4), height: sp(2.5), borderRadius: 2, borderWidth: 1, borderColor: "rgba(0, 0, 0, 0.25)" },
  pairLabel: { lineHeight: px(10) * 1.2 },
  barTitle: { marginBottom: sp(2) },
  bar: { flex: 1, minHeight: sp(10), borderRadius: radius.xl, alignItems: "center", justifyContent: "center" },
  result: {
    overflow: "hidden",
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.07),
    padding: sp(3.5),
  },
  resultHead: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  resultLine: { marginTop: sp(2) },
  resultMessage: { marginTop: sp(2), lineHeight: rem(0.875) * 1.625 },
  resultNote: { marginTop: sp(3) },
  chips: { marginTop: sp(3), flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: "rgba(0, 0, 0, 0.2)",
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(2),
  },
  chipSwatch: { width: sp(3), height: sp(3), borderRadius: radius.sm },
  footer: {
    flexDirection: "row",
    gap: sp(2.5),
    borderTopWidth: 1,
    borderTopColor: white(0.07),
    paddingHorizontal: sp(4),
    paddingTop: sp(3),
  },
  footerPad: { paddingBottom: rem(0.75) },
  graphic: {
    height: rem(10.25),
    overflow: "hidden",
    borderRadius: radius["2xl"],
    borderWidth: 1,
    borderColor: white(0.08),
    backgroundColor: "rgba(7, 10, 14, 0.8)",
  },
  graphicHead: {
    position: "absolute",
    left: sp(3),
    right: sp(3),
    top: sp(3),
    zIndex: 20,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: sp(3),
  },
  graphicTotal: { marginTop: sp(1), letterSpacing: rem(1.25) * -0.025 },
  graphicUnit: { letterSpacing: px(10) * 0.05 },
  graphicChip: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: lime(0.15),
    backgroundColor: lime(0.06),
    paddingHorizontal: sp(2),
    paddingVertical: sp(1),
  },
  shaft: {
    position: "absolute",
    left: -24,
    top: "54%",
    height: sp(3.5),
    marginTop: -sp(3.5) / 2,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: white(0.15),
    backgroundColor: SLATE_500,
  },
  window: { position: "absolute", top: 0, bottom: 0, overflow: "hidden" },
  sleeve: {
    position: "absolute",
    top: "54%",
    height: sp(4),
    marginTop: -sp(4) / 2,
    borderTopRightRadius: radius.full,
    borderBottomRightRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.15),
  },
  stack: { position: "absolute", top: "8%", bottom: 0, flexDirection: "row", alignItems: "center" },
  collar: { width: COLLAR_WIDTH, height: sp(11), borderRadius: 4, borderWidth: 1, borderColor: white(0.2), zIndex: 10 },
  plate: {
    marginHorizontal: -1,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(0, 0, 0, 0.35)",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  plateLabel: {
    fontFamily: fontFamily.extrabold,
    lineHeight: px(8) * 1.1,
    color: "rgba(255, 255, 255, 0.9)",
    textShadowColor: "rgba(0, 0, 0, 0.65)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  cover: { ...absoluteFill },
  graphicLine: { position: "absolute", left: sp(10), right: sp(10), bottom: sp(2), height: 1 },
})
