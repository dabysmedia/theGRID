/**
 * A community's picture, or its initial on its colour when it has none (or the
 * file is gone). Port of src/components/communities/CommunityTile.tsx.
 */
import { Image } from "expo-image"
import { LinearGradient } from "expo-linear-gradient"
import { useState } from "react"
import { StyleSheet, View } from "react-native"

import { API_URL } from "~/api/client"
import { alpha, rem, white } from "~/theme"
import { absoluteFill } from "~/ui/layout"
import { T, kellySlab } from "~/ui/Text"

const SIZES = {
  xs: { edge: rem(1.25), corner: rem(0.375), letter: rem(0.625) },
  sm: { edge: rem(2), corner: rem(0.5), letter: rem(0.875) },
  md: { edge: rem(2.75), corner: rem(0.75), letter: rem(1.125) },
  lg: { edge: rem(4), corner: rem(1), letter: rem(1.5) },
} as const

const FALLBACK = "#14b8a6"

/** Stored paths are relative to the web app's origin. */
function imageUri(url: string): string {
  return url.startsWith("/") && API_URL ? `${API_URL}${url}` : url
}

export function CommunityTile({
  community,
  size = "md",
}: {
  community: { name: string; imageUrl: string | null; color: string }
  size?: keyof typeof SIZES
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const { edge, corner, letter } = SIZES[size]
  const showImage = Boolean(community.imageUrl) && failedUrl !== community.imageUrl
  const color = /^#[0-9a-f]{6}$/i.test(community.color) ? community.color : FALLBACK
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        { width: edge, height: edge, borderRadius: corner, borderColor: showImage ? white(0.12) : alpha(color, 0.4) },
      ]}
    >
      {showImage && community.imageUrl ? (
        <Image
          source={{ uri: imageUri(community.imageUrl) }}
          style={absoluteFill}
          contentFit="cover"
          onError={() => setFailedUrl(community.imageUrl)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <>
          <LinearGradient
            colors={[alpha(color, 0.8), alpha(color, 0.33)]}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={absoluteFill}
          />
          <T size={letter} c="#ffffff" style={{ fontFamily: kellySlab, lineHeight: letter * 1.15 }}>
            {(community.name.trim()[0] ?? "?").toUpperCase()}
          </T>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  tile: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth * 2,
    flexShrink: 0,
  },
})
