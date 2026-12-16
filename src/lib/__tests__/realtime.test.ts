import { describe, expect, it, vi } from "vitest"
import { liveStreamCount, publishLive, subscribeLive } from "@/lib/realtime/bus"
import { createSseParser, sseComment, sseMessage, type SseMessage } from "@/lib/realtime/sse"

describe("server-sent events", () => {
  it("writes ASCII only, and reads back the same data", () => {
    const data = { topics: ["friends"], note: { kind: "friend-request", from: { id: "a", name: "José 💪" } } }
    const wire = sseMessage("live", data)
    expect(/^[\x00-\x7e]*$/.test(wire)).toBe(true)
    const got: SseMessage[] = []
    createSseParser((m) => got.push(m)).push(wire)
    expect(got).toHaveLength(1)
    expect(got[0]!.event).toBe("live")
    expect(JSON.parse(got[0]!.data)).toEqual(data)
  })

  it("reads messages split anywhere, skipping comments, retry and CRLF", () => {
    const wire =
      "retry: 2000\r\n" + sseMessage("ready", { at: 1 }) + sseComment("ping") + sseMessage("live", { topics: ["communities"] })
    for (let size = 1; size <= 7; size++) {
      const got: SseMessage[] = []
      const parser = createSseParser((m) => got.push(m))
      for (let i = 0; i < wire.length; i += size) parser.push(wire.slice(i, i + size))
      expect(got.map((m) => m.event)).toEqual(["ready", "live"])
      expect(JSON.parse(got[1]!.data)).toEqual({ topics: ["communities"] })
    }
  })

  it("holds a message until its blank line arrives", () => {
    const got: SseMessage[] = []
    const parser = createSseParser((m) => got.push(m))
    parser.push("event: live\ndata: {}\n")
    expect(got).toHaveLength(0)
    parser.push("\n")
    expect(got).toEqual([{ event: "live", data: "{}" }])
  })
})

describe("live bus", () => {
  it("delivers to every open stream of the named profiles, once each", () => {
    const a1 = vi.fn()
    const a2 = vi.fn()
    const b = vi.fn()
    const offA1 = subscribeLive("bus-a", a1)
    const offA2 = subscribeLive("bus-a", a2)
    const offB = subscribeLive("bus-b", b)
    expect(liveStreamCount("bus-a")).toBe(2)

    expect(publishLive(["bus-a", "bus-a", null, "nobody"], { topics: ["friends"] })).toBe(2)
    expect(a1).toHaveBeenCalledTimes(1)
    expect(a2).toHaveBeenCalledTimes(1)
    expect(b).not.toHaveBeenCalled()

    offA1()
    offA1()
    publishLive(["bus-a", "bus-b"], { topics: ["communities"] })
    expect(a1).toHaveBeenCalledTimes(1)
    expect(a2).toHaveBeenCalledTimes(2)
    expect(b).toHaveBeenCalledWith({ topics: ["communities"] })

    offA2()
    offB()
    expect(liveStreamCount("bus-a")).toBe(0)
  })

  it("keeps going past a listener that throws", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const good = vi.fn()
    const offBad = subscribeLive("bus-c", () => {
      throw new Error("gone")
    })
    const offGood = subscribeLive("bus-c", good)
    expect(publishLive(["bus-c"], { topics: ["friends"] })).toBe(1)
    expect(good).toHaveBeenCalledTimes(1)
    offBad()
    offGood()
    error.mockRestore()
  })
})
