import test from 'node:test';
import assert from 'node:assert/strict';
import { createCalendarHandler } from '../supabase/functions/google-calendar/handler.js';
import { googlePages, normalizeEvents, tokenCipher, hash } from '../supabase/functions/google-calendar/google.js';

const actor = 'a0000000-0000-4000-8000-000000000001';
const config = { appUrl: 'http://127.0.0.1:5173', supabaseUrl: 'https://example.supabase.co', clientId: 'test-client', clientSecret: 'test-secret', encryptionKey: btoa('x'.repeat(32)) };
function fixture(options = {}) {
  const calls = [];
  const admin = {
    auth: { getUser: async token => token === 'valid-user' ? { data: { user: { id: actor } } } : { error: {} } },
    rpc: async (name, params) => {
      assert.equal(name, 'google_calendar_admin'); calls.push(params);
      if (options.rpc) return options.rpc(params);
      return { data: params.p_action === 'get' ? null : params.p_action === 'verify_job' ? false : {} };
    },
  };
  const handler = createCalendarHandler(admin, config, options.fetcher || (async () => { throw new Error('Unexpected Google request'); }));
  const request = (action, body = {}, headers = {}) => handler(new Request('https://example.supabase.co/functions/v1/google-calendar', {
    method: 'POST', headers: { origin: config.appUrl, authorization: 'Bearer valid-user', 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ action, ...body }),
  }));
  return { request, calls };
}
test('requires valid user identity and rejects foreign origins and invalid scheduler credentials', async () => {
  const f = fixture();
  assert.equal((await f.request('status', {}, { authorization: '' })).status, 401);
  assert.equal((await f.request('status', {}, { origin: 'https://attacker.example' })).status, 403);
  assert.equal((await f.request('scheduled_sync', {}, { 'x-clearmind-calendar-job': 'wrong' })).status, 401);
  assert.equal((await f.request('status', {}, { authorization: 'Bearer service-looking-string' })).status, 401);
});
test('database role gate applies before OAuth and status', async () => {
  const f = fixture({ rpc: async () => ({ error: { message: 'forbidden' } }) });
  assert.equal((await f.request('authorize')).status, 403);
  assert.equal((await f.request('status')).status, 403);
});
test('status returns no refresh tokens, lease, or generation', async () => {
  const f = fixture({ rpc: async () => ({ data: { refresh_token: 'private', generation: 'private', lease: 'private', calendar_id: 'selected', last_synced_at: null } }) });
  const result = await (await f.request('status')).json();
  assert.equal(result.connected, true);
  assert.ok(!JSON.stringify(result).includes('private'));
  assert.equal(result.redirect_uri, `${config.appUrl}/google-calendar-callback.html`);
});
test('authorization stores only hashed state, uses PKCE, offline access and read-only scopes', async () => {
  const f = fixture(); const response = await f.request('authorize'); assert.equal(response.status, 200);
  const url = new URL((await response.json()).url);
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(url.searchParams.get('scope').split(' ').every(scope => scope.endsWith('.readonly')));
  const pending = f.calls.find(call => call.p_action === 'oauth_start');
  assert.equal(pending.p_data.state_hash, await hash(url.searchParams.get('state')));
  const cipher = await tokenCipher(config.encryptionKey);
  assert.equal(await hash(await cipher.open(pending.p_data.verifier)), url.searchParams.get('code_challenge'));
});
test('invalid or replayed OAuth state never reaches Google', async () => {
  const f = fixture({ rpc: async params => params.p_action === 'get' ? { data: null } : { error: { message: 'invalid_state' } } });
  const response = await f.request('exchange', { code: 'code', state: 'replayed' });
  assert.equal(response.status, 409); assert.equal((await response.json()).code, 'invalid_state');
});
test('tokens are encrypted, tamper detection works, and identical values use fresh IVs', async () => {
  const cipher = await tokenCipher(config.encryptionKey);
  const sealed = await cipher.seal('refresh-token');
  assert.equal(await cipher.open(sealed), 'refresh-token');
  assert.notEqual(sealed, await cipher.seal('refresh-token'));
  await assert.rejects(cipher.open(`${sealed.slice(0, -5)}aaaaa`));
});
test('full pagination, recurrence instances, all-day dates and no clinical fields', async () => {
  let pages = 0;
  const items = await googlePages('calendars/test/events', 'token', {}, async url => {
    pages++; if (pages === 1) return Response.json({ items: [{ id: 'instance-1', summary: 'Consulta', description: 'NEVER IMPORT', attendees: ['PRIVATE'], start: { dateTime: '2026-10-16T10:00:00-06:00' }, end: { dateTime: '2026-10-16T10:50:00-06:00' } }], nextPageToken: 'next' });
    assert.equal(url.searchParams.get('pageToken'), 'next');
    return Response.json({ items: [{ id: 'all-day', start: { date: '2026-10-16' }, end: { date: '2026-10-18' } }, { id: 'deleted', status: 'cancelled' }] });
  });
  const rows = normalizeEvents(items);
  assert.equal(pages, 2); assert.equal(rows.length, 2);
  assert.equal(rows[0].starts_at, '2026-10-16T16:00:00.000Z');
  assert.equal(rows[1].start_date, '2026-10-16'); assert.equal(rows[1].end_date, '2026-10-18');
  assert.ok(!JSON.stringify(rows).includes('PRIVATE')); assert.ok(!JSON.stringify(rows).includes('NEVER IMPORT'));
});
test('failed page does not commit a partial snapshot', async () => {
  const cipher = await tokenCipher(config.encryptionKey);
  const connection = { generation: 'gen', revision: 'rev', lease: 'lease', refresh_token: await cipher.seal('refresh'), calendar_id: 'calendar' };
  const f = fixture({ rpc: async params => ({ data: ['get', 'begin_sync'].includes(params.p_action) ? connection : {} }), fetcher: async url => {
    if (String(url).includes('/token')) return Response.json({ access_token: 'access' });
    if (url.searchParams.get('pageToken')) return Response.json({ error: 'unavailable' }, { status: 503 });
    return Response.json({ items: [], nextPageToken: 'next' });
  } });
  assert.equal((await f.request('sync')).status, 502);
  assert.equal(f.calls.some(call => call.p_action === 'snapshot'), false);
  assert.equal(f.calls.some(call => call.p_action === 'sync_failed'), true);
});
test('an empty calendar commits an empty snapshot so cancelled events disappear', async () => {
  const cipher = await tokenCipher(config.encryptionKey);
  const connection = { generation: 'gen', revision: 'rev', lease: 'lease', refresh_token: await cipher.seal('refresh'), calendar_id: 'calendar' };
  const f = fixture({ rpc: async params => ({ data: ['get', 'begin_sync'].includes(params.p_action) ? connection : params.p_action === 'snapshot' ? true : {} }), fetcher: async url => String(url).includes('/token') ? Response.json({ access_token: 'access' }) : Response.json({}) });
  assert.equal((await f.request('sync')).status, 200);
  assert.deepEqual(f.calls.find(call => call.p_action === 'snapshot').p_data.events, []);
});
test('revoked sync access records one guarded failure', async () => {
  const cipher = await tokenCipher(config.encryptionKey);
  const connection = { generation: 'gen', revision: 'rev', lease: 'lease', refresh_token: await cipher.seal('refresh'), calendar_id: 'calendar' };
  const f = fixture({ rpc: async params => ({ data: ['get', 'begin_sync'].includes(params.p_action) ? connection : {} }), fetcher: async () => Response.json({ error: 'invalid_grant' }, { status: 400 }) });
  assert.equal((await f.request('sync')).status, 502);
  const failures = f.calls.filter(call => call.p_action === 'sync_failed');
  assert.equal(failures.length, 1);
  assert.deepEqual(failures[0].p_data, { generation: 'gen', revision: 'rev', lease: 'lease', error: 'reconnect' });
});
test('local disconnection compares the observed generation and never revokes Google grants', async () => {
  const connection = { generation: 'gen', refresh_token: 'not-needed-for-local-disconnection' };
  const f = fixture({ rpc: async params => ({ data: params.p_action === 'get' ? connection : {} }) });
  assert.equal((await f.request('disconnect')).status, 200);
  assert.deepEqual(f.calls.find(call => call.p_action === 'disconnect').p_data, { generation: 'gen' });
  const disconnected = fixture();
  assert.equal((await disconnected.request('disconnect')).status, 200);
  assert.deepEqual(disconnected.calls.find(call => call.p_action === 'disconnect').p_data, { generation: null });
});
test('failed OAuth exchanges leave an existing connection enabled', async () => {
  const cipher = await tokenCipher(config.encryptionKey);
  const connection = { generation: 'healthy-generation', revision: 'healthy-revision', refresh_token: await cipher.seal('refresh') };
  for (const response of [
    () => Response.json({ error: 'invalid_grant' }, { status: 400 }),
    () => Response.json({ access_token: 'access' }),
    () => Response.json({ access_token: 'access', refresh_token: 'new-refresh', scope: '' }),
  ]) {
    const f = fixture({ rpc: async params => ({ data: params.p_action === 'get' ? connection : { verifier: await cipher.seal('verifier') } }), fetcher: async () => response() });
    assert.ok((await f.request('exchange', { code: 'expired-or-incomplete-code', state: 'pending' })).status >= 400);
    assert.equal(f.calls.some(call => call.p_action === 'sync_failed'), false);
    assert.equal(f.calls.some(call => call.p_action === 'oauth_finish'), false);
  }
});
test('revoked calendar-list access is guarded by connection generation and calendar revision', async () => {
  const cipher = await tokenCipher(config.encryptionKey);
  const connection = { generation: 'gen', revision: 'rev', refresh_token: await cipher.seal('refresh') };
  for (const action of ['calendars', 'select']) {
    const f = fixture({ rpc: async params => ({ data: params.p_action === 'get' ? connection : {} }), fetcher: async () => Response.json({ error: 'invalid_grant' }, { status: 400 }) });
    assert.equal((await f.request(action, { calendar_id: 'calendar' })).status, 502);
    const failures = f.calls.filter(call => call.p_action === 'sync_failed');
    assert.equal(failures.length, 1);
    assert.deepEqual(failures[0].p_data, { generation: 'gen', revision: 'rev', error: 'reconnect' });
  }
});
