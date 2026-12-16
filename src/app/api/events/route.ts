import { NextRequest } from "next/server"
import { resolveSignedInUserId, UserError } from "@/lib/current-user"
import { subscribeLive } from "@/lib/realtime/bus"
import { sseComment, sseMessage } from "@/lib/realtime/sse"
import { LIVE_HEARTBEAT_MS, LIVE_STREAM_MS, type LiveReady } from "@/lib/realtime/types"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * GET → the signed-in profile's live updates, as server-sent events (see src/lib/realtime/types.ts):
 * `ready` first, then a `live` message each time a friend request, invite or join request changes
 * something for them. Comment lines keep it busy; it ends after a few minutes and the app reconnects.
 */
export async function GET(req: NextRequest) {
  let userId: string
  try {
    userId = await resolveSignedInUserId(req)
  } catch (err) {
    if (err instanceof UserError) return Response.json({ error: err.message }, { status: err.status })
    throw err
  }

  const encoder = new TextEncoder()
  let stop = () => {}
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true
      const write = (text: string) => {
        if (!open) return
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          stop()
        }
      }
      const unsubscribe = subscribeLive(userId, (event) => write(sseMessage("live", event)))
      const heartbeat = setInterval(() => write(sseComment("ping")), LIVE_HEARTBEAT_MS)
      const lifetime = setTimeout(() => stop(), LIVE_STREAM_MS)
      stop = () => {
        if (!open) return
        open = false
        unsubscribe()
        clearInterval(heartbeat)
        clearTimeout(lifetime)
        req.signal.removeEventListener("abort", stop)
        try {
          controller.close()
        } catch {
          /* already closed by the client going away */
        }
      }
      req.signal.addEventListener("abort", stop)
      const ready: LiveReady = { at: Date.now() }
      // `retry`: how soon an EventSource would come back (the app keeps its own timing).
      write("retry: 2000\n" + sseMessage("ready", ready))
    },
    cancel() {
      stop()
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      // no-transform: nothing on the way (Next's own gzip included) may hold the stream back to compress it.
      "Cache-Control": "private, no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  })
}
