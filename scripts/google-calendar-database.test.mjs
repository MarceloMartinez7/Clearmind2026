import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.env.CLEARMIND_PGLITE_PATH || new URL('../tmp/account-check/package.json', import.meta.url));
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite();
const therapist = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const patient = '33333333-3333-4333-8333-333333333333';
const unrelated = '44444444-4444-4444-8444-444444444444';
async function as(role, uid, task) {
  await db.exec(`SET ROLE ${role}`);
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [uid || '']);
  try { return await task(); }
  finally { await db.exec('RESET ROLE'); await db.query("SELECT set_config('request.jwt.claim.sub','',false)"); }
}
const rpc = (action, data = {}, actor = therapist) => as('service_role', null, async () => (await db.query('SELECT public.google_calendar_admin($1,$2,$3) AS value', [action, actor, data])).rows[0].value);
const queryAs = (uid, sql) => as('authenticated', uid, async () => (await db.query(sql)).rows);
async function begin() { await db.query('UPDATE private.google_calendar_connections SET last_synced_at=NULL WHERE psychologist_id=$1', [therapist]); return rpc('begin_sync'); }
const event = { event_id: 'instance-1', title: 'PRIVATE GOOGLE TITLE', starts_at: '2026-10-17T16:00:00Z', ends_at: '2026-10-17T16:50:00Z', all_day: false, start_date: null, end_date: null };
const commit = (lease, events) => rpc('snapshot', { generation: lease.generation, revision: lease.revision, lease: lease.lease, events });
try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
    CREATE SCHEMA extensions; CREATE FUNCTION extensions.gen_random_bytes(integer) RETURNS bytea LANGUAGE sql VOLATILE AS $$ SELECT decode(repeat(md5(random()::text),2),'hex') $$;`);
  await db.exec(fs.readFileSync(new URL('../supabase/schema/clearmind_base.sql', import.meta.url), 'utf8').replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', ''));
  await db.exec(`CREATE FUNCTION private.patient_password_change_required(uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT false $$;
    GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role;`);
  const migration = fs.readFileSync(new URL('../supabase/migrations/20261016231214_google_calendar_readonly.sql', import.meta.url), 'utf8')
    .replace(/CREATE EXTENSION[^;]+;/g, '').replace(/SELECT cron.schedule[^;]+;/g, '');
  await db.exec(migration);
  await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261016231424_google_calendar_patient_projection.sql', import.meta.url), 'utf8'));
  await db.exec(fs.readFileSync(new URL('../supabase/migrations/20261017000342_google_calendar_sync_guards.sql', import.meta.url), 'utf8'));
  for (const id of [therapist, other, patient, unrelated]) await db.query('INSERT INTO auth.users(id) VALUES($1)', [id]);
  await db.query("UPDATE public.profiles SET role='psychologist' WHERE id IN ($1,$2)", [therapist, other]);
  for (const id of [patient, unrelated]) await db.query("INSERT INTO public.patients(user_id,date_of_birth,service_line) VALUES($1,'1990-01-01','clearmind')", [id]);
  await db.query('INSERT INTO public.therapist_patients(therapist_id,patient_id) VALUES($1,$2)', [therapist, patient]);
  await assert.rejects(() => queryAs(therapist, "SELECT public.google_calendar_admin('get',null,'{}')"), /permission denied/);
  await assert.rejects(() => as('anon', null, () => db.exec('SELECT * FROM public.list_google_appointments()')), /permission denied/);
  await assert.rejects(() => rpc('get', {}, patient), /forbidden/);
  await assert.rejects(() => queryAs(therapist, 'SELECT * FROM private.google_calendar_connections'), /permission denied/);
  console.log('PASS credentials and privileged RPC are inaccessible to browser roles');

  const start = () => rpc('oauth_start', { state_hash: 'state', verifier: 'encrypted', endpoint: 'https://example.supabase.co/functions/v1/google-calendar' });
  await start();
  await assert.rejects(() => rpc('oauth_consume', { state_hash: 'wrong' }), /invalid_state/);
  await rpc('oauth_consume', { state_hash: 'state' });
  await assert.rejects(() => rpc('oauth_consume', { state_hash: 'state' }), /invalid_state/);
  await rpc('disconnect');
  await assert.rejects(() => rpc('oauth_finish', { state_hash: 'state', refresh_token: 'encrypted' }), /invalid_state/);
  await start(); await rpc('oauth_consume', { state_hash: 'state' });
  await rpc('oauth_finish', { state_hash: 'state', refresh_token: 'encrypted' });
  const connection = await rpc('get');
  await assert.rejects(() => rpc('select', { generation: crypto.randomUUID(), calendar_id: 'calendar', calendar_name: 'Consultas' }), /connection_changed/);
  await rpc('select', { generation: connection.generation, calendar_id: 'calendar', calendar_name: 'Consultas' });
  const lease = await begin(); assert.ok(lease.lease); assert.equal(await rpc('begin_sync'), null);
  await commit(lease, [event, { ...event, event_id: 'instance-2' }, { ...event, event_id: 'all-day', all_day: true, starts_at: '2026-10-17T00:00:00Z', ends_at: '2026-10-19T00:00:00Z', start_date: '2026-10-17', end_date: '2026-10-19' }]);
  console.log('PASS single-use OAuth state, disconnect races, and sync serialization');

  const ownerRows = await queryAs(therapist, 'SELECT * FROM public.google_calendar_events ORDER BY event_id');
  assert.equal(ownerRows.length, 3);
  assert.equal((await queryAs(other, 'SELECT * FROM public.google_calendar_events')).length, 0);
  assert.equal((await queryAs(patient, 'SELECT * FROM public.google_calendar_events')).length, 0);
  const row = ownerRows.find(row => row.event_id === 'instance-1');
  await assert.rejects(() => rpc('link', { id: row.id, patient_id: unrelated, mode: 'Presencial' }), /forbidden/);
  await assert.rejects(() => rpc('link', { id: row.id, patient_id: patient, mode: 'Presencial' }, other), /not_connected/);
  await assert.rejects(() => rpc('link', { id: ownerRows.find(row => row.all_day).id, patient_id: patient, mode: 'Presencial' }), /event_unavailable/);
  await rpc('link', { id: row.id, patient_id: patient, mode: 'Presencial' });
  const patientRows = await queryAs(patient, 'SELECT * FROM public.list_google_appointments()');
  assert.equal(patientRows.length, 1); assert.equal(patientRows[0].duration, 50);
  assert.deepEqual(Object.keys(patientRows[0]).sort(), ['id', 'psychologist_id', 'patient_id', 'starts_at', 'duration', 'mode'].sort());
  assert.equal((await queryAs(unrelated, 'SELECT * FROM public.list_google_appointments()')).length, 0);
  assert.equal((await queryAs(therapist, 'SELECT * FROM public.list_google_appointments()')).length, 0);
  console.log('PASS professional isolation, manual assignment checks and sanitized patient projection');

  await commit(await begin(), [{ ...event, starts_at: '2026-10-18T16:00:00Z', ends_at: '2026-10-18T16:50:00Z' }]);
  const moved = (await queryAs(patient, 'SELECT * FROM public.list_google_appointments()'))[0];
  assert.equal(moved.id, row.id); assert.equal(moved.patient_id, patient); assert.equal(new Date(moved.starts_at).toISOString(), '2026-10-18T16:00:00.000Z');
  await commit(await begin(), []);
  assert.equal((await queryAs(patient, 'SELECT * FROM public.list_google_appointments()')).length, 0);
  await commit(await begin(), [event]);
  assert.equal((await queryAs(patient, 'SELECT * FROM public.list_google_appointments()')).length, 1);
  await db.query("UPDATE public.therapist_patients SET status='ended',ended_at=now() WHERE patient_id=$1", [patient]);
  assert.equal((await queryAs(patient, 'SELECT * FROM public.list_google_appointments()')).length, 0);
  const oldLease = await begin();
  await rpc('select', { generation: connection.generation, calendar_id: 'another-calendar', calendar_name: 'Nuevo' });
  assert.equal(await commit(oldLease, [event]), false);
  assert.equal((await queryAs(therapist, 'SELECT * FROM public.google_calendar_events')).length, 0);
  const currentLease = await begin();
  await commit(currentLease, [event]);
  const newerLease = await begin();
  await rpc('sync_failed', { generation: oldLease.generation, revision: oldLease.revision, error: 'reconnect' });
  assert.equal((await rpc('get')).sync_error, null);
  assert.equal((await rpc('get')).lease, newerLease.lease);
  assert.equal((await queryAs(therapist, 'SELECT * FROM public.google_calendar_events WHERE NOT cancelled')).length, 1);
  await rpc('sync_failed', { generation: currentLease.generation, revision: currentLease.revision, lease: oldLease.lease, error: 'reconnect' });
  assert.equal((await rpc('get')).sync_error, null);
  assert.equal((await rpc('get')).lease, newerLease.lease);
  await rpc('sync_failed', { generation: currentLease.generation, error: 'reconnect' });
  assert.equal((await rpc('get')).sync_error, null);
  await commit(newerLease, [event]);
  await rpc('sync_failed', { generation: currentLease.generation, revision: currentLease.revision, error: 'reconnect' });
  assert.equal((await rpc('get')).sync_error, 'reconnect');
  assert.equal((await queryAs(therapist, 'SELECT * FROM public.google_calendar_events WHERE NOT cancelled')).length, 0);
  console.log('PASS stale failures cannot cancel a replacement calendar or clear a newer sync lease');

  await assert.rejects(() => rpc('disconnect', { generation: null }), /connection_changed/);
  await assert.rejects(() => rpc('disconnect', { generation: crypto.randomUUID() }), /connection_changed/);
  await start(); await rpc('oauth_consume', { state_hash: 'state' });
  await rpc('oauth_finish', { state_hash: 'state', refresh_token: 'new-encrypted-token' });
  const reconnected = await rpc('get');
  assert.notEqual(reconnected.generation, connection.generation);
  await assert.rejects(() => rpc('disconnect', { generation: connection.generation }), /connection_changed/);
  assert.equal((await rpc('get')).generation, reconnected.generation);
  await rpc('disconnect', { generation: reconnected.generation }); assert.equal(await rpc('get'), null);
  await rpc('disconnect', { generation: null });
  console.log('PASS reprogramming preserves links; cancellations, reassignment and stale syncs cannot expose obsolete sessions');

  const schedulerActors = Array.from({ length: 11 }, (_, index) => `a0000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`);
  for (const id of schedulerActors) {
    await db.query('INSERT INTO auth.users(id) VALUES($1)', [id]);
    await db.query("UPDATE public.profiles SET role='psychologist' WHERE id=$1", [id]);
    await db.query("INSERT INTO private.google_calendar_connections(psychologist_id,refresh_token,calendar_id) VALUES($1,'encrypted','calendar')", [id]);
  }
  const firstDue = await rpc('due', {}, null);
  assert.equal(firstDue.length, 10);
  for (const id of firstDue) {
    const attempt = await rpc('begin_sync', {}, id);
    assert.ok(attempt.last_sync_attempt_at);
    await rpc('sync_failed', { generation: attempt.generation, revision: attempt.revision, lease: attempt.lease, error: 'google_unavailable' }, id);
    assert.equal((await rpc('get', {}, id)).last_synced_at, null);
  }
  const nextDue = await rpc('due', {}, null);
  assert.equal(nextDue[0], schedulerActors[10]);
  const activeAttempt = await rpc('begin_sync', {}, schedulerActors[10]);
  assert.ok(activeAttempt.last_sync_attempt_at);
  assert.equal((await rpc('due', {}, null)).includes(schedulerActors[10]), false);
  console.log('PASS failed accounts rotate by attempt time and active syncs do not starve unattempted accounts');
} finally { await db.close(); }
