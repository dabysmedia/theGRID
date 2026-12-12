import type { QuickLogSheetProps } from "~/features/quicklog/QuickLog"
import { mutedFg } from "~/theme"
import { Button } from "~/ui/Button"
import { Sheet } from "~/ui/Sheet"
import { T } from "~/ui/Text"

/** Stands in for a log that has not been ported yet. */
export function ComingSoonSheet({ open, onClose, title }: Pick<QuickLogSheetProps, "open" | "onClose"> & { title: string }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <Button variant="outline" onPress={onClose}>
          Close
        </Button>
      }
    >
      <T v="sm" c={mutedFg(0.85)}>
        This log is not in the app yet. Use the web app for now.
      </T>
    </Sheet>
  )
}
