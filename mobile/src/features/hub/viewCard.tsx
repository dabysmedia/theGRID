/**
 * The card each of the hub's views opens with (the profile's athlete card,
 * Settings', Habits' hero strip), and where its mark sits in it: the avatar,
 * the cog or the Habits glyph flies from the header to this one spot
 * (`PHOTO_SPOT`), so it lands in the same place, at the same size, whatever the
 * view. Every view's content starts VIEW_TOP under the hub's header, and its
 * card's mark sits in the card's top left corner, inside its border and padding.
 */
import { useId } from "react"
import { StyleSheet, View } from "react-native"
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg"

import { colors, radius, sp, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { SCREEN_GUTTER } from "~/ui/Screen"

/** Space between the hub's header and a view's card. */
export const VIEW_TOP = sp(4)
export const CARD_BORDER = 1
export const CARD_PAD = sp(4)

/**
 * Where a view card's mark sits, from the left of the view and from the top of its content (add the
 * header's height, take away the scroll). Kept in step with `card` below and ProfileAvatar's `lg` size.
 */
export const PHOTO_SPOT = {
  x: SCREEN_GUTTER + CARD_BORDER + CARD_PAD,
  y: VIEW_TOP + CARD_BORDER + CARD_PAD,
  size: sp(14),
} as const

/** The banner across the top of the profile's card (edge to edge, above its padding). */
export const COVER_H = sp(28)
/** The profile's photo: bigger than the other views' marks, half over the banner's foot. */
export const PROFILE_PHOTO_SIZE = sp(20)

/**
 * Where the profile card's photo sits (like PHOTO_SPOT, for the avatar's flight): in the card's
 * left padding, its middle on the banner's lower edge.
 */
export const PROFILE_PHOTO_SPOT = {
  x: SCREEN_GUTTER + CARD_BORDER + CARD_PAD,
  y: VIEW_TOP + CARD_BORDER + COVER_H - PROFILE_PHOTO_SIZE / 2,
  size: PROFILE_PHOTO_SIZE,
} as const

/** The profile colour (or any accent) falling in from the card's top-left corner. */
export function CardWash({ accent, strength = 0.22 }: { accent: string; strength?: number }) {
  const id = useId()
  return (
    <View style={styles.fill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          {/* `radial-gradient(ellipse at 0% 0%, accent 22%, transparent 65%)`: the ellipse reaches the far corner. */}
          <RadialGradient id={id} cx="0" cy="0" r="1" gradientUnits="objectBoundingBox" gradientTransform="scale(1.4142)">
            <Stop offset="0" stopColor={accent} stopOpacity={strength} />
            <Stop offset="0.65" stopColor={accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  )
}

export const cardStyles = StyleSheet.create({
  /** The card itself (the profile's athlete card). */
  card: {
    borderRadius: radius["3xl"],
    borderWidth: CARD_BORDER,
    borderColor: white(0.1),
    backgroundColor: colors.card,
    padding: CARD_PAD,
    overflow: "hidden",
  },
  /** Its top row: the mark, then the title and the line under it. */
  top: { flexDirection: "row", alignItems: "flex-start", gap: sp(3.5) },
})

const styles = StyleSheet.create({
  fill: { ...absoluteFill },
})
