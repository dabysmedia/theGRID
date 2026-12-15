/**
 * The app's `T`, with the web's leading for arbitrary sizes. On the web a
 * `text-[10px]` label inherits the page's 1.5 line height; the shared `T`
 * keeps its variant's line height when only `size` is given, which makes small
 * labels as tall as body text. Here a sized text gets 1.5 × its size unless
 * its own style says otherwise.
 */
import type { ComponentProps } from "react"

import { T as BaseT } from "~/ui/Text"

export function T(props: ComponentProps<typeof BaseT>) {
  if (props.size == null) return <BaseT {...props} />
  return <BaseT {...props} style={[{ lineHeight: Math.round(props.size * 150) / 100 }, props.style]} />
}
