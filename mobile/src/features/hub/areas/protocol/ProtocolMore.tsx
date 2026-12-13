/**
 * Protocol's full view, grown in place under the detail: today / week / last
 * shot, the two log buttons, how often to inject, the schedule countdown, the
 * circulating and hunger meters, and every recent injection. Port of
 * `HubPeptidesExpand` (with `hideHero`) in HubExpandPanels.tsx.
 *
 * Motion: the frequency chips fade between states (the web Button's 200ms
 * colour change), the accordions' chevrons turn over (200ms for Past weeks,
 * 300ms ease-out for a dose row) and the meters glide (see meterParts). The
 * custom interval field fades in and out (phone-only; the web swaps it).
 */
import { format } from "date-fns"
import { LinearGradient } from "expo-linear-gradient"
import { ChevronDown, Plus, Syringe } from "lucide-react-native"
import { useMemo, useState, type ReactNode } from "react"
import { StyleSheet, TextInput, View } from "react-native"
import Animated, { interpolateColor, ReduceMotion, useAnimatedStyle, type WithTimingConfig } from "react-native-reanimated"

import { INJECTION_INTERVAL_PRESETS, dosedWeekNumberMap, groupInjectionsByDosedWeek, injectionSiteLabel } from "@/lib/peptides"

import type { PeptideEntry, ProtocolState } from "~/features/hub/areas/protocol/data"
import { LogAppetiteSheet } from "~/features/hub/areas/protocol/LogAppetiteSheet"
import { LogInjectionSheet } from "~/features/hub/areas/protocol/LogInjectionSheet"
import { MeterBar, Micro, Section, SectionHeading } from "~/features/hub/areas/protocol/meterParts"
import { VIOLET } from "~/features/hub/areas/protocol/palette"
import { PeptideHalfLifeMeter } from "~/features/hub/areas/protocol/PeptideHalfLifeMeter"
import { PeptideHungerMeter } from "~/features/hub/areas/protocol/PeptideHungerMeter"
import { AnimatedT, buttonFade, OnLayer, riseIn, twEase, useToggle } from "~/features/hub/areas/water/motion"
import { alpha, colors, fg, mutedFg, px, rem, sp, ui, wash, white } from "~/theme"
import { Collapse } from "~/ui/Collapse"
import { absoluteFill } from "~/ui/layout"
import { easeOut, exit } from "~/ui/motion"
import { Press } from "~/ui/Press"
import { T, fontFamily } from "~/ui/Text"

const DAY_MS = 24 * 60 * 60 * 1000
const PRESETS: readonly number[] = INJECTION_INTERVAL_PRESETS
/** Past weeks' chevron: `transition-transform duration-200`. */
const TURN: WithTimingConfig = { duration: 200, easing: twEase, reduceMotion: ReduceMotion.System }
/** A dose row's chevron: `duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]`. */
const TURN_ROW: WithTimingConfig = { duration: 300, easing: easeOut, reduceMotion: ReduceMotion.System }

export function ProtocolMore({ protocol }: { protocol: ProtocolState }) {
  const { entries, hungerLogs, lastDoseMg, lastInjectedAt, lastSiteUsed, next, todayMg, intervalDays, setIntervalDays, dosedWeekCount } =
    protocol
  const [injectionOpen, setInjectionOpen] = useState(false)
  const [appetiteOpen, setAppetiteOpen] = useState(false)
  const [customInterval, setCustomInterval] = useState("")
  /** Past weeks accordion starts collapsed. */
  const [pastWeeksOpen, setPastWeeksOpen] = useState(false)
  /** Nested older dose rows inside Past weeks; one open at a time. */
  const [expandedOlderKey, setExpandedOlderKey] = useState<string | null>(null)
  const isPreset = PRESETS.includes(intervalDays)
  const customShown = !isPreset || customInterval !== ""

  let untilLabel = "Log first shot"
  if (next) {
    if (next.overdue) untilLabel = `${Math.abs(next.daysUntil)}d overdue`
    else if (next.dueToday) untilLabel = "Due today"
    else if (next.daysUntil === 1) untilLabel = "Next · tomorrow"
    else untilLabel = `${next.daysUntil}d until next · ${next.nextLabel}`
  }

  const lastLabel = lastInjectedAt != null ? format(new Date(lastInjectedAt), "MMM d · h:mm a") : null
  const daysSince =
    lastInjectedAt != null ? Math.max(0, Math.floor((Date.now() - new Date(lastInjectedAt).getTime()) / DAY_MS)) : null
  const cycleProgress = daysSince == null || intervalDays <= 0 ? 0 : next?.overdue ? 1 : Math.min(1, daysSince / intervalDays)

  const history = entries.slice(0, 12)
  const latestEntry = history[0] ?? null
  const pastDoseCount = Math.max(0, history.length - 1)
  const pastWeekGroups = useMemo(() => {
    const older = entries.slice(1, 12)
    if (older.length === 0) return []
    // Number weeks from the full history so "Week N" matches the protocol count.
    const weekNumbers = dosedWeekNumberMap(entries)
    return groupInjectionsByDosedWeek<PeptideEntry>(older).map((group) => ({
      ...group,
      weekNumber: weekNumbers.get(group.weekKey) ?? group.weekNumber,
    }))
  }, [entries])
  const weekLabel = dosedWeekCount > 0 ? `Week ${dosedWeekCount}` : null
  const scheduleColor = next?.overdue ? alpha(colors.negative, 0.8) : next?.dueToday ? alpha(colors.primary, 0.8) : alpha(VIOLET.s400, 0.8)

  const commitCustomInterval = () => {
    const days = Math.round(Number(customInterval))
    if (Number.isFinite(days) && days >= 1 && days <= 30) setIntervalDays(days)
  }

  return (
    <View>
      <View style={styles.stats}>
        <View style={styles.stat}>
          <T v="hudMicro" c={alpha(VIOLET.s200, 0.55)}>
            Today
          </T>
          <T v="lg" w="semibold" c={fg(0.95)} tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.statValue}>
            {todayMg > 0 ? `${todayMg} mg` : "—"}
          </T>
        </View>
        <View style={[styles.stat, styles.statRule]}>
          <T v="hudMicro" c={alpha(VIOLET.s200, 0.55)}>
            Protocol
          </T>
          <T v="lg" w="semibold" c={alpha(VIOLET.s100, 0.95)} tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.statValue}>
            {weekLabel ?? "—"}
          </T>
        </View>
        <View style={[styles.stat, styles.statRule]}>
          <T v="hudMicro" c={alpha(VIOLET.s200, 0.55)}>
            Last shot
          </T>
          <T size={ui(13)} w="semibold" c={fg(0.85)} tabular style={styles.lastShot}>
            {lastLabel ?? "—"}
          </T>
        </View>
      </View>

      <View style={styles.actions}>
        <Press
          onPress={() => setInjectionOpen(true)}
          feedback="light"
          accessibilityLabel="Log injection"
          style={[styles.action, { borderColor: alpha(VIOLET.s300, 0.2) }]}
        >
          <LinearGradient colors={[alpha(VIOLET.s400, 0.12), alpha(VIOLET.s500, 0.05)]} style={absoluteFill} />
          <Syringe size={sp(3.5)} color={VIOLET.s100} strokeWidth={2} />
          <T v="hudMicro" c={VIOLET.s100}>
            Log injection
          </T>
        </Press>
        <Press
          onPress={() => setAppetiteOpen(true)}
          feedback="light"
          accessibilityLabel="Log appetite"
          style={[styles.action, styles.actionQuiet]}
        >
          <Plus size={sp(3.5)} color={mutedFg(0.9)} strokeWidth={2} />
          <T v="hudMicro" c={mutedFg(0.9)}>
            Log appetite
          </T>
        </Press>
      </View>

      <Section style={styles.spaced}>
        <SectionHeading title="Injection frequency" tinted>
          <Micro>Every {intervalDays} days</Micro>
        </SectionHeading>
        <View style={styles.chips}>
          {PRESETS.map((days) => (
            <Chip
              key={days}
              selected={intervalDays === days && customInterval === ""}
              onPress={() => {
                setIntervalDays(days)
                setCustomInterval("")
              }}
            >
              Every {days}d
            </Chip>
          ))}
          <Chip selected={customShown} onPress={() => setCustomInterval(String(intervalDays))}>
            Custom
          </Chip>
        </View>
        {customShown && (
          <Animated.View entering={riseIn} exiting={exit.fade} style={styles.custom}>
            <TextInput
              value={customInterval || String(intervalDays)}
              onChangeText={setCustomInterval}
              onBlur={commitCustomInterval}
              onSubmitEditing={commitCustomInterval}
              keyboardType="number-pad"
              returnKeyType="done"
              maxLength={2}
              selectTextOnFocus
              keyboardAppearance="dark"
              selectionColor={VIOLET.s300}
              accessibilityLabel="Custom interval days"
              style={styles.customInput}
            />
            <T v="hudCaption">days between shots</T>
          </Animated.View>
        )}
      </Section>

      <Section style={styles.spaced}>
        <SectionHeading title="Schedule" tinted>
          <T size={px(11)} w="semibold" c={next?.overdue ? colors.negative : alpha(VIOLET.s200, 0.75)} tabular>
            {untilLabel}
          </T>
        </SectionHeading>
        {lastInjectedAt && next ? (
          <View style={styles.schedule}>
            <MeterBar percent={cycleProgress * 100} color={scheduleColor}>
              {intervalDays <= 10
                ? Array.from({ length: Math.max(0, intervalDays - 1) }, (_, index) => (
                    <View key={index} style={[styles.dayTick, { left: `${((index + 1) / intervalDays) * 100}%` }]} />
                  ))
                : null}
            </MeterBar>
            <View style={styles.scheduleRow}>
              <View style={styles.scheduleEnd}>
                <T size={px(12)} c={mutedFg(0.5)}>
                  Last
                </T>
                <T size={px(12)} w="medium" c={fg(0.85)} tabular numberOfLines={1}>
                  {format(new Date(lastInjectedAt), "MMM d")}
                  {lastDoseMg != null ? ` · ${lastDoseMg} mg` : ""}
                </T>
              </View>
              <View style={styles.scheduleMid}>
                <T size={px(12)} c={mutedFg(0.5)}>
                  Cycle
                </T>
                <T size={px(12)} w="medium" c={fg(0.85)} tabular numberOfLines={1}>
                  {daysSince != null
                    ? `Day ${Math.min(daysSince, intervalDays)}${next.overdue ? "+" : ""} / ${intervalDays}`
                    : `Every ${intervalDays}d`}
                </T>
              </View>
              <View style={[styles.scheduleEnd, styles.scheduleRight]}>
                <T size={px(12)} c={mutedFg(0.5)}>
                  Next due
                </T>
                <T
                  size={px(12)}
                  w="medium"
                  c={next.overdue ? colors.negative : next.dueToday ? colors.primary : fg(0.85)}
                  tabular
                  numberOfLines={1}
                >
                  {next.nextLabel}
                </T>
              </View>
            </View>
          </View>
        ) : (
          <T v="hudCaption" c={mutedFg(0.55)}>
            Log an injection to start the schedule countdown.
          </T>
        )}
      </Section>

      <PeptideHalfLifeMeter entries={entries} lastDoseMg={lastDoseMg} lastInjectedAt={lastInjectedAt} />
      <PeptideHungerMeter hungerLogs={hungerLogs} doseEntries={entries} lastDoseMg={lastDoseMg} />

      <Section style={styles.spaced}>
        <T v="hudCaption">Recent injections</T>
        {history.length === 0 ? (
          <T v="hudCaption" c={mutedFg(0.55)}>
            No shots logged yet.
          </T>
        ) : (
          <View>
            {latestEntry ? (
              <View style={styles.latest}>
                <View style={styles.rowText}>
                  <T size={ui(15)} w="semibold" c={fg(0.95)} tabular numberOfLines={1}>
                    {latestEntry.doseMg} mg
                    {latestEntry.injectionSite ? ` · ${injectionSiteLabel(latestEntry.injectionSite)}` : ""}
                  </T>
                  <Micro opacity={0.55}>{format(new Date(latestEntry.injectedAt), "EEE · MMM d · h:mm a")}</Micro>
                </View>
                <T v="hudMicro" c={alpha(VIOLET.s200, 0.75)}>
                  Latest
                </T>
              </View>
            ) : null}
            {pastDoseCount > 0 ? (
              <View style={styles.past}>
                <Press
                  onPress={() => setPastWeeksOpen((shown) => !shown)}
                  accessibilityLabel="Past weeks"
                  accessibilityState={{ expanded: pastWeeksOpen }}
                  pressedOpacity={0.7}
                  style={styles.pastToggle}
                >
                  <View style={styles.rowText}>
                    <T size={px(12)} w="semibold" c={fg(0.8)} style={styles.pastTitle}>
                      PAST WEEKS
                    </T>
                    <Micro opacity={0.5}>
                      {pastWeekGroups.length} week{pastWeekGroups.length === 1 ? "" : "s"} · {pastDoseCount} dose
                      {pastDoseCount === 1 ? "" : "s"}
                    </Micro>
                  </View>
                  <Chevron open={pastWeeksOpen} turn={TURN} />
                </Press>
                <Collapse open={pastWeeksOpen}>
                  <View style={styles.groups}>
                    {pastWeekGroups.map((group) => (
                      <View key={group.weekKey}>
                        <View style={styles.groupHead}>
                          <T v="hudMicro" c={alpha(VIOLET.s200, 0.7)} tabular>
                            Week {group.weekNumber}
                          </T>
                          <Micro>week of {group.weekOfLabel}</Micro>
                        </View>
                        {group.entries.map((entry, index) => {
                          const key = entry.id ?? `${entry.injectedAt}-${index}`
                          const shown = expandedOlderKey === key
                          return (
                            <Press
                              key={key}
                              onPress={() => setExpandedOlderKey((previous) => (previous === key ? null : key))}
                              accessibilityState={{ expanded: shown }}
                              pressedOpacity={0.7}
                              style={[styles.older, index > 0 && styles.olderRule]}
                            >
                              <View style={styles.rowText}>
                                <T size={px(12)} w="medium" c={fg(0.75)} tabular numberOfLines={1}>
                                  {format(new Date(entry.injectedAt), "MMM d")} · {entry.doseMg} mg
                                </T>
                                <Collapse open={shown}>
                                  <Micro opacity={0.5}>
                                    {format(new Date(entry.injectedAt), "EEE · h:mm a")}
                                    {entry.injectionSite ? ` · ${injectionSiteLabel(entry.injectionSite)}` : ""}
                                  </Micro>
                                </Collapse>
                              </View>
                              <Chevron open={shown} turn={TURN_ROW} />
                            </Press>
                          )
                        })}
                      </View>
                    ))}
                  </View>
                </Collapse>
              </View>
            ) : null}
          </View>
        )}
      </Section>

      <LogInjectionSheet open={injectionOpen} onClose={() => setInjectionOpen(false)} lastSiteUsed={lastSiteUsed} />
      <LogAppetiteSheet open={appetiteOpen} onClose={() => setAppetiteOpen(false)} />
    </View>
  )
}

/** One choice in the frequency row (the web's `GlassChip`). */
function Chip({ selected, onPress, children }: { selected: boolean; onPress: () => void; children: ReactNode }) {
  const shown = useToggle(selected, buttonFade)
  const textColor = useAnimatedStyle(() => ({
    color: interpolateColor(shown.value, [0, 1], [colors.mutedForeground, colors.primary]),
  }))
  return (
    <Press onPress={onPress} accessibilityState={{ selected }} style={styles.chip}>
      <OnLayer on={selected} config={buttonFade} style={styles.chipOn} />
      <AnimatedT v="hudChip" style={textColor}>
        {children}
      </AnimatedT>
    </Press>
  )
}

/** Turns over as its accordion opens; its tint changes with it. */
function Chevron({ open, turn }: { open: boolean; turn: WithTimingConfig }) {
  const shown = useToggle(open, turn)
  const rotate = useAnimatedStyle(() => ({ transform: [{ rotate: `${shown.value * 180}deg` }] }))
  const tint = useAnimatedStyle(() => ({ opacity: shown.value }))
  return (
    <Animated.View style={rotate}>
      <ChevronDown size={sp(3.5)} color={mutedFg(0.4)} strokeWidth={2} />
      <Animated.View style={[styles.chevronTint, tint]}>
        <ChevronDown size={sp(3.5)} color={alpha(VIOLET.s200, 0.7)} strokeWidth={2} />
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  stats: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: alpha(VIOLET.s300, 0.07),
    backgroundColor: alpha(VIOLET.s400, 0.015),
  },
  stat: {
    flex: 1,
    minWidth: 0,
    minHeight: rem(5.25),
    justifyContent: "space-between",
    paddingHorizontal: sp(2.5),
    paddingVertical: sp(3.5),
  },
  // A touch under the web's text-lg so "Week 12" fits a third of a phone's width.
  statValue: { fontSize: rem(1) },
  statRule: { borderLeftWidth: 1, borderLeftColor: alpha(VIOLET.s300, 0.07) },
  lastShot: { lineHeight: ui(13) * 1.375 },
  actions: { flexDirection: "row", gap: sp(2.5), paddingVertical: sp(4) },
  action: {
    flex: 1,
    height: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(2),
    overflow: "hidden",
    borderRadius: rem(0.75),
    borderWidth: 1,
    paddingHorizontal: sp(3),
  },
  actionQuiet: { borderColor: white(0.1), backgroundColor: white(0.025) },
  spaced: { gap: sp(3) },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: sp(2) },
  chip: {
    height: sp(11),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: white(0.05),
    backgroundColor: alpha(colors.background, 0.3),
    paddingHorizontal: sp(4),
  },
  chipOn: {
    borderRadius: rem(0.75),
    borderWidth: 1,
    borderColor: wash(colors.primary, 30),
    backgroundColor: wash(colors.primary, 12),
  },
  custom: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  customInput: {
    width: sp(20),
    height: sp(9),
    borderRadius: rem(0.5),
    borderWidth: 1,
    borderColor: alpha(VIOLET.s300, 0.15),
    backgroundColor: alpha(VIOLET.s400, 0.045),
    paddingHorizontal: sp(2),
    paddingVertical: 0,
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: rem(0.875),
    fontVariant: ["tabular-nums"],
  },
  schedule: { gap: sp(2) },
  dayTick: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: white(0.15) },
  scheduleRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: sp(3) },
  scheduleEnd: { flex: 1, minWidth: 0 },
  scheduleMid: { alignItems: "center" },
  scheduleRight: { alignItems: "flex-end" },
  latest: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: sp(3), paddingBottom: sp(3) },
  rowText: { flex: 1, minWidth: 0 },
  past: { borderTopWidth: 1, borderTopColor: white(0.05) },
  pastToggle: {
    minHeight: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    paddingVertical: sp(2.5),
  },
  pastTitle: { letterSpacing: px(12) * 0.14 },
  chevronTint: { position: "absolute", left: 0, top: 0 },
  groups: { gap: sp(2), borderTopWidth: 1, borderTopColor: white(0.04), paddingTop: sp(1), paddingBottom: sp(2) },
  groupHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: sp(2),
    paddingHorizontal: sp(0.5),
    paddingTop: sp(1.5),
  },
  older: {
    minHeight: sp(10),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: sp(3),
    paddingVertical: sp(2),
    paddingLeft: sp(1),
  },
  olderRule: { borderTopWidth: 1, borderTopColor: white(0.04) },
})
