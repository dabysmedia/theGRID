import "server-only"
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { link, readFile, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { resolveSqliteFilePath } from "@/lib/db-path"

export class GarminError extends Error {}

async function encryptionKey() {
  const file = path.join(path.dirname(resolveSqliteFilePath()), ".env.garmin-key")
  try {
    return await readFile(file)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err
  }
  const temp = file + "." + randomBytes(12).toString("hex")
  await writeFile(temp, randomBytes(32), { mode: 0o600, flag: "wx" })
  try {
    await link(temp, file)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err
  } finally {
    await unlink(temp)
  }
  return readFile(file)
}

export async function encryptKey(key: string, userId: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", await encryptionKey(), iv)
  cipher.setAAD(Buffer.from(userId))
  const bytes = Buffer.concat([cipher.update(key, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64")
}

export async function decryptKey(value: string, userId: string) {
  const bytes = Buffer.from(value, "base64")
  const cipher = createDecipheriv("aes-256-gcm", await encryptionKey(), bytes.subarray(0, 12))
  cipher.setAAD(Buffer.from(userId))
  cipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8")
}

async function request(path: string, authorization: string, method = "GET") {
  const res = await fetch("https://personal.connectapi.garmin.com" + path, {
    method,
    headers: { Authorization: authorization, Accept: "*/*" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  })
  if (res.status === 401 || res.status === 403)
    throw new GarminError("Garmin denied access. Check that your Personal API key is active.")
  if (res.status === 429)
    throw new GarminError("Garmin’s request limit was reached. Try syncing later.")
  if (!res.ok) throw new GarminError("Garmin is unavailable. Try again later.")
  return res
}

export async function accessToken(key: string) {
  const result = await request(
    "/personalapitoken-service/personal-api/personal-api-key/token",
    "ApiKey " + key,
    "POST",
  )
  const token = (await result.text()).trim()
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token))
    throw new GarminError("Garmin did not return an access token.")
  return token
}

export async function garminGet(path: string, token: string): Promise<unknown> {
  const res = await request(path, "Bearer " + token)
  return res.status === 204 ? [] : res.json()
}
