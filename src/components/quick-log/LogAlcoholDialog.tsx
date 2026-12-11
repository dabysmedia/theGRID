"use client"

import { useEffect, useState } from "react"
import { Beer } from "lucide-react"
import {
  CategoryLogDialog,
  CategoryLogSubmitButton,
} from "@/components/trackers/CategoryLogDialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Segmented } from "@/components/ui/segmented"
import { useActiveDate } from "@/context/DateContext"
import { formatDisplayDate, parseLocalDate } from "@/lib/utils"
import { apiFetch } from "@/lib/api-fetch"

const AMBER = "#f59e0b"
const DRINK_TYPES = ["beer", "wine", "spirits", "cocktail", "other"] as const

export interface LogAlcoholDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: (entry?: unknown) => void
}

export function LogAlcoholDialog({ open, onOpenChange, onSaved }: LogAlcoholDialogProps) {
  const { activeDate } = useActiveDate()
  const [drinkType, setDrinkType] = useState<string>("beer")
  const [quantity, setQuantity] = useState("1")
  const [units, setUnits] = useState("1")
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) {
      setDrinkType("beer")
      setQuantity("1")
      setUnits("1")
      setSubmitting(false)
      setSubmitError(null)
    }
  }, [open])

  const qty = parseFloat(quantity)
  const unitN = parseFloat(units)
  const valid =
    Number.isFinite(qty) && qty > 0 && Number.isFinite(unitN) && unitN > 0

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!valid || submitting) return

    setSubmitting(true)
    setSubmitError(null)
    try {
      const res = await apiFetch("/api/alcohol", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: activeDate,
          drinkType,
          quantity: qty,
          units: unitN,
        }),
      })

      if (res.ok) {
        const entry = await res.json().catch(() => null)
        onOpenChange(false)
        onSaved?.(entry)
        return
      }
      const data = await res.json().catch(() => null)
      setSubmitError(data && typeof data.error === "string" ? data.error : "Could not save.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <CategoryLogDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Log drink"
      description={formatDisplayDate(parseLocalDate(activeDate))}
      icon={Beer}
      accentColor={AMBER}
      footer={
        <CategoryLogSubmitButton form="log-alcohol-form" disabled={submitting || !valid}>
          {submitting
            ? "Saving…"
            : valid
              ? `Log ${unitN} unit${unitN === 1 ? "" : "s"}`
              : "Log drink"}
        </CategoryLogSubmitButton>
      }
    >
      <form id="log-alcohol-form" onSubmit={handleSubmit} className="space-y-5">
        <Segmented
          label="Drink type"
          value={drinkType}
          onChange={setDrinkType}
          options={DRINK_TYPES.map((d) => ({
            value: d,
            label: d.charAt(0).toUpperCase() + d.slice(1),
          }))}
          size="lg"
          stretch
        />

        <div
          className="relative overflow-hidden rounded-xl border border-white/10 bg-gradient-to-b from-white/[0.04] via-transparent to-[#f59e0b]/[0.08] px-4 py-6 text-center"
        >
          <p className="mb-2 text-xs font-medium text-muted-foreground">Standard units</p>
          <input
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0"
            placeholder="0"
            value={units}
            onChange={(e) => setUnits(e.target.value)}
            autoFocus
            className="w-full bg-transparent text-center font-heading text-5xl font-semibold tabular-nums tracking-tight text-foreground outline-none placeholder:text-muted-foreground/25"
            aria-label="Standard units"
          />
          <p className="type-hud-unit mt-1">units · {drinkType}</p>
        </div>

        <div className="space-y-2">
          <Label className="text-xs font-medium text-muted-foreground">Quantity</Label>
          <Segmented
            label="Quantity"
            value={quantity}
            onChange={setQuantity}
            options={["0.5", "1", "2", "3"].map((n) => ({ value: n, label: `${n}x` }))}
            size="lg"
            stretch
          />
          <Input
            type="number"
            inputMode="decimal"
            step="0.5"
            min="0"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            className="h-11"
            aria-label="Custom quantity"
          />
        </div>
        {submitError && (
          <p className="text-sm text-destructive" role="alert">
            {submitError}
          </p>
        )}
      </form>
    </CategoryLogDialog>
  )
}
