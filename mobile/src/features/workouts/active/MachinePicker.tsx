/**
 * The machine picker of the live workout (src/components/workouts/MachinePickerDialog.tsx): which
 * manufacturer's machine a movement is done on, so its weights are tracked per machine.
 */
import {
  getMachineBrand,
  machineLabel,
  searchMachineBrands,
  type MachineBrand,
} from "@/lib/workouts/machine-brands"
import type { MachineSelection } from "@/lib/workouts/machine-selection"
import { Ban, Check, Plus, Search } from "lucide-react-native"
import { useEffect, useState } from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { colors, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { T } from "~/ui/Text"

import { MachineBrandMark } from "./MachineBrandMark"
import { AwDialog, AwInput, ctaSurface, primary } from "./ui"

export type MachinePickerProps = {
  /** False once the caller has dismissed it: it stays mounted a moment so the dialog can close. */
  open?: boolean
  exerciseName: string
  value: MachineSelection
  /** Machines already used for this movement, surfaced first. */
  recentMachineIds: string[]
  onSelect: (selection: MachineSelection) => void
  onClose: () => void
}

export function MachinePicker({ open = true, exerciseName, value, recentMachineIds, onSelect, onClose }: MachinePickerProps) {
  const insets = useSafeAreaInsets()
  const [mounted, setMounted] = useState(false)
  const [search, setSearch] = useState("")
  const [customName, setCustomName] = useState("")
  useEffect(() => setMounted(true), [])

  const filtered = searchMachineBrands(search)
  const recentBrands: MachineBrand[] = []
  for (const id of recentMachineIds) {
    if (!id || recentBrands.some((brand) => brand.id === id)) continue
    const brand = getMachineBrand(id)
    if (brand) recentBrands.push(brand)
  }
  const isRecent = (brand: MachineBrand) => recentBrands.some((recent) => recent.id === brand.id)
  const popular = filtered.filter((brand) => brand.popular && !isRecent(brand))
  const rest = filtered.filter((brand) => !brand.popular && !isRecent(brand))
  const selectedKey = value.machineId ?? (value.machineName ? `custom:${value.machineName}` : null)
  const isNone = !value.machineId && !value.machineName
  const custom = customName.trim()

  function choose(selection: MachineSelection) {
    onSelect(selection)
    onClose()
  }

  const section = (title: string, brands: MachineBrand[]) => (
    <View>
      <T v="xs" w="medium" c={colors.mutedForeground} style={styles.sectionTitle}>
        {title}
      </T>
      {brands.map((brand) => {
        const selected = selectedKey === brand.id
        return (
          <Press
            key={brand.id}
            onPress={() => choose({ machineId: brand.id, machineName: null })}
            pressedScale={1}
            pressedOpacity={0.7}
            style={[styles.row, styles.brandRow, selected ? styles.rowSelected : null]}
            accessibilityState={{ selected }}
          >
            <MachineBrandMark machineId={brand.id} size="md" />
            <View style={styles.rowText}>
              <T v="sm" w="semibold" numberOfLines={1}>
                {machineLabel(brand.id) ?? brand.name}
              </T>
              {brand.origin ? (
                <T size={px(11)} c={colors.mutedForeground}>
                  {brand.origin}
                </T>
              ) : null}
            </View>
            {selected ? <Check size={sp(4)} color={colors.primary} strokeWidth={2} /> : null}
          </Press>
        )
      })}
    </View>
  )

  return (
    <AwDialog open={mounted && open} onClose={onClose} label={`Machine for ${exerciseName}`} fill closeButton>
      <View style={styles.header}>
        <T v="base" w="semibold" accessibilityRole="header">
          Machine for {exerciseName}
        </T>
        <T size={px(11)} c={mutedFg(0.65)} style={styles.description}>
          Every manufacturer loads differently, so we track your weights for this movement per machine. Switching
          machines never looks like lost strength.
        </T>
      </View>
      <View style={styles.search}>
        <AwInput
          leading={<Search size={sp(4)} color={mutedFg(0.5)} strokeWidth={2} />}
          placeholder="Search manufacturers…"
          value={search}
          onChangeText={setSearch}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search manufacturers"
        />
      </View>
      <ScrollView
        style={styles.list}
        contentContainerStyle={{ paddingBottom: Math.max(rem(1), insets.bottom) }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Press
          onPress={() => choose({ machineId: null, machineName: null })}
          pressedScale={1}
          pressedOpacity={0.7}
          style={[styles.row, styles.noneRow, isNone ? styles.rowSelected : null]}
          accessibilityState={{ selected: isNone }}
        >
          <View style={styles.noneIcon}>
            <Ban size={sp(4)} color={colors.mutedForeground} strokeWidth={2} />
          </View>
          <View style={styles.rowText}>
            <T v="sm" w="medium" numberOfLines={1}>
              No specific machine
            </T>
            <T size={px(11)} c={colors.mutedForeground}>
              Treat every session of this movement as one shared trend
            </T>
          </View>
          {isNone ? <Check size={sp(4)} color={colors.primary} strokeWidth={2} /> : null}
        </Press>

        {recentBrands.length > 0 && !search ? section("Your machines", recentBrands) : null}
        {popular.length > 0 ? section(search ? "Matches" : "Popular", popular) : null}
        {rest.length > 0 ? section("All manufacturers", rest) : null}
        {filtered.length === 0 ? (
          <T v="sm" c={mutedFg(0.6)} style={styles.noMatch}>
            No manufacturer matches “{search}” — add it below.
          </T>
        ) : null}

        <View style={styles.custom}>
          <T v="xs" w="medium" c={colors.mutedForeground} style={styles.customTitle}>
            Add your own
          </T>
          <View style={styles.customRow}>
            <AwInput
              style={styles.customInput}
              placeholder="e.g. Gold's Gym house brand"
              value={customName}
              onChangeText={setCustomName}
              returnKeyType="done"
              onSubmitEditing={() => custom && choose({ machineId: null, machineName: custom })}
              accessibilityLabel="Machine name"
            />
            <Press
              disabled={!custom}
              onPress={() => choose({ machineId: null, machineName: custom })}
              style={[styles.customAdd, ctaSurface, custom ? null : styles.disabled]}
            >
              <Plus size={sp(3.5)} color={colors.primary} strokeWidth={2} />
              <T v="sm" w="medium" c={colors.primary}>
                Add
              </T>
            </Press>
          </View>
        </View>
      </ScrollView>
    </AwDialog>
  )
}

const styles = StyleSheet.create({
  header: {
    borderBottomWidth: 1,
    borderBottomColor: white(0.06),
    paddingLeft: sp(4),
    paddingRight: sp(12),
    paddingTop: sp(4),
    paddingBottom: sp(3),
  },
  description: { marginTop: sp(1), lineHeight: px(11) * 1.625 },
  search: { paddingHorizontal: sp(4), paddingTop: sp(3), paddingBottom: sp(3) },
  list: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(4) },
  noneRow: { paddingVertical: sp(3) },
  brandRow: { paddingVertical: sp(2.5) },
  rowSelected: { backgroundColor: primary(0.07) },
  rowText: { flex: 1, minWidth: 0 },
  noneIcon: {
    width: sp(8),
    height: sp(8),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.1),
    backgroundColor: white(0.05),
    alignItems: "center",
    justifyContent: "center",
  },
  sectionTitle: { paddingHorizontal: sp(4), paddingTop: sp(3), paddingBottom: sp(1) },
  noMatch: { paddingHorizontal: sp(4), paddingVertical: sp(5), textAlign: "center" },
  custom: {
    marginTop: sp(1),
    borderTopWidth: 1,
    borderTopColor: white(0.06),
    paddingHorizontal: sp(4),
    paddingTop: sp(3),
    paddingBottom: sp(1),
  },
  customTitle: { paddingBottom: sp(2) },
  customRow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  customInput: { flex: 1 },
  customAdd: {
    height: sp(11),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(1),
    paddingHorizontal: sp(3),
    borderRadius: radius.lg,
  },
  disabled: { opacity: 0.5 },
})
