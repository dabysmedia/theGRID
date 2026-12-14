/**
 * Small pieces the food timeline and the block editor share: the macro
 * readout (MacroPill / MacroRow in FoodTimeline.tsx), a food's picture or its
 * stand-in (FoodFallbackIcon.tsx) and the round corner button of a block.
 * Given the plan's macro targets, the day's readout reads eaten / target per
 * macro ("120/180 P"), as the web's timeline header does.
 *
 * Motion: the macro readout settles in when a log changes it (phone-only; the
 * web swaps the numbers).
 */
import { Image } from "expo-image"
import type { LucideIcon } from "lucide-react-native"
import type { ComponentProps } from "react"
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native"

import { foodEmojiForLabel, resolveFoodImage, type MacroTargets, type SlotTotals } from "~/features/hub/areas/food/foodLog"
import { Settle } from "~/features/hub/areas/water/motion"
import { accents, colors, fg, mutedFg, px, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** The area's colour (the web's FOOD_COLOR / CALORIE_COLOR). */
export const FOOD_COLOR = accents.calories

/** Tailwind's red tints, as the web food components use them. */
export const RED = { 100: "#fee2e2", 200: "#fecaca", 300: "#fca5a5", 400: accents.food } as const

export const MACRO_COLOR = { protein: "#38bdf8", fat: "#fbbf24", carbs: "#4ade80" } as const

/** The web's corner tokens (`--radius` is 0.875rem; `rounded-xl` is 1.25× and `rounded-2xl` 1.5× that). */
export const ROUND = { lg: rem(0.875), xl: rem(1.09375), "2xl": rem(1.3125) } as const

/**
 * Text at an exact size (`text-[11px]`) on the web's inherited 1.5 line
 * height, so a line is as tall here as it is there; pass `style` to set
 * another (`leading-snug`). Sizes of 8 to 12px follow the root scale on the
 * web (`px(11)`); 13px and up are literal there, so pass the number itself.
 */
export function Tx({ size, style, ...rest }: Omit<ComponentProps<typeof T>, "size"> & { size: number }) {
  return <T size={size} {...rest} style={[{ lineHeight: Math.round(size * 150) / 100 }, style]} />
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

/** How big the macro readout is: `small` in a block, `large` in the area's header. */
type MacroSize = "small" | "large"
const MACRO_TEXT: Record<MacroSize, { value: number; target: number; letter: number; tone: number }> = {
  small: { value: px(11), target: px(11), letter: px(9), tone: 0.75 },
  // In the header the target sits a size down, so the day's three macros still fit beside the calories.
  large: { value: rem(0.8125), target: px(11), letter: px(10), tone: 0.88 },
}

export function MacroPill({
  value,
  letter,
  color,
  size = "small",
  target,
}: {
  value: number
  letter: string
  color: string
  size?: MacroSize
  /** Daily target in grams; shown as "value/target" when set. */
  target?: number | null
}) {
  const text = MACRO_TEXT[size]
  const goal = target != null && target > 0 ? Math.round(target) : null
  return (
    <View
      style={styles.pill}
      accessible
      accessibilityLabel={goal != null ? `${round1(value)} of ${goal}${letter}` : `${round1(value)}${letter}`}
    >
      <Tx size={text.value} w="semibold" c={fg(text.tone)} tabular>
        {round1(value)}
      </Tx>
      {goal != null ? (
        <Tx size={text.target} c={mutedFg(0.55)} tabular style={styles.target}>
          /{goal}
        </Tx>
      ) : null}
      <Tx size={text.letter} w="bold" c={color}>
        {letter}
      </Tx>
    </View>
  )
}

/**
 * Calories, then whichever macros were recorded; settles in when a log changes
 * them. `calories={false}` shows the macros alone; `targets` reads each macro
 * against the day's target.
 */
export function MacroRow({
  totals,
  calories = true,
  size = "small",
  targets,
  style,
}: {
  totals: SlotTotals
  calories?: boolean
  size?: MacroSize
  /** When given, each macro reads as eaten / target. */
  targets?: MacroTargets | null
  style?: StyleProp<ViewStyle>
}) {
  const key = totals.hasMacros
    ? `${totals.calories}|${round1(totals.protein)}|${round1(totals.fat)}|${round1(totals.carbs)}`
    : String(totals.calories)
  return (
    <Settle value={key} rise={3} style={[styles.macroRow, style]}>
      {calories ? (
        <View style={styles.pill} accessible accessibilityLabel={`${totals.calories.toLocaleString()} calories`}>
          <Tx size={px(11)} w="bold" c={FOOD_COLOR} tabular>
            {totals.calories.toLocaleString()}
          </Tx>
          <Tx size={px(9)} w="semibold" c={mutedFg(0.5)} style={styles.calUnit}>
            CAL
          </Tx>
        </View>
      ) : null}
      {totals.hasMacros ? (
        <>
          <MacroPill value={totals.protein} letter="P" color={MACRO_COLOR.protein} size={size} target={targets?.protein} />
          <MacroPill value={totals.fat} letter="F" color={MACRO_COLOR.fat} size={size} target={targets?.fat} />
          <MacroPill value={totals.carbs} letter="C" color={MACRO_COLOR.carbs} size={size} target={targets?.carbs} />
        </>
      ) : null}
    </Settle>
  )
}

/** A food's picture, or an emoji tile chosen from its name when it has none. */
export function FoodThumb({
  imageUrl,
  label,
  size,
  radius,
  emojiSize = rem(1.25),
}: {
  imageUrl: string | null | undefined
  label: string
  size: number
  /** Corner radius of the emoji tile; pictures always use `rounded-lg`. */
  radius: number
  emojiSize?: number
}) {
  const uri = resolveFoodImage(imageUrl)
  if (uri) {
    return (
      <Image
        source={{ uri }}
        contentFit="contain"
        transition={160}
        accessible={false}
        style={{ width: size, height: size, borderRadius: ROUND.lg }}
      />
    )
  }
  return (
    <View
      style={[styles.fallback, { width: size, height: size, borderRadius: radius }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Tx size={emojiSize} style={{ lineHeight: emojiSize * 1.3 }}>
        {foodEmojiForLabel(label)}
      </Tx>
    </View>
  )
}

/** The quiet round button in a block's corner (add / edit) and in the editor's steppers. */
export function RoundIconButton({
  icon: Icon,
  onPress,
  label,
  size = sp(10),
  iconSize = sp(4),
  disabled,
  shape = "round",
}: {
  icon: LucideIcon
  onPress: () => void
  label: string
  size?: number
  iconSize?: number
  disabled?: boolean
  shape?: "round" | "square"
}) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      hitSlop={Math.max(0, (44 - size) / 2)}
      style={[
        styles.roundButton,
        { width: size, height: size, borderRadius: shape === "round" ? 9999 : ROUND.lg },
        shape === "square" && styles.squareButton,
      ]}
    >
      <Icon size={iconSize} color={colors.mutedForeground} strokeWidth={2} />
    </Press>
  )
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "baseline", gap: sp(1) },
  // `-ml-0.5`: the target hugs the amount it is read against.
  target: { marginLeft: -sp(0.5) },
  macroRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: sp(3), rowGap: sp(1) },
  calUnit: { letterSpacing: px(9) * 0.05 },
  fallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
  },
  roundButton: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
  },
  squareButton: { borderColor: white(0.15) },
})
