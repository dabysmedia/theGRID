/**
 * A profile's picture as the Profile panel draws it: the photo inside an amber
 * ring, or the initial on the profile's colour (`color`) or on yellow glass
 * (`glass`, the profile list). Port of `UserProfileAvatar` in
 * src/components/ProfileSwitcher.tsx and `.pfp-glass-yellow` in globals.css.
 */
import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { API_URL } from "~/api/client"
import type { Profile } from "~/api/session"
import { text } from "~/features/profile/ui"
import { alpha, colors, radius, sp } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T } from "~/ui/Text"

const SIZES = {
  sm: { edge: sp(8), letter: text.sm },
  md: { edge: sp(10), letter: text.base },
  lg: { edge: sp(14), letter: text.xl },
  xl: { edge: sp(20), letter: text["3xl"] },
} as const

const AMBER_400 = "#fbbf24"
const GLASS_BORDER = "#d3d42f"
const GLASS_TEXT = "#f8f9dc"

/** Avatar paths are stored relative to the web app's origin. */
function avatarUri(url: string): string {
  return url.startsWith("/") && API_URL ? `${API_URL}${url}` : url
}

export function ProfileAvatar({
  user,
  size = "md",
  noPhotoStyle = "glass",
}: {
  user: Pick<Profile, "name" | "avatarColor" | "avatarUrl">
  size?: keyof typeof SIZES
  noPhotoStyle?: "glass" | "color"
}) {
  const { edge, letter } = SIZES[size]
  // A missing or broken stored file falls back to the initial instead of an empty circle.
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const hasPhoto = Boolean(user.avatarUrl) && failedUrl !== user.avatarUrl
  const shape = { width: edge, height: edge }

  if (hasPhoto && user.avatarUrl) {
    return (
      <View style={[styles.avatar, styles.photoRing, shape]}>
        <Image
          source={{ uri: avatarUri(user.avatarUrl) }}
          style={styles.photo}
          contentFit="cover"
          onError={() => setFailedUrl(user.avatarUrl)}
          accessibilityIgnoresInvertColors
        />
      </View>
    )
  }

  const initial = user.name.charAt(0).toUpperCase()
  if (noPhotoStyle === "color") {
    return (
      <View style={[styles.avatar, shape, { backgroundColor: user.avatarColor }]}>
        <T size={letter} w="semibold" c={colors.white} style={{ lineHeight: letter * 1.2, letterSpacing: letter * -0.025 }}>
          {initial}
        </T>
      </View>
    )
  }
  return (
    <View style={[styles.avatar, styles.glass, shape]}>
      <LinearGradient
        colors={["rgba(127, 124, 30, 0.38)", "rgba(68, 58, 12, 0.26)", "rgba(107, 103, 22, 0.34)"]}
        locations={[0, 0.48, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={styles.fill}
      />
      <T size={letter} w="semibold" c={GLASS_TEXT} style={{ lineHeight: letter * 1.2, letterSpacing: letter * -0.025 }}>
        {initial}
      </T>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { ...absoluteFill, borderRadius: radius.full },
  avatar: { borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  // `ring-2 ring-amber-400/35 ring-offset-2 ring-offset-background`.
  photoRing: { boxShadow: `0 0 0 2px ${colors.background}, 0 0 0 4px ${alpha(AMBER_400, 0.35)}` },
  photo: { ...absoluteFill, borderRadius: radius.full },
  glass: {
    borderWidth: 2,
    borderColor: alpha(GLASS_BORDER, 0.82),
    boxShadow: `0 0 0 1px ${alpha(colors.primary, 0.5)}, 0 0 22px ${alpha(colors.primary, 0.24)}, 0 6px 18px rgba(0, 0, 0, 0.42)`,
  },
})
