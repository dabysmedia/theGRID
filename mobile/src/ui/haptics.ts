import * as Haptics from "expo-haptics"
import { Platform } from "react-native"

type Kind = "select" | "light" | "medium" | "success" | "warning" | "error"

/**
 * One tap of feedback. Safe everywhere: a no-op where the device has no haptics.
 * - select: moving between options, toggles, opening More
 * - light / medium: pressing a button / committing an action
 * - success / warning / error: the result of saving something
 */
export function haptic(kind: Kind = "select"): void {
  if (Platform.OS === "web") return
  const run =
    kind === "select"
      ? Haptics.selectionAsync()
      : kind === "light"
        ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        : kind === "medium"
          ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
          : Haptics.notificationAsync(
              kind === "success"
                ? Haptics.NotificationFeedbackType.Success
                : kind === "warning"
                  ? Haptics.NotificationFeedbackType.Warning
                  : Haptics.NotificationFeedbackType.Error,
            )
  run.catch(() => {})
}
