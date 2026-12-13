import { X } from "lucide-react-native"
import type { ReactNode } from "react"
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, View } from "react-native"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"

import { colors, mutedFg, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

/**
 * A sheet for logging or editing something (the web app's dialogs). On iOS it
 * is the system page sheet: it slides up, dims the screen behind and can be
 * swiped down to dismiss.
 *
 *   <Sheet open={open} onClose={() => setOpen(false)} title="Log water" accent={accents.water}>
 *     …fields…
 *   </Sheet>
 *
 * Keep the primary action at the bottom of the content (use `footer` to pin it).
 */
export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  accent,
  children,
  footer,
  scroll = true,
}: {
  open: boolean
  onClose: () => void
  title: string
  subtitle?: string
  /** The area's colour, for the hairline under the title. */
  accent?: string
  children: ReactNode
  /** Pinned under the content, above the keyboard (the save button). */
  footer?: ReactNode
  /** False when the content manages its own scrolling (a search list). */
  scroll?: boolean
}) {
  return (
    <Modal
      visible={open}
      onRequestClose={onClose}
      animationType="slide"
      presentationStyle={Platform.OS === "ios" ? "pageSheet" : "fullScreen"}
      transparent={false}
    >
      <SafeAreaProvider>
        <SafeAreaView style={styles.sheet} edges={Platform.OS === "ios" ? ["bottom"] : ["top", "bottom"]}>
          <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <View style={[styles.header, accent ? { borderBottomColor: `${accent}40` } : null]}>
              <View style={styles.headerText}>
                <T v="lg" w="semibold" numberOfLines={2} accessibilityRole="header">
                  {title}
                </T>
                {subtitle ? (
                  <T v="xs" c={mutedFg(0.8)} numberOfLines={2}>
                    {subtitle}
                  </T>
                ) : null}
              </View>
              <Press onPress={onClose} accessibilityLabel="Close" style={styles.close} hitSlop={8}>
                <X size={sp(4.5)} color={colors.mutedForeground} strokeWidth={2} />
              </Press>
            </View>
            {scroll ? (
              <ScrollView
                style={styles.fill}
                contentContainerStyle={styles.content}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {children}
              </ScrollView>
            ) : (
              <View style={styles.fill}>{children}</View>
            )}
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: "#0c1015" },
  fill: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(3),
    paddingHorizontal: sp(5),
    paddingTop: sp(5),
    paddingBottom: sp(3.5),
    borderBottomWidth: 1,
    borderBottomColor: white(0.08),
  },
  headerText: { flex: 1, minWidth: 0, gap: sp(0.5) },
  close: {
    width: sp(9),
    height: sp(9),
    borderRadius: 9999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: white(0.06),
    borderWidth: 1,
    borderColor: white(0.08),
  },
  content: { padding: sp(5), gap: sp(4) },
  footer: {
    paddingHorizontal: sp(5),
    paddingTop: sp(3),
    paddingBottom: sp(3),
    borderTopWidth: 1,
    borderTopColor: white(0.07),
    gap: sp(2),
  },
})
