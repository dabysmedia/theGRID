/**
 * Protocol (optional) closes the feed: the vial and the next-dose cue head the
 * area, the dose cycle grows out below, and More adds the schedule, the meters,
 * the log buttons and the injection history. Port of the Protocol `FeedSection`
 * in WeeklyHero.tsx. Renders nothing when the protocol is switched off.
 */
import { StyleSheet, View, useWindowDimensions } from "react-native"

import { PEPTIDE_COLOR } from "@/lib/peptides"

import { useProtocol } from "~/features/hub/areas/protocol/data"
import { VIOLET } from "~/features/hub/areas/protocol/palette"
import { PeptideVial } from "~/features/hub/areas/protocol/PeptideVial"
import { ProtocolDetail } from "~/features/hub/areas/protocol/ProtocolDetail"
import { ProtocolMore } from "~/features/hub/areas/protocol/ProtocolMore"
import { FeedAreaTitle, FeedMore, FeedMoreToggle, FeedSection, useFeedMore } from "~/features/hub/feed/Feed"
import { alpha, colors, mutedFg, px, rem, sp } from "~/theme"
import { T } from "~/ui/Text"

export function ProtocolArea() {
  const protocol = useProtocol()
  const more = useFeedMore()
  const { height } = useWindowDimensions()
  const { next, lastDoseMg, loading, failed } = protocol
  // The web's --hub-protocol-glyph on a phone: clamp(3.25rem, 7.1svh, 4.5rem).
  const glyph = Math.min(rem(4.5), Math.max(rem(3.25), height * 0.071))

  let cue = "Log first shot"
  if (failed) cue = "Could not load protocol"
  else if (loading) cue = "Syncing"
  else if (next) {
    if (next.overdue) cue = `${Math.abs(next.daysUntil)}d overdue`
    else if (next.dueToday) cue = "Due today"
    else if (next.daysUntil === 1) cue = "Next · tomorrow"
    else cue = `${next.daysUntil}d until next`
  }

  return (
    <FeedSection
      show={protocol.enabled}
      label="Protocol"
      accent={PEPTIDE_COLOR}
      detail={
        <>
          <ProtocolDetail protocol={protocol} />
          <FeedMore open={more.open} accent={PEPTIDE_COLOR}>
            <ProtocolMore protocol={protocol} />
          </FeedMore>
        </>
      }
    >
      <View style={styles.header}>
        {/* The dose badge hangs off the vial's corner: leave it room beside the text. */}
        <View style={styles.glyph}>
          <PeptideVial size={glyph} doseMg={lastDoseMg} />
        </View>
        <View style={styles.text}>
          <FeedAreaTitle color={PEPTIDE_COLOR}>Protocol</FeedAreaTitle>
          <T
            v="base"
            w="semibold"
            c={next?.overdue ? colors.negative : next?.dueToday ? colors.primary : alpha(VIOLET.s100, 0.9)}
            numberOfLines={2}
            style={styles.cue}
          >
            {cue}
          </T>
          <T size={px(11)} c={mutedFg(0.75)} tabular numberOfLines={1} style={styles.last}>
            {lastDoseMg != null ? `Last ${lastDoseMg} mg` : "No dose logged"}
          </T>
        </View>
        <FeedMoreToggle {...more} color={PEPTIDE_COLOR} title="Protocol" />
      </View>
    </FeedSection>
  )
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(1), paddingVertical: sp(1) },
  glyph: { marginRight: sp(2.5), opacity: 0.9 },
  text: { flex: 1, minWidth: 0 },
  cue: { marginTop: sp(1), lineHeight: rem(1.25) },
  last: { marginTop: sp(1) },
})
