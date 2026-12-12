import { ComingSoonSheet } from "~/features/quicklog/ComingSoonSheet"
import type { QuickLogSheetProps } from "~/features/quicklog/QuickLog"

/** Placeholder: replace with the port of the web app's dialog. */
export function LogFoodSheet({ open, onClose }: QuickLogSheetProps) {
  return <ComingSoonSheet open={open} onClose={onClose} title="Log food" />
}
