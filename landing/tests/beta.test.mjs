import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { onRequest } from '../functions/api/beta.js';

const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const version = '2026-12-15-v1';
const email = 'waitlist+test@example.com';
const origin = 'https://thegridfit.com';

function fixture(t, { existing, preference = 'opt_in', failure, confirm, confirmFailure } = {}) {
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
    ...(confirm ? { BETA_CONFIRMATION: 'on' } : {}),
  };
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const path = new URL(url).pathname;
    if (path.endsWith('siteverify')) return Response.json({ success: true, hostname: 'thegridfit.com', action: 'beta' });
    calls.push({ path, method: opts.method, key: opts.headers.Authorization, body: opts.body && JSON.parse(opts.body) });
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
  return { calls, query, submit };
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

test('confirmation stays off unless BETA_CONFIRMATION=on', async t => {
  const { calls, query, submit } = fixture(t);
  assert.equal((await submit(version)).status, 200);
  assert.equal(sentTo(calls, email).length, 0);
  assert.equal(query('SELECT * FROM beta_receipts').length, 0);
});

for (const optedIn of [true, false]) test('confirmation is transactional and leaves consent alone (' + (optedIn ? 'checked' : 'unchecked') + ')', async t => {
  const updates = optedIn ? version : null;
  // Each run gets its own subtest so its fetch mock and database are its own.
  const run = async confirm => {
    let snapshot;
    await t.test(confirm ? 'on' : 'off', async st => {
      const f = fixture(st, { confirm });
      assert.equal((await f.submit(updates)).status, 200);
      snapshot = { calls: f.calls, query: sql => f.query(sql) };
      snapshot.consent = f.query('SELECT email, source, consent_version, consent_text, opted_in, sync_status, contact_id FROM beta_consent');
      snapshot.receipts = f.query('SELECT * FROM beta_receipts').length;
    });
    return snapshot;
  };
  const off = await run(false);
  const on = await run(true);
  const [receipt] = sentTo(on.calls, email);
  assert.equal(receipt.body.from, 'theGRID Beta <beta@thegridfit.com>');
  assert.equal(receipt.body.reply_to, 'support@thegridfit.com');
  assert.equal(receipt.body.subject, 'We got your theGRID beta request');
  assert.equal(receipt.key, 'Bearer support');
  assert.ok(receipt.body.text.includes('Request received.') && receipt.body.html.includes('cid:thegrid-received'));
  assert.ok(!/unsubscribe/i.test(receipt.body.html + receipt.body.text));
  assert.equal(receipt.body.topic_id, undefined);
  assert.deepEqual(receipt.body.attachments.map(a => a.content_id), ['thegrid-logo', 'thegrid-received']);
  // Same contact calls and identical consent rows as with confirmation off.
  const contactCalls = calls => calls.filter(c => c.path.startsWith('/contacts')).map(c => [c.method, c.path, c.key, c.body]);
  assert.deepEqual(contactCalls(on.calls), contactCalls(off.calls));
  assert.equal(on.consent.length, 1);
  assert.equal(on.consent[0].opted_in, Number(optedIn));
  assert.deepEqual(on.consent, off.consent);
  if (!optedIn) assert.equal(contactCalls(on.calls).length, 0);
  // The internal notice is the same message either way.
  // (Mask the request time: the two runs can straddle a second.)
  const notice = calls => JSON.stringify(sentTo(calls, 'support@thegridfit.com'))
    .replace(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/g, 'TIME').replace(/"Idempotency-Key":"\w+"/g, '');
  assert.equal(notice(on.calls), notice(off.calls));
  assert.equal(on.receipts, 1);
  assert.equal(off.receipts, 0);
});

test('one confirmation per request, even on resubmit', async t => {
  const { calls, submit } = fixture(t, { confirm: true });
  await submit(null);
  await submit(version, { email: email.toUpperCase() });
  await submit(version);
  assert.equal(sentTo(calls, email).length, 1);
});

test('failed confirmation does not fail the request and retries next time', async t => {
  const { calls, query, submit } = fixture(t, { confirm: true, confirmFailure: true });
  assert.equal((await submit(null)).status, 200);
  assert.equal(query('SELECT * FROM beta_receipts').length, 0);
  assert.equal((await submit(null)).status, 200);
  assert.equal(query('SELECT * FROM beta_receipts').length, 1);
  assert.equal(sentTo(calls, 'support@thegridfit.com').length, 1);
});

test('honeypot and failed Turnstile never send a confirmation', async t => {
  const { calls, submit } = fixture(t, { confirm: true });
  await submit(version, { website: 'spam' });
  await submit(version, { token: '' });
  assert.equal(calls.length, 0);
});
