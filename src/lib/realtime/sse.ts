/**
 * The server-sent events wire format: writing it (the server's `/api/events`) and reading it (the
 * app, which has no EventSource). Pure, so it is shared and tested in plain Node.
 */

export type SseMessage = { event: string; data: string }

/**
 * One message. Everything past ASCII is escaped (`\uXXXX`, which JSON.parse reads back), so a
 * reader can turn the bytes into text one by one, with or without a TextDecoder, at any chunk edge.
 */
export function sseMessage(event: string, data: unknown): string {
  const json = JSON.stringify(data).replace(
    /[\u007f-￿]/g,
    (char) => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"),
  )
  return `event: ${event}\ndata: ${json}\n\n`
}

/** A comment line: ignored by readers, it only keeps the connection busy. */
export function sseComment(text: string): string {
  return `: ${text}\n\n`
}

/**
 * Reads a stream of text in whatever pieces it arrives, and calls `onMessage` for each complete
 * message. Comments, `id:` and `retry:` lines are skipped.
 */
export function createSseParser(onMessage: (message: SseMessage) => void) {
  let buffer = ""
  let event = ""
  let data: string[] = []

  const line = (raw: string) => {
    const text = raw.endsWith("\r") ? raw.slice(0, -1) : raw
    if (text === "") {
      if (data.length > 0) onMessage({ event: event || "message", data: data.join("\n") })
      event = ""
      data = []
      return
    }
    if (text.startsWith(":")) return
    const colon = text.indexOf(":")
    const field = colon < 0 ? text : text.slice(0, colon)
    let value = colon < 0 ? "" : text.slice(colon + 1)
    if (value.startsWith(" ")) value = value.slice(1)
    if (field === "event") event = value
    else if (field === "data") data.push(value)
  }

  return {
    push(text: string) {
      buffer += text
      let end = buffer.indexOf("\n")
      while (end >= 0) {
        line(buffer.slice(0, end))
        buffer = buffer.slice(end + 1)
        end = buffer.indexOf("\n")
      }
    },
  }
}
