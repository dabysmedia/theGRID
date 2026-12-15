import * as Haptics from "expo-haptics"
import { Platform } from "react-native"

type Kind = "select" | "light" | "medium" | "success" | "warning" | "error"

let enabled = true

/** Settings → App experience → Haptics. Off silences every tap of feedback in the app. */
export function setHapticsEnabled(value: boolean): void {
  enabled = value
}

/**
 * One tap of feedback. Safe everywhere: a no-op where the device has no haptics.
 * - select: moving between options, toggles, opening More
 * - light / medium: pressing a button / committing an action
 * - success / warning / error: the result of saving something
 */
export function haptic(kind: Kind = "select"): void {
  if (Platform.OS === "web" || !enabled) return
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
