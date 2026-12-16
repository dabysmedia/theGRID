/**
 * The banner's one slot: the latest live note (someone sent a friend request, accepted one, invited
 * you somewhere, asked to join). A newer note replaces the one showing.
 */
import { useSyncExternalStore } from "react"

import type { LiveNote } from "@/lib/realtime/types"

export type ShownNote = { id: number; note: LiveNote }

let shown: ShownNote | null = null
let seq = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

export function showLiveNote(note: LiveNote) {
  seq += 1
  shown = { id: seq, note }
  emit()
}

/** Puts the banner away (only if `id` is still the one showing). */
export function dismissLiveNote(id: number) {
  if (shown?.id !== id) return
  shown = null
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const read = () => shown

export function useLiveNote(): ShownNote | null {
  return useSyncExternalStore(subscribe, read, read)
}
