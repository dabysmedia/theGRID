/**
 * Pieces the log-food views share: the composer's red accent, a food's
 * picture, one food row, section headings, category chips and the form
 * input. Ports the small components at the bottom of UnifiedFoodSearch.tsx
 * (FoodRow, FoodArtwork, SectionHeading, CategoryChips) and the web's
 * `Input` / `surfaceCardClass` / `pillLinkClass` recipes as this dialog uses them.
 */
import { Image } from "expo-image"
import { Plus, type LucideIcon } from "lucide-react-native"
import type { ReactNode } from "react"
import { ScrollView, StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native"

import type { SavedFoodCategory } from "@/lib/calories/saved-food-category"

import { foodEmojiForLabel, resolveFoodImage } from "~/features/hub/areas/food/foodLog"
import { MACRO_COLOR, RED, Tx } from "~/features/hub/areas/food/parts"
import { TintSwap, ToneLayer } from "~/features/profile/motion"
import { alpha, colors, fg, mutedFg, px, radius, rem, sp, ui, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"

/** The composer's `--primary`: inside the food sheet the accent is red, not the ladder yellow. */
export const FOOD_PRIMARY = "#ff6467"
/** Side padding of every view in the sheet, matching the sheet's own header. */
export const GUTTER = sp(5)
/** The badge behind a favorite's plus (the web's `bg-[#12161d]`). */
const BADGE_SURFACE = "#12161d"

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

/* ── Surfaces and small controls ────────────────────────────────────────── */

/** The inset card (`surfaceCardClass`). */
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

/** The web's `Input` as the food sheet draws it (16px text, hairline border). */
export function FoodInput({ style, ...input }: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={mutedFg(0.6)}
      selectionColor={FOOD_PRIMARY}
      keyboardAppearance="dark"
      maxFontSizeMultiplier={1.25}
      {...input}
      style={[styles.input, style]}
    />
  )
}

/** A label over an input (`text-xs font-medium text-muted-foreground`). */
export function LabeledInput({
  label,
  suffix,
  style,
  ...input
}: TextInputProps & { label: string; suffix?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <T v="xs" w="medium" c={colors.mutedForeground}>
        {label}
      </T>
      <View style={styles.labeledWrap}>
        <FoodInput accessibilityLabel={label} {...input} style={[styles.inputTall, suffix ? styles.inputSuffixed : null]} />
        {suffix ? (
          <Tx size={px(11)} c={colors.mutedForeground} style={styles.suffix}>
            {suffix}
          </Tx>
        ) : null}
      </View>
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

/** A favorite's artwork with the small plus badge on its corner. */
export function FavoriteArtwork({ src, label }: { src: string | null; label: string }) {
  return (
    <View>
      <FoodArtwork src={src} label={label} size="sm" />
      <View style={styles.favoriteBadge}>
        <Plus size={sp(3)} color={mutedFg(0.7)} strokeWidth={2} />
      </View>
    </View>
  )
}

/* ── One food ───────────────────────────────────────────────────────────── */

/**
 * Tapping the body opens the portion editor; the + logs it at its usual
 * portion, so a repeat log is one tap and an unusual one is two.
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
  onOpen,
  onAdd,
  accessory,
}: {
  name: string
  calories: number | null
  protein: number | null
  fat: number | null
  carbs: number | null
  portion: string | null
  image: string | null
  recipe?: boolean
  onOpen: () => void
  onAdd: () => void
  accessory?: ReactNode
}) {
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
        accessibilityHint={recipe ? "Adds every ingredient" : "Opens the portion"}
        style={styles.rowMain}
      >
        <FoodArtwork src={image} label={name} recipe={recipe} />
        <View style={styles.rowText}>
          <T v="sm" w="medium" c={fg(0.92)} numberOfLines={2} style={styles.rowName}>
            {name}
          </T>
          <View style={styles.rowMeta}>
            {calories != null ? (
              <Tx size={px(10)} w="semibold" c={alpha(RED[200], 0.85)} tabular>
                {Math.round(calories)}
              </Tx>
            ) : null}
            {protein != null ? (
              <Tx size={px(10)} c={MACRO_COLOR.protein} tabular>
                {round1(protein)}P
              </Tx>
            ) : null}
            {fat != null ? (
              <Tx size={px(10)} c={MACRO_COLOR.fat} tabular>
                {round1(fat)}F
              </Tx>
            ) : null}
            {carbs != null ? (
              <Tx size={px(10)} c={MACRO_COLOR.carbs} tabular>
                {round1(carbs)}C
              </Tx>
            ) : null}
            {portion ? (
              <Tx size={px(10)} c={mutedFg(0.5)} tabular numberOfLines={1} style={styles.shrink}>
                · {portion}
              </Tx>
            ) : null}
          </View>
        </View>
      </Press>
      {accessory}
      <Press onPress={onAdd} feedback={false} accessibilityLabel={`Add ${name}`} hitSlop={4} pressedScale={0.9} style={styles.rowAdd}>
        <Plus size={sp(4)} color={mutedFg(0.7)} strokeWidth={2} />
      </Press>
    </View>
  )
}

/** The round icon button beside a row's + (edit, hide, save). */
export function RowAccessory({
  icon: Icon,
  label,
  onPress,
  disabled,
  tone = 0.7,
  children,
}: {
  icon?: LucideIcon
  label: string
  onPress: () => void
  disabled?: boolean
  /** Opacity of the muted icon colour. */
  tone?: number
  children?: ReactNode
}) {
  return (
    <Press onPress={onPress} disabled={disabled} accessibilityLabel={label} pressedOpacity={0.6} style={styles.accessory}>
      {children ?? (Icon ? <Icon size={sp(4)} color={mutedFg(tone)} strokeWidth={2} /> : null)}
    </Press>
  )
}

/* ── Section chrome ─────────────────────────────────────────────────────── */

export function SectionHeading({
  icon: Icon,
  title,
  caption,
  trailing,
}: {
  icon: LucideIcon
  title: string
  caption?: string
  /** Replaces the caption (the Recipes shelf's "New" pill, a chevron). */
  trailing?: ReactNode
}) {
  return (
    <View style={styles.heading}>
      <Icon size={sp(3.5)} color={mutedFg(0.6)} strokeWidth={2} />
      <T v="hudSubsection" c={fg(0.75)} accessibilityRole="header" style={styles.headingTitle}>
        {title}
      </T>
      {trailing ??
        (caption ? (
          <Tx size={px(9)} c={mutedFg(0.45)}>
            {caption}
          </Tx>
        ) : null)}
    </View>
  )
}

export function GroupLabel({ label }: { label: string }) {
  return (
    <Tx size={px(10)} w="semibold" c={mutedFg(0.5)} style={styles.groupLabel}>
      {label.toUpperCase()}
    </Tx>
  )
}

export function CategoryChips({
  value,
  options,
  onChange,
}: {
  value: "all" | SavedFoodCategory
  options: Array<{ id: SavedFoodCategory; label: string; count: number }>
  onChange: (next: "all" | SavedFoodCategory) => void
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.chips}
      style={styles.chipsScroll}
    >
      <Chip active={value === "all"} onPress={() => onChange("all")} label="All" />
      {options.map((option) => (
        <Chip
          key={option.id}
          active={value === option.id}
          onPress={() => onChange(option.id)}
          label={option.label}
          count={option.count}
        />
      ))}
    </ScrollView>
  )
}

function Chip({ active, onPress, label, count }: { active: boolean; onPress: () => void; label: string; count?: number }) {
  return (
    <Press
      onPress={onPress}
      accessibilityState={{ selected: active }}
      accessibilityLabel={count != null ? `${label}, ${count}` : label}
      style={styles.chip}
    >
      {/* `transition-colors`: the chosen chip's outline, fill and label fade over (150ms). */}
      <ToneLayer on={active} off={CHIP_IDLE} onTone={CHIP_ACTIVE} radius={radius.full} duration={150} />
      <TintSwap
        on={active}
        duration={150}
        render={(selected) => (
          <Tx size={px(11)} w="medium" c={selected ? colors.foreground : mutedFg(0.7)}>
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

const CHIP_ACTIVE = { borderColor: fg(0.3), backgroundColor: white(0.08) }
const CHIP_IDLE = { borderColor: white(0.08), backgroundColor: white(0) }

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  card: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: white(0.1),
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

  input: {
    height: sp(10),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
    paddingVertical: 0,
    paddingHorizontal: sp(3),
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: ui(16),
    outlineWidth: 0,
  },
  inputTall: { height: sp(12) },
  inputSuffixed: { paddingRight: sp(7) },
  labeledWrap: { marginTop: sp(1.5), justifyContent: "center" },
  suffix: { position: "absolute", right: sp(2.5) },

  artworkImage: { backgroundColor: white(0.035) },
  artworkFallback: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.025),
  },
  favoriteBadge: {
    position: "absolute",
    right: -sp(1),
    bottom: -sp(1),
    width: sp(5),
    height: sp(5),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: BADGE_SURFACE,
  },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2.5),
    borderBottomWidth: 1,
    borderBottomColor: white(0.05),
  },
  rowMain: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(3), paddingVertical: sp(4) },
  rowText: { flex: 1, minWidth: 0 },
  rowName: { lineHeight: rem(0.875) * 1.375 },
  rowMeta: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "baseline",
    columnGap: sp(2),
    marginTop: sp(1),
  },
  rowAdd: {
    width: sp(9),
    height: sp(9),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: white(0.09),
  },
  accessory: {
    width: sp(11),
    height: sp(11),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },

  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingBottom: sp(2),
    borderBottomWidth: 1,
    borderBottomColor: white(0.07),
  },
  headingTitle: { flex: 1 },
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
