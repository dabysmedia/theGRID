/**
 * Every trophy still to win, in a sheet over the profile: the closest first, how far along each
 * one is and what's left, filtered by series if you like. Tapping one opens it up close
 * (TrophyViewer, over this sheet).
 */
import { X } from "lucide-react-native"
import { useState } from "react"
import { FlatList, Image, Modal, ScrollView, StyleSheet, View } from "react-native"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context"

import {
  FORM_LABEL,
  formatTrophyProgress,
  SERIES_META,
  SERIES_ORDER,
  TIER_LABEL,
  type TrophySeries,
} from "@/lib/trophies"

import { barSheen, glassControl, LIME_INK, panel } from "~/features/hub/glass"
import { progressOf, type TrophyEntry } from "~/features/trophies/data"
import { Trophy } from "~/features/trophies/Trophy"
import { TrophyViewer } from "~/features/trophies/TrophyViewer"
import { alpha, colors, mutedFg, radius, rem, sp, ui, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

type Filter = "all" | TrophySeries

export function LockedTrophies({
  visible,
  entries,
  showcase,
  onClose,
}: {
  visible: boolean
  entries: TrophyEntry[]
  showcase: string[]
  onClose: () => void
}) {
  const [filter, setFilter] = useState<Filter>("all")
  const [open, setOpen] = useState<string | null>(null)
  const locked = entries
    .filter((entry) => !entry.state.earned)
    .sort((a, b) => progressOf(b.state) - progressOf(a.state))
  const series = SERIES_ORDER.filter((key) => locked.some((entry) => entry.trophy.series === key))
  const shown = filter === "all" ? locked : locked.filter((entry) => entry.trophy.series === filter)
  const openEntry = entries.find((entry) => entry.trophy.id === open) ?? null

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={styles.fill}>
        <SafeAreaProvider>
          <SafeAreaView style={styles.sheet} edges={["top", "bottom"]}>
            <Image source={require("../../../assets/hub-graphite.png")} style={styles.texture} resizeMode="stretch" accessible={false} />
            <View style={styles.header}>
              <View style={styles.headerText}>
                <T size={rem(1.5)} w="semibold" style={styles.title} accessibilityRole="header">
                  Locked trophies
                </T>
                <T v="xs" c={colors.mutedForeground}>
                  {locked.length} still to win · closest first
                </T>
              </View>
              <Press onPress={onClose} accessibilityLabel="Close locked trophies" style={styles.close} hitSlop={8}>
                <X size={sp(4.5)} color={colors.foreground} strokeWidth={2} />
              </Press>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters} style={styles.filterBar}>
              <Chip label="All" active={filter === "all"} onPress={() => setFilter("all")} />
              {series.map((key) => (
                <Chip
                  key={key}
                  label={SERIES_META[key].label}
                  tone={SERIES_META[key].ribbon[1]}
                  active={filter === key}
                  onPress={() => setFilter(key)}
                />
              ))}
            </ScrollView>

            <FlatList
              data={shown}
              keyExtractor={(entry) => entry.trophy.id}
              contentContainerStyle={styles.list}
              renderItem={({ item }) => <Row entry={item} onOpen={setOpen} />}
              ItemSeparatorComponent={() => <View style={styles.separator} />}
              ListEmptyComponent={
                <T v="sm" c={colors.mutedForeground} style={styles.empty}>
                  Every trophy here is won. Nothing left on the list.
                </T>
              }
              initialNumToRender={8}
              windowSize={7}
            />
          </SafeAreaView>
          <TrophyViewer entry={openEntry} showcase={showcase} onClose={() => setOpen(null)} />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </Modal>
  )
}

function Chip({ label, tone, active, onPress }: { label: string; tone?: string; active: boolean; onPress: () => void }) {
  return (
    <Press
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      style={[styles.chip, active && glassControl(tone ?? LIME_INK, true)]}
      pressedScale={0.96}
    >
      {tone ? <View style={[styles.swatch, { backgroundColor: tone }]} /> : null}
      <T v="xs" w="medium" c={active ? tone ?? LIME_INK : colors.foreground}>
        {label}
      </T>
    </Press>
  )
}

function Row({ entry, onOpen }: { entry: TrophyEntry; onOpen: (id: string) => void }) {
  const { trophy, state } = entry
  const progress = progressOf(state)
  const series = SERIES_META[trophy.series]
  const percent = Math.floor(progress * 100)
  return (
    <Press onPress={() => onOpen(trophy.id)} style={styles.row} accessibilityLabel={`${trophy.name}, ${percent}% of the way`} pressedScale={0.98}>
      <Trophy trophy={trophy} size={ui(64)} earned={false} progress={progress} />
      <View style={styles.rowText}>
        <View style={styles.rowTop}>
          <T v="sm" w="medium" c={colors.foreground} numberOfLines={1} style={styles.rowName}>
            {trophy.name}
          </T>
          <T v="xs" c={percent > 0 ? series.ribbon[1] : mutedFg(0.7)} tabular>
            {percent}%
          </T>
        </View>
        <T v="xs" c="#b3bec9" numberOfLines={2}>
          {trophy.description}
        </T>
        <View style={styles.track}>
          <View style={[styles.trackFill, { width: `${Math.max(progress * 100, progress > 0 ? 2 : 0)}%`, backgroundColor: series.ribbon[1] }]} />
        </View>
        <T size={ui(10.5)} c={colors.mutedForeground} tabular numberOfLines={1}>
          {formatTrophyProgress(trophy, state.current)} · {TIER_LABEL[trophy.tier]} {FORM_LABEL[trophy.form].toLowerCase()}
        </T>
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: { flex: 1, backgroundColor: "#080b0e" },
  texture: { position: "absolute", width: "100%", height: "100%" },
  header: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(5), paddingTop: sp(4), paddingBottom: sp(3) },
  headerText: { flex: 1, gap: sp(1) },
  title: { letterSpacing: -0.8, lineHeight: rem(1.85) },
  close: {
    width: sp(10),
    height: sp(10),
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    ...glassControl("#94a6b6"),
  },
  filterBar: { flexGrow: 0, flexShrink: 0 },
  filters: { gap: sp(2), alignItems: "center", paddingHorizontal: sp(5), paddingTop: sp(1), paddingBottom: sp(3) },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1.5),
    paddingHorizontal: sp(3),
    paddingVertical: sp(1.75),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.04),
  },
  swatch: { width: ui(7), height: ui(7), borderRadius: radius.full },
  list: { paddingHorizontal: sp(5), paddingBottom: sp(10) },
  separator: { height: sp(2.5) },
  row: { ...panel, borderRadius: radius["2xl"], flexDirection: "row", alignItems: "center", gap: sp(3), padding: sp(3) },
  rowText: { flex: 1, minWidth: 0, gap: sp(1) },
  rowTop: { flexDirection: "row", alignItems: "baseline", gap: sp(2) },
  rowName: { flex: 1 },
  track: { height: sp(1.25), borderRadius: radius.full, backgroundColor: alpha("#ffffff", 0.08), overflow: "hidden", marginTop: sp(0.5) },
  trackFill: { ...barSheen, height: "100%", borderRadius: radius.full },
  empty: { textAlign: "center", paddingVertical: sp(10) },
})
