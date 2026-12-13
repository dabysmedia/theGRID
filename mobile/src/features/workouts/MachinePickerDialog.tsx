/**
 * Choosing the manufacturer's machine a movement is performed on, so its
 * weights are tracked per machine. Port of the web app's
 * src/components/workouts/MachinePickerDialog.tsx.
 *
 * The list stays in the sheet while it slides away (phone-only: it emptied as the sheet closed).
 */
import { Ban, Check, Plus, Search } from "lucide-react-native"
import { useState } from "react"
import { ScrollView, StyleSheet, TextInput, View } from "react-native"

import {
  getMachineBrand,
  machineLabel,
  searchMachineBrands,
  type MachineBrand,
} from "@/lib/workouts/machine-brands"

import { MachineBrandMark } from "~/features/workouts/MachineBrandMark"
import { alpha, colors, mutedFg, px, radius, rem, sp, white } from "~/theme"
import { Press } from "~/ui/Press"
import { Sheet } from "~/ui/Sheet"
import { T, fontFamily } from "~/ui/Text"

import { SHEET_LINGER_MS, useLinger } from "./motion"

export interface MachinePick {
  machineId: string | null
  machineName: string | null
}

export function MachinePickerDialog({
  open,
  onClose,
  exerciseName,
  value,
  onSelect,
  recentMachineIds = [],
}: {
  open: boolean
  onClose: () => void
  exerciseName: string
  value: MachinePick
  onSelect: (selection: MachinePick) => void
  /** Machines already used for this movement, surfaced first. */
  recentMachineIds?: string[]
}) {
  // The sheet keeps drawing while it slides down, so the list stays until it is gone.
  const body = useLinger(open ? true : null, SHEET_LINGER_MS)
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`Machine for ${exerciseName}`}
      subtitle="Every manufacturer loads differently, so we track your weights for this movement per machine. Switching machines never looks like lost strength."
      accent={colors.primary}
      scroll={false}
    >
      {body.value ? (
        <MachinePickerBody onClose={onClose} value={value} onSelect={onSelect} recentMachineIds={recentMachineIds} />
      ) : null}
    </Sheet>
  )
}

function MachinePickerBody({
  onClose,
  value,
  onSelect,
  recentMachineIds,
}: {
  onClose: () => void
  value: MachinePick
  onSelect: (selection: MachinePick) => void
  recentMachineIds: string[]
}) {
  const [search, setSearch] = useState("")
  const [customName, setCustomName] = useState("")
  const [focused, setFocused] = useState<"search" | "custom" | null>(null)

  const filtered = searchMachineBrands(search)

  const recentBrands: MachineBrand[] = []
  const seen = new Set<string>()
  for (const id of recentMachineIds) {
    if (!id || seen.has(id)) continue
    const brand = getMachineBrand(id)
    if (!brand) continue
    seen.add(id)
    recentBrands.push(brand)
  }
  const isRecent = (brand: MachineBrand) => recentBrands.some((r) => r.id === brand.id)
  const popular = filtered.filter((b) => b.popular && !isRecent(b))
  const rest = filtered.filter((b) => !b.popular && !isRecent(b))

  const selectedKey = value.machineId ?? (value.machineName ? `custom:${value.machineName}` : null)
  const isNone = !value.machineId && !value.machineName

  function choose(selection: MachinePick) {
    onSelect(selection)
    onClose()
  }

  function addCustom() {
    const name = customName.trim()
    if (!name) return
    choose({ machineId: null, machineName: name })
  }

  return (
    <View style={styles.body}>
      <View style={styles.top}>
        <View style={[styles.field, focused === "search" ? styles.fieldFocused : null]}>
          <Search size={sp(4)} color={mutedFg(0.5)} strokeWidth={2} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            onFocus={() => setFocused("search")}
            onBlur={() => setFocused(null)}
            placeholder="Search manufacturers…"
            placeholderTextColor={mutedFg(0.6)}
            accessibilityLabel="Search manufacturers"
            selectionColor={colors.primary}
            keyboardAppearance="dark"
            returnKeyType="search"
            autoCorrect={false}
            style={styles.input}
          />
        </View>
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Press
          onPress={() => choose({ machineId: null, machineName: null })}
          pressedScale={0.99}
          pressedOpacity={0.75}
          accessibilityState={{ selected: isNone }}
          style={[styles.row, styles.rowTall, isNone ? styles.rowSelected : null]}
        >
          <View style={styles.none}>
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

        {recentBrands.length > 0 && !search ? (
          <BrandSection title="Your machines" brands={recentBrands} selectedKey={selectedKey} onChoose={choose} />
        ) : null}
        {popular.length > 0 ? (
          <BrandSection title={search ? "Matches" : "Popular"} brands={popular} selectedKey={selectedKey} onChoose={choose} />
        ) : null}
        {rest.length > 0 ? (
          <BrandSection title="All manufacturers" brands={rest} selectedKey={selectedKey} onChoose={choose} />
        ) : null}

        {filtered.length === 0 ? (
          <T v="sm" c={mutedFg(0.6)} style={styles.noMatch}>
            No manufacturer matches “{search}”. Add it below.
          </T>
        ) : null}

        <View style={styles.own}>
          <T v="xs" w="medium" c={colors.mutedForeground} style={styles.ownTitle}>
            Add your own
          </T>
          <View style={styles.ownRow}>
            <View style={[styles.field, styles.ownField, focused === "custom" ? styles.fieldFocused : null]}>
              <TextInput
                value={customName}
                onChangeText={setCustomName}
                onFocus={() => setFocused("custom")}
                onBlur={() => setFocused(null)}
                onSubmitEditing={addCustom}
                placeholder="e.g. Gold's Gym house brand"
                placeholderTextColor={mutedFg(0.6)}
                accessibilityLabel="Your own machine"
                selectionColor={colors.primary}
                keyboardAppearance="dark"
                returnKeyType="done"
                style={styles.input}
              />
            </View>
            <Press onPress={addCustom} disabled={!customName.trim()} feedback="light" style={styles.add}>
              <Plus size={sp(3.5)} color={colors.primary} strokeWidth={2} />
              <T v="sm" w="medium" c={colors.primary}>
                Add
              </T>
            </Press>
          </View>
        </View>
      </ScrollView>
    </View>
  )
}

function BrandSection({
  title,
  brands,
  selectedKey,
  onChoose,
}: {
  title: string
  brands: MachineBrand[]
  selectedKey: string | null
  onChoose: (selection: MachinePick) => void
}) {
  return (
    <View>
      <T v="xs" w="medium" c={colors.mutedForeground} accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </T>
      {brands.map((brand) => {
        const selected = selectedKey === brand.id
        return (
          <Press
            key={brand.id}
            onPress={() => onChoose({ machineId: brand.id, machineName: null })}
            pressedScale={0.99}
            pressedOpacity={0.75}
            accessibilityState={{ selected }}
            style={[styles.row, selected ? styles.rowSelected : null]}
          >
            <MachineBrandMark machineId={brand.id} size="md" variant="plate" />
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
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  top: { paddingHorizontal: sp(4), paddingTop: sp(3), paddingBottom: sp(3) },
  field: {
    height: sp(11),
    flexDirection: "row",
    alignItems: "center",
    gap: sp(2),
    paddingHorizontal: sp(3),
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: white(0.15),
    backgroundColor: white(0.03),
  },
  fieldFocused: { borderColor: alpha(colors.primary, 0.5), backgroundColor: white(0.05) },
  input: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    paddingVertical: 0,
    color: colors.foreground,
    fontFamily: fontFamily.regular,
    fontSize: rem(1),
    outlineWidth: 0,
  },
  list: { paddingBottom: sp(6) },
  row: { flexDirection: "row", alignItems: "center", gap: sp(3), paddingHorizontal: sp(4), paddingVertical: sp(2.5) },
  rowTall: { paddingVertical: sp(3) },
  rowSelected: { backgroundColor: alpha(colors.primary, 0.07) },
  rowText: { flex: 1, minWidth: 0 },
  none: {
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
  own: {
    marginTop: sp(1),
    paddingHorizontal: sp(4),
    paddingTop: sp(3),
    paddingBottom: sp(1),
    borderTopWidth: 1,
    borderTopColor: white(0.04),
  },
  ownTitle: { paddingBottom: sp(2) },
  ownRow: { flexDirection: "row", alignItems: "center", gap: sp(2) },
  ownField: { flex: 1 },
  add: {
    height: sp(11),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: sp(1),
    paddingHorizontal: sp(3.5),
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: alpha(colors.primary, 0.25),
    backgroundColor: alpha(colors.primary, 0.1),
  },
})
