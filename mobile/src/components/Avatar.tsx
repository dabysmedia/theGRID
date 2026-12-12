import { Image } from "expo-image"
import { StyleSheet, Text, View } from "react-native"

import { API_URL } from "~/api/client"
import type { Profile } from "~/api/session"

export function Avatar({ profile, size = 44 }: { profile: Profile; size?: number }) {
  const shape = { width: size, height: size, borderRadius: size / 2 }
  if (profile.avatarUrl && API_URL) {
    // Avatar paths are stored relative to the web app's origin.
    const uri = profile.avatarUrl.startsWith("/") ? `${API_URL}${profile.avatarUrl}` : profile.avatarUrl
    return <Image source={{ uri }} style={shape} contentFit="cover" accessibilityIgnoresInvertColors />
  }
  return (
    <View style={[styles.fallback, shape, { backgroundColor: profile.avatarColor }]}>
      <Text style={[styles.initial, { fontSize: size * 0.42 }]}>{profile.name.charAt(0).toUpperCase()}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  fallback: { alignItems: "center", justifyContent: "center" },
  initial: { color: "#ffffff", fontWeight: "700" },
})
