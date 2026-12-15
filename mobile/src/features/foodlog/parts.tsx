/**
 * Pieces the log-food views share, drawn in the hub's food language so the
 * screen reads as the inside of the Food area: the composer's red accent, the
 * time-block card (ShelfCard, the timeline's dark card washed from its corner),
 * one food (FoodRow, the timeline's entry row with a + at the end), the
 * "tap to add" chips, category chips and the form inputs. Ports the small
 * components at the bottom of UnifiedFoodSearch.tsx and the web's `Input` /
 * `surfaceCardClass` / `pillLinkClass` recipes as this dialog uses them.
 */
import { Image } from "expo-image"
import { ChevronRight, Plus, type LucideIcon } from "lucide-react-native"
import { useState, type ReactNode } from "react"
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native"

import type { SavedFoodCategory } from "@/lib/calories/saved-food-category"

import { foodEmojiForLabel, resolveFoodImage } from "~/features/hub/areas/food/foodLog"
import {
  MACRO_COLOR,
  MacroPill,
  RED,
  ROUND,
  Tx,
  blockCardStyle,
} from "~/features/hub/areas/food/parts"
import { TintSwap, ToneLayer } from "~/features/profile/motion"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"

/** The composer's `--primary`: inside the food sheet the accent is red, not the ladder yellow. */
export const FOOD_PRIMARY = "#ff6467"
/** The browser build's focus ring (`outline-style: auto` ignores a zero width); a phone draws none. */
export const WEB_NO_OUTLINE = (Platform.OS === "web" ? { outlineStyle: "none" } : {}) as TextStyle

/** Side padding of every view in the sheet, matching the sheet's own header. */
export const GUTTER = sp(5)

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

/* ── Surfaces and small controls ────────────────────────────────────────── */

/** A flat container: hairline border and a faint fill, under the block cards in the order of things. */
export function SurfaceCard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>
}

/** A quiet text-and-icon link ("Back to foods"). */
export function PillLink({
  icon: Icon,
  label,
  onPress,
  size = "sm",
}: {
  icon: LucideIcon
  label: string
  onPress: () => void
  size?: "sm" | "xs"
}) {
  return (
    <Press onPress={onPress} pressedOpacity={0.6} hitSlop={6} style={[styles.pillLink, size === "sm" && styles.pillLinkTall]}>
      <Icon size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
      <T v={size} w={size === "xs" ? "semibold" : "medium"} c={colors.mutedForeground}>
        {label}
      </T>
    </Press>
  )
}

/* ── Surfaces: flat, cards, raised ──────────────────────────────────────── */

/*
 * Three levels, so the eye knows where to go. Controls (the tab track, a
 * field, the stepper's buttons) are flat: a faint fill and a hairline. The
 * block cards that hold the foods carry the colour and the light. Only two
 * things are raised: the tab you are on and the + that logs a food.
 */

/** A flat control: a faint fill and a hairline, the hairline in `lit` while it has the cursor. */
export function controlStyle(lit: string | null = null): ViewStyle {
  return {
    borderWidth: 1,
    borderColor: lit ? alpha(lit, 0.45) : white(0.06),
    backgroundColor: white(lit ? 0.055 : 0.04),
  }
}

/** The one raised pane: under the tab you are on. */
export const RAISED: ViewStyle = {
  borderWidth: 1,
  borderColor: white(0.13),
  backgroundColor: "#171c24",
  backgroundImage: `linear-gradient(180deg, ${white(0.09)}, ${white(0.02)})`,
  boxShadow: `inset 0 1px 0 ${white(0.12)}, 0 2px 6px rgba(0, 0, 0, 0.45)`,
}

/**
 * A flat text field, its edge drawn in `accent` while it has the cursor.
 * `style` places and sizes the field; `children` sit over it (a unit at its end).
 */
export function FoodInput({
  style,
  accent = FOOD_PRIMARY,
  children,
  onFocus,
  onBlur,
  ...input
}: Omit<TextInputProps, "style"> & { style?: StyleProp<ViewStyle>; accent?: string; children?: ReactNode }) {
  const [focused, setFocused] = useState(false)
  return (
    <View style={[styles.field, controlStyle(focused ? accent : null), style]}>
      <TextInput
        placeholderTextColor={mutedFg(0.55)}
        selectionColor={accent}
        keyboardAppearance="dark"
        maxFontSizeMultiplier={1.25}
        {...input}
        onFocus={(event) => {
          setFocused(true)
          onFocus?.(event)
        }}
        onBlur={(event) => {
          setFocused(false)
          onBlur?.(event)
        }}
        style={styles.input}
      />
      {children}
    </View>
  )
}

/** A field's name over it, in the cards' small capitals (a macro's in its colour). */
export function FieldLabel({ label, color = mutedFg(0.6), note }: { label: string; color?: string; note?: string }) {
  return (
    <Tx size={px(10)} w="semibold" c={color} numberOfLines={1} style={styles.fieldLabel}>
      {label.toUpperCase()}
      {note ? (
        <Tx size={px(10)} w="medium" c={mutedFg(0.4)}>
          {"  "}
          {note.toUpperCase()}
        </Tx>
      ) : null}
    </Tx>
  )
}

/** A label over a field. */
export function LabeledInput({
  label,
  labelColor,
  suffix,
  accent,
  style,
  ...input
}: Omit<TextInputProps, "style"> & {
  label: string
  labelColor?: string
  suffix?: string
  accent?: string
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View style={style}>
      <FieldLabel label={label} color={labelColor} />
      <FoodInput
        accessibilityLabel={label}
        accent={accent}
        {...input}
        style={[styles.inputTall, suffix ? styles.inputSuffixed : null]}
      >
        {suffix ? (
          <View style={styles.suffix} pointerEvents="none">
            <Tx size={px(11)} c={mutedFg(0.5)}>
              {suffix}
            </Tx>
          </View>
        ) : null}
      </FoodInput>
    </View>
  )
}

/** Keeps what a number field can mean: digits and one decimal point. */
export function cleanDecimal(text: string): string {
  const [whole, ...rest] = text.replace(/,/g, ".").replace(/[^0-9.]/g, "").split(".")
  return rest.length ? `${whole}.${rest.join("")}` : whole
}

/* ── Food picture ───────────────────────────────────────────────────────── */

const ARTWORK = {
  sm: { box: sp(9), radius: radius.xl, emoji: rem(1) },
  md: { box: sp(11), radius: radius.xl, emoji: rem(1.125) },
} as const

/** A food's picture, or an emoji tile chosen from its name. */
export function FoodArtwork({
  src,
  label,
  size = "md",
  recipe = false,
}: {
  src: string | null | undefined
  label: string
  size?: keyof typeof ARTWORK
  recipe?: boolean
}) {
  const { box, radius: corner, emoji } = ARTWORK[size]
  const uri = resolveFoodImage(src)
  if (uri) {
    return (
      <Image
        source={{ uri }}
        contentFit={recipe ? "cover" : "contain"}
        transition={160}
        accessible={false}
        style={[styles.artworkImage, { width: box, height: box, borderRadius: corner }]}
      />
    )
  }
  return (
    <View
      style={[styles.artworkFallback, { width: box, height: box, borderRadius: corner }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Tx size={emoji} style={{ lineHeight: emoji * 1.3 }}>
        {recipe ? "🍲" : foodEmojiForLabel(label)}
      </Tx>
    </View>
  )
}

/* ── The block card ─────────────────────────────────────────────────────── */

/**
 * A shelf of foods in a time block's card (FoodTimeline's SlotBlock): the
 * title in small capitals in the card's colour, a quiet caption or a control
 * at the end of that line, and the foods under it. `accent` null is the same
 * card in neutral; `strong` lights it as the timeline lights the block you
 * are in.
 */
export function ShelfCard({
  title,
  caption,
  accent,
  strong = false,
  icon: Icon,
  trailing,
  children,
  style,
}: {
  title: string
  caption?: string
  accent: string | null
  strong?: boolean
  icon?: LucideIcon
  trailing?: ReactNode
  children?: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  const titleColor = accent ?? fg(0.7)
  return (
    <View style={[blockCardStyle(accent, strong), styles.shelf, style]}>
      <View style={styles.shelfHead}>
        {Icon ? <Icon size={sp(3.5)} color={accent ? alpha(accent, 0.9) : mutedFg(0.6)} strokeWidth={2} /> : null}
        <Tx size={px(10)} w="semibold" c={titleColor} accessibilityRole="header" numberOfLines={1} style={styles.shelfTitle}>
          {title.toUpperCase()}
        </Tx>
        {trailing ??
          (caption ? (
            <Tx size={px(9)} c={mutedFg(0.5)} numberOfLines={1} style={styles.shelfCaption}>
              {caption.toUpperCase()}
            </Tx>
          ) : null)}
      </View>
      {children}
    </View>
  )
}

/** A card that is one tappable line: an icon, a title and what it opens ("Restaurant menus ›"). */
export function LinkCard({
  icon: Icon,
  title,
  caption,
  accent,
  onPress,
  disabled,
  accessibilityLabel,
}: {
  icon: LucideIcon
  title: string
  caption?: string
  accent: string | null
  onPress: () => void
  disabled?: boolean
  accessibilityLabel?: string
}) {
  return (
    <Press
      onPress={onPress}
      disabled={disabled}
      pressedScale={0.985}
      accessibilityLabel={accessibilityLabel ?? title}
      style={[styles.link, controlStyle()]}
    >
      <View style={[styles.linkIcon, accent ? { borderColor: alpha(accent, 0.28), backgroundColor: alpha(accent, 0.1) } : null]}>
        <Icon size={sp(4)} color={accent ?? mutedFg(0.8)} strokeWidth={2} />
      </View>
      <View style={styles.fill}>
        <T v="sm" w="medium" c={fg(0.92)}>
          {title}
        </T>
        {caption ? (
          <Tx size={px(11)} c={mutedFg(0.65)} style={styles.linkCaption}>
            {caption}
          </Tx>
        ) : null}
      </View>
      <ChevronRight size={sp(4)} color={mutedFg(0.5)} strokeWidth={2} />
    </Press>
  )
}

/* ── One food ───────────────────────────────────────────────────────────── */

/**
 * The timeline's food row with an add button at its end. Tapping the food
 * opens its details (the portion, and what else can be done with it); the +
 * logs it at its usual portion, so a repeat log is one tap and an unusual one
 * is two.
 */
export function FoodRow({
  name,
  calories,
  protein,
  fat,
  carbs,
  portion,
  image,
  recipe = false,
  accent = FOOD_PRIMARY,
  onOpen,
  onAdd,
}: {
  name: string
  calories: number | null
  protein: number | null
  fat: number | null
  carbs: number | null
  portion: string | null
  image: string | null
  recipe?: boolean
  /** The add button's colour: the block the food goes into. */
  accent?: string
  onOpen: () => void
  onAdd: () => void
}) {
  const hasMacros = protein != null || fat != null || carbs != null
  const summary = [
    calories != null ? `${Math.round(calories)} calories` : null,
    protein != null ? `${round1(protein)} grams protein` : null,
    fat != null ? `${round1(fat)} grams fat` : null,
    carbs != null ? `${round1(carbs)} grams carbs` : null,
    portion,
  ]
    .filter(Boolean)
    .join(", ")
  return (
    <View style={styles.row}>
      <Press
        onPress={onOpen}
        pressedOpacity={0.7}
        pressedScale={0.99}
        accessibilityLabel={`${name}. ${summary}`}
        accessibilityHint={recipe ? "Adds every ingredient" : "Opens the food's details"}
        style={styles.rowMain}
      >
        <FoodArtwork src={image} label={name} recipe={recipe} size="sm" />
        <View style={styles.rowText}>
          <Tx size={ui(13)} w="medium" c={fg(0.92)} numberOfLines={2} style={styles.rowName}>
            {name}
          </Tx>
          <View style={styles.rowMeta}>
            {protein != null ? <MacroPill value={protein} letter="P" color={MACRO_COLOR.protein} /> : null}
            {fat != null ? <MacroPill value={fat} letter="F" color={MACRO_COLOR.fat} /> : null}
            {carbs != null ? <MacroPill value={carbs} letter="C" color={MACRO_COLOR.carbs} /> : null}
            {portion ? (
              <Tx size={px(10)} c={mutedFg(0.48)} tabular numberOfLines={1} style={styles.shrink}>
                {hasMacros ? "· " : ""}
                {portion}
              </Tx>
            ) : null}
          </View>
        </View>
        {calories != null ? (
          <View style={styles.rowCalories}>
            <Tx size={ui(13)} w="semibold" c={alpha(RED[100], 0.9)} tabular>
              {Math.round(calories).toLocaleString()}
            </Tx>
            <Tx size={px(8)} w="semibold" c={mutedFg(0.45)} style={styles.calUnit}>
              CAL
            </Tx>
          </View>
        ) : null}
      </Press>
      <AddButton accent={accent} label={`Add ${name}`} onPress={onAdd} />
    </View>
  )
}

/** The + is raised, the one thing on a row meant to be pressed: lit from above, a shadow under it. */
function addRaised(accent: string): ViewStyle {
  return {
    borderColor: alpha(accent, 0.4),
    backgroundColor: alpha(accent, 0.12),
    backgroundImage: `linear-gradient(180deg, ${alpha(accent, 0.2)}, ${alpha(accent, 0.06)})`,
    boxShadow: `inset 0 1px 0 ${white(0.12)}, 0 2px 6px rgba(0, 0, 0, 0.45)`,
  }
}

/** The round + that logs a food at its usual portion, tinted with the block it goes into. */
export function AddButton({ accent, label, onPress }: { accent: string; label: string; onPress: () => void }) {
  return (
    <Press
      onPress={onPress}
      feedback={false}
      accessibilityLabel={label}
      hitSlop={6}
      pressedScale={0.88}
      style={[styles.add, addRaised(accent)]}
    >
      <Plus size={sp(4)} color={accent} strokeWidth={2.25} />
    </Press>
  )
}

/**
 * Foods to add in one tap, as the timeline's "You usually eat" chips: a plus,
 * the name and its calories, side by side in a strip that scrolls sideways.
 */
export function FoodChips({
  foods,
  pendingId,
  onAdd,
}: {
  foods: Array<{ id: string; name: string; calories: number }>
  pendingId?: string | null
  onAdd: (id: string) => void
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={styles.foodChipScroll}
      contentContainerStyle={styles.foodChips}
    >
      {foods.map((food) => {
        const pending = pendingId === food.id
        return (
          <Press
            key={food.id}
            disabled={pending}
            onPress={() => onAdd(food.id)}
            feedback="light"
            hitSlop={{ top: 8, bottom: 8 }}
            accessibilityLabel={`Add ${food.name}, ${Math.round(food.calories)} calories`}
            style={styles.foodChip}
          >
            {pending ? (
              <ActivityIndicator size="small" color={mutedFg(0.6)} style={styles.foodChipSpinner} />
            ) : (
              <Plus size={sp(3.5)} color={mutedFg(0.5)} strokeWidth={2} />
            )}
            <Tx size={px(11)} w="medium" c={fg(0.8)} numberOfLines={1} style={styles.foodChipName}>
              {food.name}
            </Tx>
            <Tx size={px(10)} c={mutedFg(0.5)} tabular>
              {Math.round(food.calories)}
            </Tx>
          </Press>
        )
      })}
    </ScrollView>
  )
}

/** A quiet line inside a shelf (an empty shelf's invitation, an error). */
export function ShelfNote({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "error" }) {
  return (
    <Tx
      size={px(11)}
      c={tone === "error" ? colors.destructive : mutedFg(0.55)}
      accessibilityRole={tone === "error" ? "alert" : undefined}
      style={styles.shelfNote}
    >
      {children}
    </Tx>
  )
}

export function GroupLabel({ label }: { label: string }) {
  return (
    <Tx size={px(10)} w="semibold" c={mutedFg(0.5)} style={styles.groupLabel}>
      {label.toUpperCase()}
    </Tx>
  )
}

/** A shelf's filter: the chosen chip lit in the shelf's colour (raised glass on a neutral shelf). */
export function CategoryChips({
  value,
  options,
  accent = null,
  onChange,
}: {
  value: "all" | SavedFoodCategory
  options: Array<{ id: SavedFoodCategory; label: string; count: number }>
  accent?: string | null
  onChange: (next: "all" | SavedFoodCategory) => void
}) {
  const onTone = accent ? { borderColor: alpha(accent, 0.45), backgroundColor: alpha(accent, 0.14) } : CHIP_ACTIVE
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.chips}
      style={styles.chipsScroll}
    >
      <Chip active={value === "all"} onTone={onTone} onPress={() => onChange("all")} label="All" />
      {options.map((option) => (
        <Chip
          key={option.id}
          active={value === option.id}
          onTone={onTone}
          onPress={() => onChange(option.id)}
          label={option.label}
          count={option.count}
        />
      ))}
    </ScrollView>
  )
}

function Chip({
  active,
  onTone,
  onPress,
  label,
  count,
}: {
  active: boolean
  onTone: { borderColor: string; backgroundColor: string }
  onPress: () => void
  label: string
  count?: number
}) {
  return (
    <Press
      onPress={onPress}
      accessibilityState={{ selected: active }}
      accessibilityLabel={count != null ? `${label}, ${count}` : label}
      style={styles.chip}
    >
      {/* `transition-colors`: the chosen chip's outline, fill and label fade over (150ms). */}
      <ToneLayer on={active} off={CHIP_IDLE} onTone={onTone} radius={radius.full} duration={150} />
      <TintSwap
        on={active}
        duration={150}
        render={(selected) => (
          <Tx size={px(11)} w="medium" c={selected ? fg(0.95) : mutedFg(0.7)}>
            {label}
            {count != null ? (
              <Tx size={px(11)} w="medium" c={mutedFg(0.5)} tabular>
                {"  "}
                {count}
              </Tx>
            ) : null}
          </Tx>
        )}
      />
    </Press>
  )
}

const CHIP_ACTIVE = { borderColor: white(0.2), backgroundColor: white(0.09) }
const CHIP_IDLE = { borderColor: white(0.08), backgroundColor: white(0.025) }

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  card: {
    overflow: "hidden",
    borderRadius: ROUND["2xl"],
    borderWidth: 1,
    borderColor: white(0.06),
    backgroundColor: white(0.025),
  },
  pillLink: {
    alignSelf: "flex-start",
    minHeight: sp(9),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    borderRadius: radius.lg,
    paddingHorizontal: sp(1.5),
    marginLeft: -sp(1.5),
  },
  pillLinkTall: { minHeight: sp(11) },

  field: { height: sp(10), borderRadius: ROUND.lg, justifyContent: "center" },
  input: {
    flex: 1,
    alignSelf: "stretch",
    backgroundColor: "transparent",
    paddingVertical: 0,
    paddingHorizontal: sp(3),
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: ui(16),
    outlineWidth: 0,
    ...WEB_NO_OUTLINE,
  },
  inputTall: { height: sp(12), marginTop: sp(1.5), borderRadius: ROUND.xl },
  inputSuffixed: { paddingRight: sp(5) },
  fieldLabel: { letterSpacing: px(10) * 0.14 },
  suffix: { position: "absolute", right: sp(3), top: 0, bottom: 0, justifyContent: "center" },

  artworkImage: { backgroundColor: white(0.035) },
  artworkFallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
  },
  shelf: { paddingHorizontal: sp(3), paddingTop: sp(2.5), paddingBottom: sp(1.5) },
  shelfHead: { flexDirection: "row", alignItems: "center", gap: sp(1.5), minHeight: sp(6) },
  shelfTitle: { flexShrink: 1, letterSpacing: px(10) * 0.14 },
  shelfCaption: { marginLeft: "auto", flexShrink: 1, letterSpacing: px(9) * 0.05 },
  shelfNote: { paddingHorizontal: sp(1.5), paddingTop: sp(1.5), paddingBottom: sp(2), lineHeight: px(11) * 1.625 },

  link: { flexDirection: "row", alignItems: "center", gap: sp(3), borderRadius: ROUND.xl, paddingHorizontal: sp(3), paddingVertical: sp(3) },
  linkIcon: {
    width: sp(9),
    height: sp(9),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: ROUND.lg,
    backgroundColor: white(0.05),
  },
  linkCaption: { marginTop: sp(0.5) },

  row: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  rowMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    borderRadius: ROUND.lg,
    paddingHorizontal: sp(1.5),
    paddingVertical: sp(2),
  },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { lineHeight: ui(13) * 1.375 },
  rowMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: sp(2),
    rowGap: sp(0.5),
    marginTop: sp(0.5),
  },
  rowCalories: { alignItems: "flex-end" },
  calUnit: { letterSpacing: px(8) * 0.12 },
  add: {
    width: sp(9),
    height: sp(9),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },

  foodChipScroll: { marginHorizontal: -sp(3) },
  foodChips: { gap: sp(1.5), paddingHorizontal: sp(3), paddingTop: sp(1.5), paddingBottom: sp(2) },
  foodChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.03),
    paddingVertical: sp(1.5),
    paddingLeft: sp(2),
    paddingRight: sp(3),
  },
  foodChipSpinner: { width: sp(3.5), height: sp(3.5), transform: [{ scale: 0.6 }] },
  foodChipName: { maxWidth: rem(10) },

  groupLabel: { paddingHorizontal: sp(1), paddingTop: sp(3), paddingBottom: sp(1), letterSpacing: px(10) * 0.14 },

  chipsScroll: { marginHorizontal: -sp(1) },
  chips: { gap: sp(1.5), paddingHorizontal: sp(1), paddingVertical: sp(2) },
  chip: {
    height: sp(8),
    justifyContent: "center",
    borderRadius: radius.full,
    // The visible outline is the ToneLayer's, drawn over this one.
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: sp(2.5),
  },
})
