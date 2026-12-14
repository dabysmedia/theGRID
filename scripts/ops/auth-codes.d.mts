export function newEmailCode(): string
export function newClaimCode(): string
export function normalizeClaimCode(input: unknown): string
export function hashClaimCode(code: unknown): string
export function hashEmailCode(id: string, code: unknown): string
export function isWeakPin(pin: unknown): boolean
