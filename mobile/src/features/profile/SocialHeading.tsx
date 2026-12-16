import type { LucideIcon } from "lucide-react-native"
import { StyleSheet, View } from "react-native"

import { glassControl } from "~/features/hub/glass"
import { colors } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/** Paired section headings under the trophy shelf. */
export function SocialHeading({ title, count, accent, action, icon: Icon, onPress }: {
  title: string
  count?: number
  accent: string
  /** The button on the right (left out on someone else's profile). */
  action?: string
  icon?: LucideIcon
  onPress?: () => void
}) {
  return (
    <View style={styles.row}>
      <T size={20} w="semibold" c="#f2f5f8" accessibilityRole="header" style={styles.title}>{title}</T>
      {count != null && <T size={14} c={colors.mutedForeground} tabular>{count}</T>}
      {action && Icon && onPress ? (
      <Press onPress={onPress} accessibilityLabel={action === "New" ? "New community" : action === "Manage" ? "Manage friends" : action} hitSlop={6} style={[styles.action, glassControl(accent)]}>
        <Icon size={15} color={accent} strokeWidth={2} />
        <T size={12} w="semibold" c={accent}>{action}</T>
      </Press>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  title: { letterSpacing: -0.7 },
  action: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 34, paddingHorizontal: 12, borderRadius: 99 },
})
