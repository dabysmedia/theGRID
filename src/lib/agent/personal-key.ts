import "server-only"

import { createHash, randomBytes } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { AgentAccessError } from "@/lib/agent/access"

const KEY_PREFIX = "grid_"
const publicFields = { prefix: true, createdAt: true } as const

function hash(key: string) {
  return createHash("sha256").update(key).digest("hex")
}

export function personalKeyFromRequest(req: Request): string | null {
  const value = req.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1]
  return value?.startsWith(KEY_PREFIX) ? value : null
}

export async function authenticatePersonalKey(key: string) {
  const entry = /^grid_[\w-]{43}$/.test(key) && await prisma.agentApiKey.findUnique({
    where: { keyHash: hash(key) },
    select: { user: { select: { id: true, name: true, timeZone: true } } },
  })
  if (!entry) throw new AgentAccessError("Invalid or revoked agent key.", 401)
  return entry.user
}

export function getPersonalKeyStatus(userId: string) {
  return prisma.agentApiKey.findUnique({ where: { userId }, select: publicFields })
}

export async function issuePersonalKey(userId: string) {
  const key = KEY_PREFIX + randomBytes(32).toString("base64url")
  const data = { keyHash: hash(key), prefix: key.slice(0, 13), createdAt: new Date() }
  const status = await prisma.agentApiKey.upsert({
    where: { userId },
    create: { userId, ...data },
    update: data,
    select: publicFields,
  })
  return { key, status }
}

export async function revokePersonalKey(userId: string) {
  await prisma.agentApiKey.deleteMany({ where: { userId } })
}
