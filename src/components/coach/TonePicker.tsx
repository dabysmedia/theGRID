"use client"

import { Sparkles, Flame } from "lucide-react"
import {
  COACH_TONES,
  COACH_TONE_IDS,
  type CoachToneId,
} from "@/lib/coach/tones"
import { Segmented, type SegmentedOption } from "@/components/ui/segmented"

interface TonePickerProps {
  value: CoachToneId
  onChange: (id: CoachToneId) => void
  disabled?: boolean
  className?: string
}

const ICONS: Record<CoachToneId, typeof Sparkles> = {
  standard: Sparkles,
  blunt: Flame,
}

const OPTIONS: SegmentedOption<CoachToneId>[] = COACH_TONE_IDS.map((id) => {
  const tone = COACH_TONES[id]
  return {
    value: id,
    icon: ICONS[id],
    label: <span title={`${tone.label} — ${tone.description}`}>{tone.label}</span>,
  }
})

export function TonePicker({
  value,
  onChange,
  disabled = false,
  className,
}: TonePickerProps) {
  return (
    <Segmented
      label="Choose coach tone"
      value={value}
      onChange={onChange}
      options={OPTIONS}
      disabled={disabled}
      size="md"
      className={className}
    />
  )
}
