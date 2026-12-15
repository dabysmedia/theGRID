# thegridfit.com

Open `site/index.html` locally to review the standalone site. No build, API, app session, or environment variables are required. Only `landing/site` is public; never upload the repository root.

## Cloudflare Pages preview

Use a separate free Pages project. Direct Upload the contents of `landing/site` to a new project with no custom domain, or use Git integration with root `landing`, build command `exit 0`, and output folder `site`. Keep the Railway app and its configuration separate. Review all four pages on the generated `pages.dev` URL. This preview is publicly reachable unless access is restricted.

Do not attach a domain or change DNS until Carlos explicitly approves the preview. Confirm existing app and mail records before cutover.

## Release checklist

- Verify `support@thegridfit.com` receives messages and confirm the invitation workflow. Replace the email request flow if a public TestFlight URL is supplied.
- Get legal approval for both drafts. Confirm the operator, data processors, retention, consent, rights, age limits, effective dates, and actual release behavior. Remove draft notices and `noindex` only when approved. Check `https://thegridfit.com/privacy/` and `https://thegridfit.com/support/` without signing in before App Store submission.
- Replace the disabled App Store placeholder with the approved linked badge at launch.
- Current captures use the app’s seeded demo data, not FatSecret results. Before adding any FatSecret data, place the approved linked attribution badge directly below the results or nutrition panel on each relevant app screen, above bottom navigation. Keep it visible in captures and verify licensing and placement before release. Do not rely on a marketing footer credit.

## Refresh assets

The silent video plays inline at 1.35×. If autoplay is denied, CSS scrolls `scroll.webp`, a 660 × 7025 composite of the same dashboard. When refreshing the recording, update this fallback and align its stops in `style.css` with the new sections.

The icon is a 192px resize of `public/icons/thegrid.png`. Record the React Native app in theGRID-mobile, not the Next.js dashboard. The current capture uses Expo’s browser renderer at 440 × 956 points (iPhone 17 Pro Max dimensions), not a physical iOS device.

Use an isolated demo database with “You (locked in)”, a 55-minute ARM-Aggedon workout and one 31-minute 5K. Check the calculated S grade, wait for data to settle, and exclude developer overlays and personal information. Save the opening frame at 3× as `grade.webp` for reduced motion and autoplay fallback. Scroll down the Hub through meals, training, steps, sleep, recovery and hydration. Export a silent, looping H.264 MP4 at 660 × 1434, 30 fps with fast start as `dashboard.mp4`.
