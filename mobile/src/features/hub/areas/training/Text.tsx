/**
 * The app's `<T>`, with the web page's line height on exact sizes. The web
 * source writes small text as `text-[10px]` and so on, which inherits the
 * page's 1.5 line height; chips and rows are sized by it. A `lineHeight` in
 * `style` still wins (`leading-snug`, `leading-relaxed`).
 */
import type { ComponentProps } from "react"

import { T as BaseT } from "~/ui/Text"

const PAGE_LEADING = 1.5

export function T({ size, style, ...rest }: ComponentProps<typeof BaseT>) {
  return (
    <BaseT
      {...rest}
      size={size}
      style={size ? [{ lineHeight: Math.round(size * PAGE_LEADING * 100) / 100 }, style] : style}
    />
  )
}
