/**
 * Live updates in the app (the server side is src/lib/realtime). While the app is open and signed
 * in, it keeps one stream to `/api/events`. Each message refetches what it changed (the bell,
 * friends, communities, profiles) and a note from someone else drops a banner.
 *
 * Nothing is missed: every time the stream is (re)opened, the server first says `ready`, and only
 * then does the app refetch everything social once, so whatever happened while it was closed (the
 * phone asleep, the app in the background, a request sent the instant the app opened) shows too.
 * Where the stream can't be had (a server from before it, a network that holds it back), the same
 * refetch runs every 30 seconds instead, until the stream comes back.
 */
import type { QueryClient } from "@tanstack/react-query"
import { AppState, Platform } from "react-native"

import { createSseParser } from "@/lib/realtime/sse"
import { LIVE_EVENTS_PATH, type LiveEvent, type LiveTopic } from "@/lib/realtime/types"

import { apiFetch } from "~/api/client"
import { COMMUNITIES_PATH } from "~/features/communities/api"
import { readsFriends } from "~/features/profile/friends"
import { showLiveNote } from "~/realtime/notes"

const ALL_TOPICS: LiveTopic[] = ["friends", "communities"]

/** While there is no stream: how often the bell and lists are refetched instead. */
const FALLBACK_POLL_MS = 30_000
/** Waits before trying a failed stream again, one more step each time it fails in a row. */
const RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000]
/** A server without `/api/events` (404): ask again this rarely; polling covers the meantime. */
const NOT_THERE_RETRY_MS = 5 * 60_000

function readsTopic(topic: LiveTopic, path: unknown): boolean {
  if (typeof path !== "string") return false
  if (topic === "friends") return readsFriends(path)
  return path.startsWith(COMMUNITIES_PATH)
}

/** Refetches the profile's queries that read any of `topics` (on screen now, or the next time they show). */
function refresh(client: QueryClient, userId: string, topics: LiveTopic[]) {
  return client.invalidateQueries({
    predicate: (query) =>
      query.queryKey[0] === "api" && query.queryKey[1] === userId && topics.some((topic) => readsTopic(topic, query.queryKey[2])),
  })
}

/** Bytes to text. The server sends ASCII only (src/lib/realtime/sse.ts escapes the rest), so the fallback is exact. */
function textDecoder(): (bytes: Uint8Array) => string {
  if (typeof TextDecoder !== "undefined") {
    const decoder = new TextDecoder()
    return (bytes) => decoder.decode(bytes, { stream: true })
  }
  return (bytes) => {
    let text = ""
    for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]!)
    return text
  }
}

class StreamStatus extends Error {
  status: number
  constructor(status: number) {
    super(`Live updates answered ${status}.`)
    this.status = status
  }
}

/**
 * Keeps `userId`'s stream open while the app is in the foreground, and reopens it when it ends.
 * Returns the function that stops it all (signing out, switching profiles).
 */
export function startLiveUpdates(userId: string, client: QueryClient): () => void {
  let stopped = false
  let foreground = Platform.OS === "web" || AppState.currentState !== "background"
  let current: AbortController | null = null
  /** The open stream has said `ready`: messages are flowing. */
  let live = false
  let failures = 0
  let retry: ReturnType<typeof setTimeout> | null = null

  const schedule = (ms: number) => {
    if (retry) clearTimeout(retry)
    retry = setTimeout(() => {
      retry = null
      void connect()
    }, ms)
  }

  const onMessage = (event: string, data: string) => {
    if (event === "ready") {
      live = true
      failures = 0
      void refresh(client, userId, ALL_TOPICS)
      return
    }
    if (event !== "live") return
    let message: LiveEvent
    try {
      message = JSON.parse(data) as LiveEvent
    } catch {
      return
    }
    void refresh(client, userId, Array.isArray(message.topics) ? message.topics : ALL_TOPICS)
    if (message.note) showLiveNote(message.note)
  }

  const connect = async () => {
    if (stopped || !foreground || current) return
    const mine = new AbortController()
    current = mine
    let wasLive = false
    let notThere = false
    try {
      const response = await apiFetch(LIVE_EVENTS_PATH, { signal: mine.signal, headers: { Accept: "text/event-stream" } })
      if (!response.ok || !response.body) throw new StreamStatus(response.status)
      const reader = response.body.getReader()
      const decode = textDecoder()
      const parser = createSseParser(({ event, data }) => onMessage(event, data))
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) parser.push(decode(value))
        wasLive ||= live
      }
    } catch (error) {
      notThere = error instanceof StreamStatus && error.status === 404
    } finally {
      wasLive ||= live
      live = false
      if (current === mine) current = null
    }
    if (stopped || mine.signal.aborted) return
    // The server ends every stream after a few minutes: straight back. Anything else waits a little longer each time.
    if (wasLive) {
      schedule(0)
      return
    }
    failures += 1
    schedule(notThere ? NOT_THERE_RETRY_MS : RETRY_MS[Math.min(failures, RETRY_MS.length) - 1]!)
  }

  const poll = setInterval(() => {
    if (foreground && !live) void refresh(client, userId, ALL_TOPICS)
  }, FALLBACK_POLL_MS)

  // iOS stops a backgrounded app's connections anyway: close it cleanly, and reopen (and catch up) on return.
  const appState = AppState.addEventListener("change", (state) => {
    if (state === "active") {
      foreground = true
      if (retry) clearTimeout(retry)
      retry = null
      failures = 0
      void connect()
    } else if (state === "background") {
      foreground = false
      current?.abort()
    }
  })

  void connect()

  return () => {
    stopped = true
    current?.abort()
    if (retry) clearTimeout(retry)
    clearInterval(poll)
    appState.remove()
  }
}
