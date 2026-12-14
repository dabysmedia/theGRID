/**
 * Code formats and the weak-PIN rule. The implementation lives in scripts/ops/auth-codes.mjs so
 * the admin script (bare `node` in the Railway shell) shares it byte for byte with the server.
 */
export {
  hashClaimCode,
  hashEmailCode,
  isWeakPin,
  newClaimCode,
  newEmailCode,
  normalizeClaimCode,
} from "../../../scripts/ops/auth-codes.mjs"
