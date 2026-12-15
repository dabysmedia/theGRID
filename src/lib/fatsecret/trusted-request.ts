import "server-only"

/**
 * Requests the server builds for itself (the agent API's food.search) and that
 * may ask FatSecret without a signed-in browser session: the agent call was
 * already authorized by its key or token. A WeakSet of request objects, so
 * nothing a client sends (a header, a query flag) can claim it.
 */
const trusted = new WeakSet<object>()

export function trustForFatSecret<T extends object>(req: T): T {
  trusted.add(req)
  return req
}

export function isTrustedForFatSecret(req: object): boolean {
  return trusted.has(req)
}
