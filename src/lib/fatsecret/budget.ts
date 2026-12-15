/**
 * FatSecret's standard plan allows 5,000 calls a day per application. The
 * server counts its own calls per UTC day and holds back lower-priority work
 * so a busy day never takes search itself down:
 *   - search, barcode and logging may use the whole budget;
 *   - restaurant browsing (the directory and menus) stops at 90%;
 *   - autocomplete stops at 85%;
 *   - the background refresh stops at 70%.
 * After FatSecret itself says the limit is reached (error 11), nothing is sent
 * until the next UTC day. Counts are per process (one Railway container).
 */
export type FatSecretPurpose = "search" | "barcode" | "food" | "restaurants" | "autocomplete" | "refresh"

const SHARE: Record<FatSecretPurpose, number> = {
  search: 1,
  barcode: 1,
  food: 1,
  restaurants: 0.9,
  autocomplete: 0.85,
  refresh: 0.7,
}

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10)
}

export class CallBudget {
  private day = ""
  private used = 0
  private exhaustedDay: string | null = null

  constructor(
    private readonly dailyLimit: number,
    private readonly now: () => number = Date.now,
  ) {}

  private roll() {
    const today = utcDay(this.now())
    if (today !== this.day) {
      this.day = today
      this.used = 0
    }
    return today
  }

  /** Reserves one call; false when this purpose has used its share today. */
  take(purpose: FatSecretPurpose): boolean {
    const today = this.roll()
    if (this.exhaustedDay === today) return false
    if (this.used + 1 > Math.floor(this.dailyLimit * SHARE[purpose])) return false
    this.used += 1
    return true
  }

  /** FatSecret answered "request limit reached": stop until tomorrow (UTC). */
  markExhausted(): void {
    this.exhaustedDay = this.roll()
  }

  status() {
    const today = this.roll()
    return { day: today, used: this.used, limit: this.dailyLimit, exhausted: this.exhaustedDay === today }
  }
}
