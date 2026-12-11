"use client"

import { useEffect, useState } from "react"
import {
  CategoryLogDialog,
  CategoryLogSubmitButton,
} from "@/components/trackers/CategoryLogDialog"
import { BowelToiletIcon } from "@/components/BowelToiletIcon"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Segmented } from "@/components/ui/segmented"
import { surfaceCardSelectedClass } from "@/components/ui/styles"
import { useActiveDate } from "@/context/DateContext"
import { cn, formatDisplayDate, parseLocalDate } from "@/lib/utils"
import { apiFetch } from "@/lib/api-fetch"

const BOWEL_COLOR = "#92400e"

const bristolLabels: Record<number, string> = {
  0: "No poop",
  1: "Hard lumps",
  2: "Lumpy sausage",
  3: "Cracked sausage",
  4: "Smooth snake",
  5: "Soft blobs",
  6: "Mushy",
  7: "Liquid",
}

export interface LogBowelDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: (entry?: unknown) => void
}

export function LogBowelDialog({ open, onOpenChange, onSaved }: LogBowelDialogProps) {
  const { activeDate } = useActiveDate()
  const [bristolScale, setBristolScale] = useState(4)
  const [notes, setNotes] = useState("")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) {
      setBristolScale(4)
      setNotes("")
      setSubmitting(false)
    }
  }, [open])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (submitting) return

    setSubmitting(true)
    try {
      const res = await apiFetch("/api/bowel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: activeDate,
          time: new Date().toISOString(),
          bristolScale,
          notes: notes || null,
        }),
      })

      if (res.ok) {
        const entry = await res.json().catch(() => null)
        onOpenChange(false)
        onSaved?.(entry)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <CategoryLogDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Log bowel"
      description={formatDisplayDate(parseLocalDate(activeDate))}
      accentColor={BOWEL_COLOR}
      footer={
        <CategoryLogSubmitButton form="log-bowel-form" disabled={submitting}>
          {submitting ? "Saving…" : `Log · ${bristolLabels[bristolScale]}`}
        </CategoryLogSubmitButton>
      }
    >
      <form id="log-bowel-form" onSubmit={handleSubmit} className="space-y-5">
        <div
          className="relative flex flex-col items-center overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.04] via-transparent to-[#92400e]/[0.08] px-4 py-6 text-center"
        >
          <BowelToiletIcon
            value={bristolScale === 0 ? "—" : bristolScale}
            size="md"
            className="mb-3"
          />
          <p className="font-heading text-xl font-semibold tracking-tight">
            {bristolLabels[bristolScale]}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {bristolScale === 0 ? "No movement check-in" : `Bristol type ${bristolScale}`}
          </p>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium text-muted-foreground">Bristol scale</Label>
          <Button
            type="button"
            variant="outline"
            aria-pressed={bristolScale === 0}
            className={cn(
              "h-11 w-full touch-manipulation",
              bristolScale === 0 && cn(surfaceCardSelectedClass, "text-primary hover:text-primary"),
            )}
            onClick={() => setBristolScale(0)}
          >
            No poop
          </Button>
          <Segmented
            label="Bristol type"
            value={String(bristolScale)}
            onChange={(v) => setBristolScale(Number(v))}
            options={[1, 2, 3, 4, 5, 6, 7].map((s) => ({ value: String(s), label: String(s) }))}
            size="lg"
            stretch
            className="tabular-nums"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="log-bowel-notes" className="text-xs font-medium text-muted-foreground">
            Notes
          </Label>
          <Input
            id="log-bowel-notes"
            type="text"
            placeholder="Optional notes…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="h-11"
          />
        </div>
      </form>
    </CategoryLogDialog>
  )
}
