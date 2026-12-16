// Operator utility. Supply RESEND_CONTACTS_KEY to this process only.
// No email or broadcast is sent by this script.
const key = process.env.RESEND_CONTACTS_KEY;
if (!key) throw Error('Missing RESEND_CONTACTS_KEY');
async function api(path, body) {
  const res = await fetch('https://api.resend.com/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw Error('Resend HTTP ' + res.status + ' for ' + path.split('/')[0]);
  return res.json();
}

async function list(path) {
  const all = [];
  let page;
  do {
    page = await api(path + '?limit=100' + (all.length ? '&after=' + all.at(-1).id : ''));
    all.push(...page.data);
  } while (page.has_more);
  return all;
}

const [command, email] = process.argv.slice(2);
if (command === 'verify' && email) {
  const contact = await api('contacts/' + encodeURIComponent(email));
  const segments = await list('contacts/' + contact.id + '/segments');
  const topics = await list('contacts/' + contact.id + '/topics');
  const segment = segments.find(s => s.name === 'Waitlist');
  const topic = topics.find(t => t.name === 'Beta + launch updates');
  console.log(JSON.stringify({ id: contact.id, email: contact.email, unsubscribed: contact.unsubscribed,
    segment: segment?.name, topic: topic?.name, subscription: topic?.subscription }, null, 2));
  if (!segment || topic?.subscription !== 'opt_in' || contact.unsubscribed !== false) process.exitCode = 1;
} else if (command === 'setup' || command === 'audit') {
  const segments = await list('segments');
  const topics = await list('topics');
  async function findOrCreate(path, items, payload) {
    const matches = items.filter(item => item.name.toLowerCase() === payload.name.toLowerCase());
    if (matches.length > 1) throw Error('Ambiguous ' + path);
    if (matches.length || command === 'audit') return matches[0];
    const result = await api(path, payload);
    if (!result.id) throw Error('Missing resource ID');
    return { ...payload, id: result.id };
  }
  const topic = await findOrCreate('topics', topics, {
    name: 'Beta + launch updates', default_subscription: 'opt_out', visibility: 'public',
    description: 'theGRID beta availability and launch announcements.',
  });
  if (topic && topic.default_subscription !== 'opt_out') throw Error('Unsafe default subscription');
  const segment = await findOrCreate('segments', segments, { name: 'Waitlist' });
  console.log(JSON.stringify({ WAITLIST_SEGMENT_ID: segment?.id ?? null, WAITLIST_TOPIC_ID: topic?.id ?? null }, null, 2));
} else throw Error('Expected audit, setup or verify <test email>');
