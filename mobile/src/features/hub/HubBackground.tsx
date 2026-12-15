import { Image, StyleSheet, View } from "react-native"
import Animated, { useAnimatedStyle, type SharedValue } from "react-native-reanimated"

const HEIGHT = 250

/** One viewport of graphite, with the lime top moving with the first card.
 * The baked 3x textures keep path drawing and masks off the scroll path. */
export function HubBackground({ scrolled }: { scrolled: SharedValue<number> }) {
  const top = useAnimatedStyle(() => ({
    transform: [{ translateY: -Math.min(HEIGHT, Math.max(0, scrolled.value)) }],
  }))

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={require("../../../assets/hub-graphite.png")} style={styles.base} resizeMode="stretch" accessible={false} />
      <Animated.Image
        source={require("../../../assets/hub-lime.png")}
        style={[styles.top, top]}
        resizeMode="stretch"
        accessible={false}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  base: { position: "absolute", width: "100%", height: "100%" },
  top: { width: "100%", maxWidth: 550, height: HEIGHT },
})
