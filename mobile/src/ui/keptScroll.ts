/**
 * A screen that opens where it was left. A pushed screen is gone once it is
 * closed (the next one is built afresh, ahead, out of sight), so where it was
 * scrolled to is kept here, by key, for as long as the app runs, and the new
 * one is put back there as soon as its content is tall enough: before it is
 * seen when it was built ahead.
 *
 *   const kept = useKeptScroll(`settings:${user.id}`)
 *   <ScrollView {...kept} />
 */
import { useRef, useState } from "react"
import { Platform, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native"

const offsets = new Map<string, number>()
/** The browser build reports no end of a drag or glide: it remembers from the scroll itself, a few times a second. */
const WEB = Platform.OS === "web"

export function useKeptScroll(key: string) {
  const ref = useRef<ScrollViewInstance>(null)
  const [target] = useState(() => offsets.get(key) ?? 0)
  /** Still to be put back: until it is, or the reader scrolls first. */
  const pending = useRef(target > 0)
  const viewport = useRef(0)
  const content = useRef(0)

  const putBack = () => {
    if (!pending.current || viewport.current === 0) return
    const room = content.current - viewport.current
    if (room <= 0) return
    const y = Math.min(target, room)
    ref.current?.scrollTo({ y, animated: false })
    if (y >= target) pending.current = false
  }
  const remember = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offsets.set(key, Math.max(0, event.nativeEvent.contentOffset.y))
  }

  return {
    ref,
    onLayout: (event: LayoutChangeEvent) => {
      viewport.current = event.nativeEvent.layout.height
      putBack()
    },
    onContentSizeChange: (_width: number, height: number) => {
      content.current = height
      putBack()
    },
    onScrollBeginDrag: () => {
      pending.current = false
    },
    // Where it came to rest: at the end of a drag, then again at the end of the glide that follows it.
    onScrollEndDrag: remember,
    onMomentumScrollEnd: remember,
    ...(WEB ? { onScroll: remember, scrollEventThrottle: 200 } : null),
  }
}
