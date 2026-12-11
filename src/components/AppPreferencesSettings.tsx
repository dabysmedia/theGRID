"use client"

import { useId } from "react"
import { Hand, RefreshCw, Smartphone, Wind, type LucideIcon } from "lucide-react"
import { IconChip } from "@/components/ui/icon-chip"
import { Switch } from "@/components/ui/switch"
import { sectionDescriptionClass } from "@/components/ui/styles"
import { useAppPreferences } from "@/lib/use-app-preferences"
import type { AppPreferences } from "@/lib/app-preferences"

type PreferenceRow = {
  key: keyof AppPreferences
  icon: LucideIcon
  title: string
  description: string
}

const ROWS: PreferenceRow[] = [
  {
    key: "haptics",
    icon: Hand,
    title: "Haptic feedback",
    description: "Buzz when you log a set, a rest timer ends, or a barcode scans.",
  },
  {
    key: "keepAwake",
    icon: Smartphone,
    title: "Keep screen on during workouts",
    description: "Stops your phone from locking between sets while a workout is running.",
  },
  {
    key: "pullToRefresh",
    icon: RefreshCw,
    title: "Pull to refresh",
    description: "Pull down at the top of a page to re-sync health data.",
  },
  {
    key: "reduceMotion",
    icon: Wind,
    title: "Reduce motion",
    description: "Turns off page and card animations, even if your phone's motion setting is on.",
  },
]

/** Settings → App experience. Saved per profile on this device. */
export function AppPreferencesSettings() {
  const { prefs, update, ready } = useAppPreferences()

  return (
    <div className="divide-y divide-white/[0.07]">
      {ROWS.map((row) => (
        <PreferenceSwitch
          key={row.key}
          row={row}
          checked={prefs[row.key]}
          disabled={!ready}
          onChange={(value) => update({ [row.key]: value })}
        />
      ))}
    </div>
  )
}

function PreferenceSwitch({
  row,
  checked,
  disabled,
  onChange,
}: {
  row: PreferenceRow
  checked: boolean
  disabled: boolean
  onChange: (value: boolean) => void
}) {
  const titleId = useId()
  const descriptionId = useId()
  return (
    <div className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0">
      <IconChip icon={row.icon} tone={checked ? "primary" : "neutral"} size="sm" />
      <div className="min-w-0 flex-1">
        <p id={titleId} className="text-sm font-semibold text-foreground">{row.title}</p>
        <p id={descriptionId} className={sectionDescriptionClass}>{row.description}</p>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      />
    </div>
  )
}
