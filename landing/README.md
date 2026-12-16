# thegridfit.com

The static site is in `site/`. Beta signup requires the Pages Function in `functions/api/beta.js`. Do not upload the repository root or use dashboard drag-and-drop; that omits Functions.

## Cloudflare Pages preview

From this directory deploy with `npx wrangler pages deploy site --project-name thegridfit --branch main`. The production project binds D1 `thegridfit-beta` as `SIGNUPS`. Apply `schema.sql` before first deployment. Configure `TURNSTILE_SECRET` and `RESEND_API_KEY` as encrypted Pages secrets only; the public site key belongs in the support page. Use a sending-only Resend key for the verified thegridfit.com domain. Production hostnames must be allowed by Turnstile and the Function.

The signup endpoint stores one row per email, with UTC time and the Resend acceptance ID. A null ID indicates a pending notification; resubmitting retries with the same idempotency key. Resend acceptance does not prove inbox delivery. Rate limiting allows five attempts per ten-minute window per hashed IP. Expired counters are purged on the next attempt.

Every verified request also gets a confirmation to the requester (`betaConfirmationEmail` in `lib/beta-email.js`), from theGRID <beta@thegridfit.com> with reply-to support@thegridfit.com, sent with the sending-only key. Two states, one Pages variable, default off: without `BETA_TESTFLIGHT_OPEN` it says "You’re in line" and that the invite link will come to that address, with no link; with `BETA_TESTFLIGHT_OPEN=on` (flip it once Apple approves Beta Review, no code change) the same confirmation carries the public TestFlight link (`testflightLink` in `functions/api/beta.js`) and the install steps: install TestFlight, open the link, create an account in the app. Each person gets at most one confirmation per state (`beta_confirmations`, keyed by email and kind), so someone already in line who submits again after the flip gets the link once. Turning the flag on does not email people already in line; that would be a separate, deliberate send. It never reads or changes Resend Contacts, topics or `beta_consent`, and has no unsubscribe link (transactional). A failed send doesn’t fail the signup; the next verified submission retries it. Existing requests are never backfilled. Apply `schema.sql` before deploying, since it adds `beta_confirmations`. `BETA_CONFIRMATION` is no longer read. Regenerate the module from the app checkout with `npm run emails:export-beta -- <theGRID-site>/landing/lib/beta-email.js`. The personal TestFlight invite (`kind: "invite"` without `public` in the app’s `src/lib/mail/transactional.tsx`) is a template only and is never sent automatically.

## Waitlist consent and email streams

Apply `npx wrangler d1 execute thegridfit-beta --remote --file schema.sql` from landing before deploying. This additive migration never subscribes legacy rows. Test with `node --test tests/beta.test.mjs` (Node 24).

Use a separate Resend key with contact administration access. Supply it only to the setup process as RESEND_CONTACTS_KEY and store it as a production Pages secret. Keep RESEND_API_KEY sending-only. Run `node scripts/waitlist.mjs audit` then `node scripts/waitlist.mjs setup`. Set the returned WAITLIST_SEGMENT_ID and WAITLIST_TOPIC_ID in production Pages before deploying. Setup uses global Contacts, Segments and Topics. It does not send a campaign.

- Each distinct email, disclosure version and checkbox choice is recorded once in beta_consent with the first UTC timestamp and canonical source. Change the HTML value, disclosure and server version together when the promise changes. An unchecked request is never permission to send updates. It does not change a prior subscription.
- Only checked submissions sync. Existing global or topic opt-outs are preserved. Resend can report the default opt-out just like an explicit unsubscribe, so existing opted-out contacts must change their own preferences. The ledger describes signup history. Current eligibility comes from Resend.
- Monitor `SELECT sync_status, count(*) FROM beta_consent GROUP BY sync_status` and requests with null resend_id. A new verified submission retries pending steps. Notification and contact sync run independently. Check Resend before retrying old notifications outside its idempotency window.
- Send beta and launch updates through Resend Broadcasts only. Always select both Waitlist and Beta + launch updates and include a visible unsubscribe link with href `{{{RESEND_UNSUBSCRIBE_URL}}}`. Never use a D1 export or the transactional send endpoint for campaigns. The support notification and account mail stay transactional.
- After deployment use a unique controlled address, check the box, submit through Turnstile, then run `node scripts/waitlist.mjs verify <test-email>`. Compare with a targeted D1 join on beta_requests.email = beta_consent.email and look up resend_id for delivery status.

## Release checklist

- Verify `support@thegridfit.com` receives messages and confirm the invitation workflow. Replace the email request flow if a public TestFlight URL is supplied.
- Get legal approval for both drafts. Confirm the operator, data processors, retention, consent, rights, age limits, effective dates, and actual release behavior. Remove draft notices and `noindex` only when approved. Check `https://thegridfit.com/privacy/` and `https://thegridfit.com/support/` without signing in before App Store submission.
- Replace the disabled App Store placeholder with the approved linked badge at launch.
- Current captures use the app’s seeded demo data, not FatSecret results. Before adding any FatSecret data, place the approved linked attribution badge directly below the results or nutrition panel on each relevant app screen, above bottom navigation. Keep it visible in captures and verify licensing and placement before release. Do not rely on a marketing footer credit.

## Refresh assets

The invitation lives at `/beta/`. Both landing links point there. The previous `/support/#beta` bookmark redirects to it, and support retains its own help content. New consent records use the canonical /beta/ source.

The 20-second silent video plays inline at normal speed. Capture the actual scroll container at each frame so the Reanimated bars, cards and charts follow the scroll position. Allow two animation frames after each position change. Hold on the opening grade, rings and meals, training, sleep, readiness and final tracker. Crossfade back to the grade over the final half-second. For blocked autoplay, export the same motion as an animated `scroll.webp` at 396 × 860, 20 fps, 20 seconds. It loads only on fallback playback.
The silent video plays inline at 1× up to 760px wide and 1.35× on wider screens. The mobile background mesh stays static while the preview is visible. If autoplay is denied, CSS scrolls `scroll.webp`, a 660 × 7025 composite of the same dashboard. When refreshing the recording, update this fallback and align its stops in `style.css` with the new sections.

The icon is a 192px resize of `public/icons/thegrid.png`. Record the React Native app in theGRID-mobile, not the Next.js dashboard. The current capture uses Expo’s browser renderer at 440 × 956 points (iPhone 17 Pro Max dimensions), not a physical iOS device.

Use an isolated demo database with “You (locked in)”, a 55-minute ARM-Aggedon workout and one 31-minute 5K. Check the calculated S grade, wait for data to settle, and exclude developer overlays and personal information. Save the opening frame at 3× as `grade.webp` for reduced motion and autoplay fallback. Scroll down the Hub through meals, training, steps, sleep, weight, readiness, cardio, water and fasting. Export a silent, looping H.264 MP4 at 660 × 1434, 60 fps with fast start as `dashboard.mp4`.
