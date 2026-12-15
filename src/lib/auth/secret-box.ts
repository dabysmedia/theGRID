import "server-only"

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"
import { link, readFile, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
import { resolveSqliteFilePath } from "@/lib/db-path"

/**
 * Encrypts small secrets at rest (Apple refresh tokens), bound to one profile id. The key is a
 * random file next to the database on the volume (`.env.auth-key`), made on first use, like
 * Garmin's: a copy of the database alone can't read the secrets. Back the file up with the DB.
 */

async function boxKey(): Promise<Buffer> {
  const file = path.join(path.dirname(resolveSqliteFilePath()), ".env.auth-key")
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

export async function sealSecret(value: string, userId: string): Promise<string> {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", await boxKey(), iv)
  cipher.setAAD(Buffer.from(userId))
  const bytes = Buffer.concat([cipher.update(value, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64")
}

export async function openSecret(sealed: string, userId: string): Promise<string> {
  const bytes = Buffer.from(sealed, "base64")
  const decipher = createDecipheriv("aes-256-gcm", await boxKey(), bytes.subarray(0, 12))
  decipher.setAAD(Buffer.from(userId))
  decipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8")
}
