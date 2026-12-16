import { betaConfirmationEmail, betaRequestEmail } from '../../lib/beta-email.js';

const hosts = new Set(['thegridfit.com', 'www.thegridfit.com', 'thegridfit.pages.dev']);
const emailPattern = /^[a-z0-9_+%'-]+(?:\.[a-z0-9_+%'-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

const version = '2026-12-15-v1';
const disclosure = 'Beta + launch updates, no spam, unsubscribe anytime.';
// The public TestFlight link, sent once BETA_TESTFLIGHT_OPEN=on (after Apple approves Beta Review).
const testflightLink = 'https://testflight.apple.com/join/2vfDkRzm';

async function syncContact(env, email) {
  const segment = env.WAITLIST_SEGMENT_ID;
  const topic = env.WAITLIST_TOPIC_ID;
  if (!segment || !topic || !env.RESEND_CONTACTS_KEY) throw new Error('Missing contact configuration');
  async function api(path, method = 'GET', body) {
    const res = await fetch('https://api.resend.com/contacts' + path, {
      method,
      headers: { Authorization: 'Bearer ' + env.RESEND_CONTACTS_KEY, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 404 && method === 'GET' && path === lookup) return null;
    if (!res.ok) throw new Error('Contact sync HTTP ' + res.status);
    return res.json();
  }
  const lookup = '/' + encodeURIComponent(email);
  const contact = await api(lookup);
  if (!contact) {
    const created = await api('', 'POST', {
      email, segments: [{ id: segment }], topics: [{ id: topic, subscription: 'opt_in' }],
    });
    if (!created.id) throw new Error('Missing contact ID');
    return [created.id, 'synced'];
  }
  if (!contact.id) throw new Error('Missing contact ID');
  // Never PATCH subscription preferences from a public signup. Resend may
  // represent an explicit unsubscribe and the default opt-out identically.
  const path = '/' + contact.id;
  if (contact.unsubscribed !== false) return [contact.id, 'suppressed'];
  const topics = await api(path + '/topics?limit=100');
  const preference = topics.data.find(t => t.id === topic);
  if (!preference || preference.subscription !== 'opt_in') return [contact.id, 'suppressed'];
  const segments = await api(path + '/segments?limit=100');
  if (!segments.data.some(s => s.id === segment)) await api(path + '/segments/' + segment, 'POST');
  return [contact.id, 'synced'];
}

function reply(status, message) {
  return Response.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function permitted(db, ip, secret) {
  const now = Math.floor(Date.now() / 1000);
  const window = Math.floor(now / 600);
  const bucket = await digest([secret, window, ip].join(':'));
  const [, count] = await db.batch([
    db.prepare('DELETE FROM beta_limits WHERE expires <= ?').bind(now),
    db.prepare(`INSERT INTO beta_limits VALUES (?, ?, 1)
      ON CONFLICT(bucket) DO UPDATE SET attempts = attempts + 1 WHERE attempts < 5
      RETURNING attempts`).bind(bucket, (window + 1) * 600),
  ]);
  return count.results.length > 0;
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const db = env.SIGNUPS;
  const success = () => reply(200, 'Request received. Look for a TestFlight invitation if a spot opens up.');
  const unavailable = () => reply(503, 'We couldn’t finish your request. Please try again shortly.');
  if (request.method !== 'POST') return reply(405, 'Use the signup form.');
  if (!hosts.has(url.hostname) || request.headers.get('Origin') !== url.origin) return reply(403, 'Use the signup form on thegridfit.com.');
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json' ||
      Number(request.headers.get('Content-Length')) > 4096) return reply(400, 'Invalid request.');
  const data = await request.json().catch(() => null);
  if (data?.website) return success();
  const email = typeof data?.email === 'string' ? data.email.trim() : '';
  if (email.length > 254 || email.indexOf('@') > 64 || !emailPattern.test(email)) {
    return reply(400, 'Enter a valid email address.');
  }
  if (!Object.hasOwn(data, 'updates') || (data.updates != null && data.updates !== version)) return reply(400, 'Refresh the signup page and try again.');
  const optedIn = data.updates === version;
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip || !db || !env.TURNSTILE_SECRET || !env.RESEND_API_KEY) return unavailable();
  try {
    if (!await permitted(db, ip, env.TURNSTILE_SECRET)) return reply(429, 'Too many attempts. Try again in 10 minutes.');
    const denied = () => reply(403, 'Security check failed. Please try again.');
    if (typeof data.token !== 'string' || !data.token || data.token.length > 2048) return denied();
    const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: data.token, remoteip: ip }),
      signal: AbortSignal.timeout(8000),
    });
    if (!check.ok) return unavailable();
    const result = await check.json();
    if (!result.success || result.hostname !== url.hostname || result.action !== 'beta') return denied();

    const now = new Date().toISOString();
    const [, stored, , consent] = await db.batch([
      db.prepare('INSERT OR IGNORE INTO beta_requests (email, requested_at) VALUES (?, ?)')
        .bind(email, now),
      db.prepare('SELECT * FROM beta_requests WHERE email = ?').bind(email),
      db.prepare(`INSERT INTO beta_consent
        (email, submitted_at, source, consent_version, consent_text, opted_in, sync_status)
        VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(email, consent_version, opted_in) DO NOTHING`)
        .bind(email, now, url.origin + '/support/#beta', version, disclosure, Number(optedIn), optedIn ? 'pending' : 'not_requested'),
      db.prepare('SELECT sync_status FROM beta_consent WHERE email = ? AND consent_version = ? AND opted_in = ?')
        .bind(email, version, Number(optedIn)),
    ]);
    const entry = stored.results[0];
    const jobs = [];
    if (!entry.resend_id) jobs.push(notifySupport(env, entry));
    if (optedIn && consent.results[0].sync_status === 'pending') {
      jobs.push(syncContact(env, entry.email).then(([id, status]) =>
        db.prepare(`UPDATE beta_consent SET contact_id = ?, sync_status = ?
          WHERE email = ? AND consent_version = ? AND opted_in = 1 AND sync_status = 'pending'`)
          .bind(id, status, entry.email, version).run()));
    }
    // Confirmation to the requester, always. BETA_TESTFLIGHT_OPEN=on adds the TestFlight link and
    // install steps. Best effort, so a failed confirmation never makes the person resubmit; the
    // next verified submission retries it.
    const confirm = confirmRequest(env, entry, env.BETA_TESTFLIGHT_OPEN === 'on');
    const results = await Promise.allSettled([...jobs, confirm]);
    if (results.slice(0, jobs.length).some(r => r.status === 'rejected')) return unavailable();
    return success();
  } catch {
    return unavailable();
  }
}

async function notifySupport(env, entry) {
  const mail = betaRequestEmail(entry.email, entry.requested_at);
  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': await digest('beta:' + entry.email + ':' + entry.requested_at),
    },
    body: JSON.stringify({
      from: 'theGRID Beta <beta@thegridfit.com>',
      to: ['support@thegridfit.com'],
      reply_to: entry.email,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      attachments: mail.attachments,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!sent.ok) throw new Error('Support notification failed');
  const { id } = await sent.json();
  if (!id) throw new Error('Support notification failed');
  await env.SIGNUPS.prepare('UPDATE beta_requests SET resend_id = ? WHERE email = ?').bind(id, entry.email).run();
}

// Transactional receipt of the person's own request. Sending key only: it never reads or
// changes Resend Contacts, topics or the beta_consent ledger, and carries no unsubscribe link.
// At most one per person per state: "waiting" (you're in line) and "open" (with the link). Someone
// who got "waiting" and submits again after the beta opens gets the link once.
async function confirmRequest(env, entry, isOpen) {
  const db = env.SIGNUPS;
  const kind = isOpen ? 'open' : 'waiting';
  const done = await db.prepare('SELECT kind FROM beta_confirmations WHERE email = ? AND kind IN (?, ?)')
    .bind(entry.email, kind, 'open').run();
  if (done.results.length) return;
  const mail = betaConfirmationEmail(isOpen ? testflightLink : undefined);
  const sent = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json',
      'Idempotency-Key': await digest('confirm:' + kind + ':' + entry.email + ':' + entry.requested_at),
    },
    body: JSON.stringify({
      from: 'theGRID <beta@thegridfit.com>',
      to: [entry.email],
      reply_to: 'support@thegridfit.com',
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      attachments: mail.attachments,
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!sent.ok) throw new Error('Confirmation failed');
  const { id } = await sent.json();
  if (!id) throw new Error('Confirmation failed');
  await db.prepare('INSERT OR IGNORE INTO beta_confirmations (email, kind, sent_at, resend_id) VALUES (?, ?, ?, ?)')
    .bind(entry.email, kind, new Date().toISOString(), id).run();
}
