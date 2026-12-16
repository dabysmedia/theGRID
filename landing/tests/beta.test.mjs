import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { onRequest } from '../functions/api/beta.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const version = '2026-12-15-v1';
const email = 'waitlist+test@example.com';
const origin = 'https://thegridfit.com';

function fixture(t, { existing, preference = 'opt_in', failure, open, confirmFailure } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(read('schema.sql'));
  db.exec(read('schema.sql'));
  t.after(() => db.close());
  const query = sql => db.prepare(sql).all();
  const env = {
    SIGNUPS: {
      prepare: sql => ({ bind: (...args) => ({ run: () => ({ results: db.prepare(sql).all(...args) }) }) }),
      batch: stmts => stmts.map(s => s.run()),
    },
    TURNSTILE_SECRET: 'test', RESEND_API_KEY: 'support', RESEND_CONTACTS_KEY: 'contacts',
    WAITLIST_SEGMENT_ID: 'segment', WAITLIST_TOPIC_ID: 'topic',
    ...(open ? { BETA_TESTFLIGHT_OPEN: 'on' } : {}),
  };
  // `all` is every outbound call; `calls` leaves out the requester's own confirmation, so the
  // support, contact and consent tests read exactly as before the confirmation existed.
  const all = [];
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const path = new URL(url).pathname;
    if (path.endsWith('siteverify')) return Response.json({ success: true, hostname: 'thegridfit.com', action: 'beta' });
    const call = { path, method: opts.method, key: opts.headers.Authorization, body: opts.body && JSON.parse(opts.body) };
    all.push(call);
    if (!(path === '/emails' && call.body.to[0] !== 'support@thegridfit.com')) calls.push(call);
    if (path === '/emails' && confirmFailure && !opts.body.includes('support@thegridfit.com"]')) {
      confirmFailure = false;
      return new Response(null, { status: 500 });
    }
    if (path === '/emails') return Response.json({ id: 'sent' });
    if (path.endsWith('/topics')) return Response.json({ data: [{ id: 'topic', subscription: preference }] });
    if (path.endsWith('/segments')) return Response.json({ data: [] });
    if (opts.method === 'GET') return Response.json(existing || {}, { status: existing ? 200 : 404 });
    if (failure) { failure = false; return new Response(null, { status: 429 }); }
    return Response.json({ id: 'contact' });
  });
  const submit = (updates, extra = {}) => onRequest({ env, request: new Request(origin + '/api/beta', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.1' },
    body: JSON.stringify({ email, updates, token: 'test', ...extra }),
  }) });
  return { calls, all, env, query, submit };
}

test('opt-in, case-insensitive retry, exact disclosure and isolated keys', async t => {
  const { calls, query, submit } = fixture(t);
  assert.equal((await submit(version)).status, 200);
  assert.equal((await submit(version, { email: email.toUpperCase() })).status, 200);
  const [record] = query('SELECT * FROM beta_consent');
  assert.ok(read('site/support/index.html').includes('value="' + record.consent_version + '"> ' + record.consent_text));
  assert.equal(record.source, origin + '/support/#beta');
  assert.equal(record.sync_status, 'synced');
  assert.equal(record.contact_id, 'contact');
  assert.equal(query('SELECT * FROM beta_consent').length, 1);
  assert.equal(calls.length, 3);
  const notice = calls.find(c => c.path === '/emails');
  assert.deepEqual(notice.body.to, ['support@thegridfit.com']);
  assert.equal(notice.body.reply_to, email);
  assert.ok(notice.body.text.includes('Requested (UTC): ' + record.submitted_at.replace('T', ' ').slice(0, 19)));
  assert.equal(notice.body.from, 'theGRID Beta <beta@thegridfit.com>');
  assert.equal(notice.body.subject, 'New theGRID TestFlight request');
  assert.ok(notice.body.html.includes(email) && notice.body.html.includes('cid:thegrid-waitlist'));
  assert.deepEqual(notice.body.attachments.map(a => a.content_id), ['thegrid-logo', 'thegrid-waitlist']);
  assert.equal(notice.key, 'Bearer support');
  const create = calls.find(c => c.path === '/contacts');
  assert.equal(create.key, 'Bearer contacts');
  assert.deepEqual(create.body, { email, segments: [{ id: 'segment' }], topics: [{ id: 'topic', subscription: 'opt_in' }] });
});

test('unchecked beta request stays out of marketing, later explicit opt-in works', async t => {
  const { calls, query, submit } = fixture(t);
  assert.equal((await submit(null)).status, 200);
  assert.deepEqual(calls.map(c => c.path), ['/emails']);
  assert.equal(query('SELECT * FROM beta_consent')[0].opted_in, 0);
  assert.equal((await submit(version)).status, 200);
  assert.equal(calls.filter(c => c.path === '/emails').length, 1);
  assert.equal(query('SELECT * FROM beta_consent').length, 2);
});

for (const global of [true, false]) test('preserves ' + (global ? 'global' : 'topic') + ' unsubscribe', async t => {
  const { calls, query, submit } = fixture(t, { existing: { id: 'old', unsubscribed: global }, preference: 'opt_out' });
  assert.equal((await submit(version)).status, 200);
  assert.equal(query('SELECT sync_status FROM beta_consent')[0].sync_status, 'suppressed');
  assert.deepEqual(calls.filter(c => c.method !== 'GET').map(c => c.path), ['/emails']);
});

test('existing opted-in contact only joins segment', async t => {
  const { calls, submit } = fixture(t, { existing: { id: 'old', unsubscribed: false } });
  assert.equal((await submit(version)).status, 200);
  assert.deepEqual(calls.filter(c => c.method !== 'GET').map(c => c.path).sort(), ['/contacts/old/segments/segment', '/emails']);
});

test('contact failure leaves retryable ledger and does not resend support mail', async t => {
  const { calls, query, submit } = fixture(t, { failure: true });
  assert.equal((await submit(version)).status, 503);
  assert.equal(query('SELECT sync_status FROM beta_consent')[0].sync_status, 'pending');
  assert.equal((await submit(version)).status, 200);
  assert.equal(calls.filter(c => c.path === '/emails').length, 1);
});

test('stale disclosure, missing Turnstile and honeypot cannot add contacts', async t => {
  const { calls, submit, query } = fixture(t);
  assert.equal((await submit('old')).status, 400);
  assert.equal((await submit(version, { token: '' })).status, 403);
  await submit(version, { website: 'spam' });
  assert.equal(calls.length, 0);
  assert.equal(query('SELECT * FROM beta_consent').length, 0);
});

const sentTo = (calls, to) => calls.filter(c => c.path === '/emails' && c.body.to[0] === to);

const link = 'https://testflight.apple.com/join/2vfDkRzm';

for (const open of [false, true]) test('confirmation goes to the requester (' + (open ? 'beta open: with the TestFlight link' : 'default: in line, no link') + ')', async t => {
  const { all, submit } = fixture(t, { open });
  assert.equal((await submit(version)).status, 200);
  const sent = sentTo(all, email);
  assert.equal(sent.length, 1);
  const [mail] = sent;
  assert.equal(mail.body.from, 'theGRID <beta@thegridfit.com>');
  assert.equal(mail.body.reply_to, 'support@thegridfit.com');
  assert.equal(mail.key, 'Bearer support');
  assert.ok(!/unsubscribe/i.test(mail.body.html + mail.body.text));
  assert.equal(mail.body.topic_id, undefined);
  assert.ok(mail.body.html.includes('name="color-scheme" content="dark"'));
  assert.ok(mail.body.html.includes('bgcolor="#0b0e10"'));
  const both = mail.body.html + mail.body.text;
  if (open) {
    assert.equal(mail.body.subject, 'theGRID is ready to install');
    assert.ok(mail.body.html.includes('href="' + link + '"') && mail.body.text.includes(link));
    assert.ok(both.includes('Download TestFlight') && both.includes('https://apps.apple.com/app/testflight/id899247664'));
    assert.ok(both.includes('Join the theGRID beta') && both.includes('return to this email') && both.includes('Tap Accept, then Install.'));
    assert.deepEqual(mail.body.attachments.map(a => a.content_id), ['thegrid-logo', 'thegrid-invite']);
  } else {
    assert.equal(mail.body.subject, 'You’re on theGRID’s beta waitlist');
    assert.ok(mail.body.text.includes('You’re in line.') && mail.body.text.includes('We’ll email your TestFlight invite'));
    assert.ok(!/testflight\.apple\.com/.test(both));
    assert.deepEqual(mail.body.attachments.map(a => a.content_id), ['thegrid-logo', 'thegrid-received']);
  }
  // The support notice still goes out, and says the requester was confirmed.
  const [notice] = sentTo(all, 'support@thegridfit.com');
  assert.ok(notice.body.text.includes(email) && notice.body.text.includes('automatic confirmation'));
});

for (const optedIn of [true, false]) test('confirmation is transactional and leaves consent alone (' + (optedIn ? 'checked' : 'unchecked') + ')', async t => {
  const updates = optedIn ? version : null;
  // Each run gets its own subtest so its fetch mock and database are its own.
  const run = async open => {
    let snapshot;
    await t.test(open ? 'open' : 'waiting', async st => {
      const f = fixture(st, { open });
      assert.equal((await f.submit(updates)).status, 200);
      snapshot = { all: f.all };
      snapshot.consent = f.query('SELECT email, source, consent_version, consent_text, opted_in, sync_status, contact_id FROM beta_consent');
      snapshot.confirmations = f.query('SELECT kind FROM beta_confirmations').map(r => r.kind);
    });
    return snapshot;
  };
  const waiting = await run(false);
  const open = await run(true);
  const contactCalls = calls => calls.filter(c => c.path.startsWith('/contacts')).map(c => [c.method, c.path, c.key, c.body]);
  assert.deepEqual(contactCalls(open.all), contactCalls(waiting.all));
  assert.equal(open.consent.length, 1);
  assert.equal(open.consent[0].opted_in, Number(optedIn));
  assert.deepEqual(open.consent, waiting.consent);
  if (!optedIn) assert.equal(contactCalls(open.all).length, 0);
  // The internal notice is the same message either way.
  // (Mask the request time: the two runs can straddle a second.)
  const notice = calls => JSON.stringify(sentTo(calls, 'support@thegridfit.com'))
    .replace(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/g, 'TIME').replace(/"Idempotency-Key":"\w+"/g, '');
  assert.equal(notice(open.all), notice(waiting.all));
  assert.deepEqual(waiting.confirmations, ['waiting']);
  assert.deepEqual(open.confirmations, ['open']);
});

test('one confirmation per state, even on resubmit; the link follows once the beta opens', async t => {
  const { all, env, query, submit } = fixture(t);
  await submit(null);
  await submit(version, { email: email.toUpperCase() });
  await submit(version);
  assert.equal(sentTo(all, email).length, 1);
  env.BETA_TESTFLIGHT_OPEN = 'on';
  await submit(version);
  await submit(null);
  const sent = sentTo(all, email);
  assert.equal(sent.length, 2);
  assert.ok(sent[1].body.text.includes(link));
  assert.deepEqual(query('SELECT kind FROM beta_confirmations ORDER BY kind').map(r => r.kind), ['open', 'waiting']);
  assert.equal(sentTo(all, 'support@thegridfit.com').length, 1);
});

test('after the link went out, closing the flag again sends nothing more', async t => {
  const { all, env, submit } = fixture(t, { open: true });
  await submit(version);
  env.BETA_TESTFLIGHT_OPEN = 'off';
  await submit(version);
  assert.equal(sentTo(all, email).length, 1);
});

test('failed confirmation does not fail the request and retries next time', async t => {
  const { all, query, submit } = fixture(t, { confirmFailure: true });
  assert.equal((await submit(null)).status, 200);
  assert.equal(query('SELECT * FROM beta_confirmations').length, 0);
  assert.equal((await submit(null)).status, 200);
  assert.equal(query('SELECT * FROM beta_confirmations').length, 1);
  assert.equal(sentTo(all, 'support@thegridfit.com').length, 1);
});

test('honeypot and failed Turnstile never send a confirmation', async t => {
  const { all, submit } = fixture(t, { open: true });
  await submit(version, { website: 'spam' });
  await submit(version, { token: '' });
  assert.equal(all.length, 0);
});
