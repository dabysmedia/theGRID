/**
 * The start screen's look (the profile picker and the account sign-in screens): one card on the
 * page colour, the system font, plain fields and one yellow button. The picker's values are
 * the ones unlock.tsx always had; the account screens add their few pieces in the same terms.
 */
import { StyleSheet } from "react-native"

import { colors, radius, ui } from "~/theme"

export const startStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  fill: { flex: 1 },
  content: { flexGrow: 1, justifyContent: "center", padding: 24, gap: 12 },
  title: {
    color: colors.foreground,
    fontSize: ui(34),
    fontWeight: "800",
    letterSpacing: 1,
    textAlign: "center",
    marginBottom: 12,
  },
  subtitle: { color: colors.mutedForeground, fontSize: ui(15), textAlign: "center", marginBottom: 4 },
  spinner: { marginTop: 24 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: 20,
    gap: 12,
  },
  heading: { color: colors.foreground, fontSize: ui(18), fontWeight: "700" },
  body: { color: colors.foreground, fontSize: ui(15), lineHeight: ui(21) },
  detail: { color: colors.mutedForeground, fontSize: ui(13) },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 68,
    paddingHorizontal: 16,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
  },
  rowPressed: { backgroundColor: colors.muted },
  rowName: { color: colors.foreground, fontSize: ui(17), fontWeight: "600" },
  selected: { alignItems: "center", gap: 10 },
  input: {
    minHeight: 52,
    borderRadius: radius.lg,
    backgroundColor: colors.muted,
    color: colors.foreground,
    fontSize: ui(22),
    letterSpacing: 6,
    textAlign: "center",
  },
  error: { color: colors.destructive, fontSize: ui(14), textAlign: "center" },
  button: {
    minHeight: 50,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonBusy: { opacity: 0.6 },
  buttonText: { color: colors.primaryForeground, fontSize: ui(16), fontWeight: "700" },
  link: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  linkText: { color: colors.mutedForeground, fontSize: ui(15) },

  /* ── The account screens ── */

  /** A claimed profile's line under its name in the picker. */
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowNote: { color: colors.mutedForeground, fontSize: ui(13) },
  /** "Sign in with email" under the picker: a quiet outlined row. */
  outlineButton: {
    minHeight: 50,
    borderRadius: radius.lg,
    borderColor: colors.input,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  outlineButtonText: { color: colors.foreground, fontSize: ui(16), fontWeight: "600" },
  field: { gap: 6 },
  label: { color: colors.mutedForeground, fontSize: ui(13), fontWeight: "600" },
  textInputWrap: {
    minHeight: 50,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radius.lg,
    backgroundColor: colors.muted,
    borderWidth: 1,
    borderColor: "transparent",
  },
  textInputInvalid: { borderColor: colors.destructive },
  textInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    paddingHorizontal: 14,
    color: colors.foreground,
    fontSize: ui(17),
  },
  /** The 6-digit code: spaced out and centred, like the PIN. */
  codeInput: { fontSize: ui(24), letterSpacing: 8, textAlign: "center" },
  reveal: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
  /** The sentence that says what was sent, or which profile is being claimed. */
  notice: {
    color: colors.foreground,
    fontSize: ui(14),
    lineHeight: ui(20),
    backgroundColor: colors.muted,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    overflow: "hidden",
  },
  links: { gap: 0 },
  busyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 4 },
  bodyMuted: { color: colors.mutedForeground, fontSize: ui(14), lineHeight: ui(20) },
})
