// Creates and removes one explicitly marked fictional professional. Never touches Google events.
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
const ref = process.env.CLEARMIND_LIVE_PROJECT_REF;
if (!ref || !/^[a-z]{20}$/.test(ref)) throw new Error('Set CLEARMIND_LIVE_PROJECT_REF explicitly.');
const marker = crypto.randomUUID();
const options = { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Origin: 'http://127.0.0.1:5173' } } };
let admin, id, client;
function checked(result) { if (result.error) throw new Error(`Service check failed: ${result.error.code || result.error.status || 'request'}`); return result.data; }
try {
  const raw = execFileSync('cmd.exe', ['/d', '/c', 'npx', '--yes', 'supabase', 'projects', 'api-keys', '--project-ref', ref, '--output', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const keys = JSON.parse(raw.slice(raw.indexOf('[')));
  admin = createClient(`https://${ref}.supabase.co`, keys.find(row => row.name === 'service_role').api_key, options);
  client = createClient(`https://${ref}.supabase.co`, keys.find(row => row.name === 'anon').api_key, options);
  const password = `T1!${crypto.randomUUID()}`, email = `calendar.${marker}@example.invalid`;
  id = checked(await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { clearmind_calendar_check: marker } })).user.id;
  checked(await admin.from('profiles').update({ role: 'psychologist', full_name: 'Prueba ficticia Google Calendar' }).eq('id', id));
  checked(await client.auth.signInWithPassword({ email, password }));
  const status = checked(await client.functions.invoke('google-calendar', { body: { action: 'status' } }));
  assert.equal(status.configured, true); assert.equal(status.connected, false);
  assert.equal(status.redirect_uri, 'http://127.0.0.1:5173/google-calendar-callback.html');
  const authorization = checked(await client.functions.invoke('google-calendar', { body: { action: 'authorize' } }));
  const url = new URL(authorization.url);
  assert.equal(url.origin, 'https://accounts.google.com'); assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('redirect_uri'), status.redirect_uri);
  assert.ok((await client.rpc('google_calendar_admin', { p_action: 'get', p_actor: id, p_data: {} })).error);
  assert.deepEqual(checked(await client.rpc('list_google_appointments')), []);
  checked(await client.functions.invoke('google-calendar', { body: { action: 'disconnect' } }));
  const unauthorized = await fetch(`https://${ref}.supabase.co/functions/v1/google-calendar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"status"}' });
  assert.equal(unauthorized.status, 401);
  console.log('PASS deployed function: authenticated role, configured secrets, PKCE URL, private credential denial, patient projection and unauthorized rejection');
} finally {
  if (client) await client.auth.signOut().catch(() => {});
  if (admin && id) {
    const found = checked(await admin.auth.admin.getUserById(id));
    if (found.user?.app_metadata?.clearmind_calendar_check !== marker) throw new Error('Cleanup marker mismatch');
    checked(await admin.rpc('google_calendar_admin', { p_action: 'disconnect', p_actor: id, p_data: {} }));
    checked(await admin.from('profiles').delete().eq('id', id));
    checked(await admin.auth.admin.deleteUser(id));
    console.log('PASS fictional check account removed');
  }
}
