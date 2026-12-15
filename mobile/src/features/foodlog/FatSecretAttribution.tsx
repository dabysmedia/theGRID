/**
 * FatSecret's Attribution Policy: every place their food data shows carries
 * "Powered by fatsecret Platform API", linking to platform.fatsecret.com,
 * worded exactly so. Shown under search results, autocomplete, a barcode
 * result and a FatSecret food's portion, and under a day's log that holds one.
 */
import { Linking, StyleSheet } from "react-native"

import { FATSECRET_ATTRIBUTION } from "@/lib/fatsecret/attribution"
import { Tx } from "~/features/hub/areas/food/parts"
import { mutedFg, px, sp } from "~/theme"
import { Press } from "~/ui/Press"

export function FatSecretAttribution({ align = "center" }: { align?: "center" | "left" }) {
  return (
    <Press
      onPress={() => void Linking.openURL(FATSECRET_ATTRIBUTION.url)}
      accessibilityRole="link"
      accessibilityLabel={FATSECRET_ATTRIBUTION.text}
      pressedOpacity={0.6}
      hitSlop={6}
      style={[styles.link, align === "left" ? styles.left : styles.center]}
    >
      <Tx size={px(10)} c={mutedFg(0.55)} style={styles.text}>
        {FATSECRET_ATTRIBUTION.text}
      </Tx>
    </Press>
  )
}

/** True when any of these foods (search results, log rows) came from FatSecret. */
export function showsFatSecret(
  foods: ReadonlyArray<{ source?: string; fatsecretFoodId?: string | null }>,
): boolean {
  return foods.some((food) => food.source === "fatsecret" || Boolean(food.fatsecretFoodId))
}

const styles = StyleSheet.create({
  link: { paddingVertical: sp(2) },
  center: { alignSelf: "center" },
  left: { alignSelf: "flex-start" },
  text: { textDecorationLine: "underline" },
})
