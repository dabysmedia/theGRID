/**
 * The water tracker sheet, opened by the "+" in the Water header: the bottle
 * and today's total, the daily goal, one tap per drink size, a custom amount
 * and undo. Port of the dialog in WaterTracker.tsx.
 *
 * Motion: the bottle fills and the bar sweeps in as the sheet arrives, a new
 * total settles in (see LiquidBottle / TodayReadout). The Custom tile's
 * highlight fades (`transition-[background-color,border-color]`); on the phone
 * the custom amount row rises in and the rows under it glide to make room.
 */
import type { LucideIcon } from "lucide-react-native"
import { CupSoda, Droplets, GlassWater, Plus, RotateCcw } from "lucide-react-native"
import { useEffect, useId, useState } from "react"
import { StyleSheet, View } from "react-native"
import Animated from "react-native-reanimated"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import { formatDisplayDate, parseLocalDate } from "@/lib/utils"
import { WATER_LOG_MAX_OZ, WATER_LOG_PRESETS, waterPresetForAmount, type WaterLogPresetId } from "@/lib/water"

import { formatOunces, type WaterState } from "~/features/hub/areas/water/data"
import { LiquidBottle } from "~/features/hub/areas/water/LiquidBottle"
import { OnLayer, riseIn } from "~/features/hub/areas/water/motion"
import { WATER_TONE } from "~/features/hub/areas/water/palette"
import { AmountInput, GoalRow, SheetError, SquareSubmit, TodayReadout } from "~/features/hub/areas/water/sheetParts"
import { useActiveDate } from "~/state/ActiveDate"
import { alpha, colors, px, rem, sp } from "~/theme"
import { haptic } from "~/ui/haptics"
import { exit, layout } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T } from "~/ui/Text"

const TONE = WATER_TONE

const PRESET_ICONS: Record<WaterLogPresetId, LucideIcon> = {
  glass: GlassWater,
  "can-zero-cal": CupSoda,
  bottle: Droplets,
  tumbler: GlassWater,
  large: Droplets,
}

export function WaterSheet({ open, onClose, water }: { open: boolean; onClose: () => void; water: WaterState }) {
  const { activeDate } = useActiveDate()
  const glowId = "waterSheet" + useId().replace(/[^a-zA-Z0-9]/g, "")
  const [customOpen, setCustomOpen] = useState(false)
  const [customAmount, setCustomAmount] = useState("")
  const [customBusy, setCustomBusy] = useState(false)
  const { entries, totalOz, goalOz, bottleOz, clearError } = water

  // Closing puts the sheet back to how it opens.
  useEffect(() => {
    if (open) return
    setCustomOpen(false)
    setCustomAmount("")
    clearError()
  }, [open, clearError])

  const percent = Math.min(100, Math.round((totalOz / goalOz) * 100))
  const remainingOz = Math.max(0, goalOz - totalOz)
  const bottles = totalOz / bottleOz
  const amount = Number(customAmount.replace(",", "."))
  const validCustom = customAmount.trim() !== "" && Number.isFinite(amount) && amount > 0 && amount <= WATER_LOG_MAX_OZ
  const last = entries[0]

  const addPreset = (amountOz: number) => {
    void water.add(amountOz).then((ok) => {
      if (ok) haptic("success")
    })
  }

  const submitCustom = async () => {
    if (!validCustom || customBusy) return
    setCustomBusy(true)
    const ok = await water.add(amount)
    setCustomBusy(false)
    if (!ok) return
    haptic("success")
    setCustomAmount("")
    setCustomOpen(false)
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Water tracker"
      subtitle={formatDisplayDate(parseLocalDate(activeDate))}
      accent={TONE.color}
    >
      <View style={styles.hero}>
        <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id={glowId} cx="0.18" cy="0.4" rx="0.5" ry="0.9" gradientUnits="objectBoundingBox">
              <Stop offset="0" stopColor={TONE.color} stopOpacity={0.16} />
              <Stop offset="0.58" stopColor={TONE.color} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${glowId})`} />
        </Svg>
        <View style={styles.heroBottle} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {open ? <LiquidBottle ounces={totalOz} capacity={goalOz} scale={0.92} animateFill /> : null}
        </View>
        <View style={styles.heroText}>
          <TodayReadout
            tone={TONE}
            value={formatOunces(totalOz)}
            unit="oz"
            note={
              totalOz >= goalOz
                ? `${bottles.toFixed(bottles >= 2 ? 1 : 2)} bottles · goal met`
                : `${formatOunces(remainingOz)} oz left`
            }
            percent={percent}
          />
        </View>
      </View>

      <GoalRow
        tone={TONE}
        goalText={`${formatOunces(goalOz)} oz`}
        unit="OZ"
        initial={formatOunces(goalOz)}
        keyboardType="decimal-pad"
        isValid={(value) => value >= 1 && value <= 512}
        onSave={async (value) => {
          const ok = await water.saveGoal(value)
          if (ok) haptic("success")
          return ok
        }}
        inputLabel="Daily water goal in ounces"
        saveLabel="Save daily water goal"
      />

      <View style={styles.grid}>
        {WATER_LOG_PRESETS.map((preset) => {
          const Icon = PRESET_ICONS[preset.id]
          return (
            <Press
              key={preset.id}
              onPress={() => addPreset(preset.amountOz)}
              feedback="light"
              pressedScale={0.97}
              accessibilityLabel={`Log ${preset.label}, ${formatOunces(preset.amountOz)} ounces`}
              style={[styles.tile, preset.amountOz === bottleOz && styles.tileOn]}
            >
              <Icon size={sp(4)} color={alpha(TONE.s200, 0.7)} strokeWidth={2} />
              <View style={styles.tileText}>
                <T size={px(13)} w="semibold" c={TONE.s50} numberOfLines={1}>
                  {preset.label}
                </T>
                <T size={px(11)} c={alpha(TONE.s200, 0.55)} tabular style={styles.tileSub}>
                  {formatOunces(preset.amountOz)} oz
                </T>
              </View>
            </Press>
          )
        })}
        <Press
          onPress={() => setCustomOpen((value) => !value)}
          accessibilityLabel="Toggle custom water amount"
          accessibilityState={{ expanded: customOpen }}
          style={styles.tile}
        >
          <OnLayer on={customOpen} style={styles.tileOnLayer} />
          <Plus size={sp(4)} color={alpha(TONE.s200, 0.7)} strokeWidth={2} />
          <View style={styles.tileText}>
            <T size={px(13)} w="semibold" c={TONE.s50}>
              Custom
            </T>
            <T size={px(11)} c={alpha(TONE.s200, 0.55)} style={styles.tileSub}>
              Any oz
            </T>
          </View>
        </Press>
      </View>

      {customOpen ? (
        <Animated.View entering={riseIn} exiting={exit.fade} style={styles.customRow}>
          <AmountInput
            tone={TONE}
            unit="OZ"
            value={customAmount}
            onChangeText={setCustomAmount}
            placeholder="Ounces"
            keyboardType="decimal-pad"
            autoFocus
            onSubmitEditing={() => void submitCustom()}
            accessibilityLabel="Custom water amount in ounces"
          />
          <SquareSubmit
            icon={Plus}
            tone={TONE}
            onPress={() => void submitCustom()}
            disabled={!validCustom}
            busy={customBusy}
            label="Log custom water amount"
          />
        </Animated.View>
      ) : null}

      {water.error ? <SheetError>{water.error}</SheetError> : null}

      <Animated.View layout={layout.smooth}>
        <Press
          onPress={() => void water.undoLast()}
          disabled={!water.undoable}
          feedback="light"
          pressedOpacity={0.7}
          style={styles.undo}
        >
          <RotateCcw size={sp(3.5)} color={colors.mutedForeground} strokeWidth={2} />
          <T v="sm" w="medium" c={colors.mutedForeground}>
            Undo last{" "}
            {last ? `(${waterPresetForAmount(last.amountOz)?.label ?? `+${formatOunces(last.amountOz)} oz`})` : "log"}
          </T>
        </Press>
      </Animated.View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  hero: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    overflow: "hidden",
    borderRadius: rem(1.35),
    borderWidth: 1,
    borderColor: alpha(TONE.s200, 0.1),
    backgroundColor: alpha(TONE.s950, 0.2),
    paddingHorizontal: sp(3),
    paddingVertical: sp(3),
  },
  // Nudged down so the cap, which rises above the scene box, clears the card's clipped edge.
  heroBottle: {
    width: rem(2.6),
    height: rem(4.6),
    alignItems: "center",
    justifyContent: "center",
    transform: [{ translateY: rem(0.5) }],
  },
  heroText: { flex: 1, minWidth: 0 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  tile: {
    flexBasis: "47%",
    flexGrow: 1,
    minHeight: rem(4.25),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: alpha(TONE.s200, 0.12),
    backgroundColor: alpha(TONE.s400, 0.04),
    paddingHorizontal: sp(3),
    paddingVertical: sp(2),
  },
  tileOn: { borderColor: alpha(TONE.s300, 0.25), backgroundColor: alpha(TONE.s400, 0.08) },
  tileOnLayer: {
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: alpha(TONE.s300, 0.25),
    backgroundColor: alpha(TONE.s400, 0.04),
  },
  tileText: { flex: 1, minWidth: 0 },
  tileSub: { marginTop: sp(0.5) },
  customRow: { flexDirection: "row", gap: sp(2) },
  undo: {
    minHeight: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1.5),
    borderRadius: rem(0.75),
  },
})
