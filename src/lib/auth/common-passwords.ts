/**
 * Passwords of 8+ characters that top every public breach list, plus a few this app invites.
 * Shorter ones are already refused by length. Compared case-insensitively, so "Password1"
 * counts as "password1". A short list on purpose: it blocks the guesses an attacker tries
 * first without turning sign-up into a guessing game.
 */
const COMMON = new Set(
  [
    "12345678", "123456789", "1234567890", "12345678910", "123123123", "11111111", "00000000",
    "88888888", "87654321", "11223344", "12341234", "123321123", "987654321", "147258369",
    "123qweasd", "1q2w3e4r", "1q2w3e4r5t", "1qaz2wsx", "1qazxsw2", "zaq12wsx", "qwertyuiop",
    "qwerty123", "qwerty12", "qwerty1234", "qwer1234", "asdfghjkl", "asdf1234", "zxcvbnm1",
    "password", "password1", "password12", "password123", "password!", "passw0rd", "p@ssw0rd",
    "p@ssword", "pa$$word", "letmein1", "letmein123", "welcome1", "welcome123", "iloveyou",
    "iloveyou1", "sunshine", "sunshine1", "princess", "princess1", "football", "football1",
    "baseball", "baseball1", "basketball", "superman", "batman123", "starwars", "trustno1",
    "whatever", "jennifer", "michelle", "charlie1", "computer", "internet", "corvette",
    "mercedes", "maverick", "liverpool", "chelsea1", "arsenal1", "jordan23", "michael1",
    "abcd1234", "abc12345", "abcdefgh", "aaaaaaaa", "changeme", "changeme1", "admin123",
    "administrator", "master123", "monkey123", "dragon123", "shadow123", "freedom1",
    "secret123", "default1", "access14", "hello123", "loveyou1", "fuckyou1", "q1w2e3r4",
    "q1w2e3r4t5", "1234qwer", "1234abcd", "test1234", "testtest", "guest123", "summer2024",
    "summer2025", "summer2026", "winter2025", "winter2026", "spring2026", "autumn2026",
    "december2026", "january2027", "fitness1", "fitness123", "workout1", "workout123",
    "gymrat123", "running1", "thegrid1", "thegrid123", "itslos123",
  ].map((p) => p.toLowerCase()),
)

export function isCommonPassword(password: string): boolean {
  return COMMON.has(password.normalize("NFKC").trim().toLowerCase())
}
