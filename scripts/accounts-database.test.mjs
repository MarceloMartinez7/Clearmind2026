import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(process.env.CLEARMIND_PGLITE_PATH || new URL('../tmp/account-check/package.json', import.meta.url));
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite();
const therapist = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const adult = '33333333-3333-4333-8333-333333333333';
const child = '44444444-4444-4444-8444-444444444444';
const existing = '55555555-5555-4555-8555-555555555555';
const details = { full_name: 'Paciente ficticio', email: 'adult@example.invalid', date_of_birth: '1990-01-01', service_line: 'clearmind' };
async function rpc(name, params) { return (await db.query(`SELECT public.${name}(${params.map((_,i) => '$'+(i+1)).join(',')}) AS value`, params)).rows[0].value; }
async function as(role, uid, task) {
  await db.exec(`SET ROLE ${role}`); await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [uid || '']);
  try { return await task(); } finally { await db.exec('RESET ROLE'); await db.query("SELECT set_config('request.jwt.claim.sub','',false)"); }
}
try {
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid primary key,email text unique,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}',encrypted_password text default '');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated,service_role; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,service_role;`);
  // gen_random_uuid is built into PostgreSQL. PGlite has no pgcrypto extension;
  // only that extension declaration is omitted from the unchanged base schema.
  await db.exec(fs.readFileSync(new URL('../supabase/schema/clearmind_base.sql',import.meta.url),'utf8').replace('CREATE EXTENSION IF NOT EXISTS pgcrypto;', ''));
  await db.exec(fs.readFileSync(new URL('../supabase/migrations/202610140003_patient_invitations.sql',import.meta.url),'utf8'));
  await db.exec('GRANT USAGE ON SCHEMA public TO anon,authenticated,service_role; GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;');
  for (const [id,email] of [[therapist,'therapist@example.invalid'],[other,'other@example.invalid'],[existing,'existing@example.invalid']]) await db.query('INSERT INTO auth.users(id,email) VALUES($1,$2)',[id,email]);
  await db.query("UPDATE public.profiles SET role='psychologist' WHERE id IN ($1,$2)",[therapist,other]);
  console.log('PASS migration compiles on PostgreSQL with existing base schema');

  const begin = await as('service_role',null,() => rpc('begin_patient_invitation',[therapist,details,null]));
  await assert.rejects(() => as('service_role',null,() => rpc('begin_patient_invitation',[therapist,details,null])),/busy/);
  await db.query('INSERT INTO auth.users(id,email,raw_app_meta_data) VALUES($1,$2,$3)',[adult,details.email,{clearmind_invitation_id:begin.id}]);
  assert.equal(await as('service_role',null,() => rpc('provision_patient_invitation',[begin.id,begin.operation_id])),adult);
  assert.equal((await db.query('SELECT therapist_id FROM public.therapist_patients WHERE patient_id=$1',[adult])).rows[0].therapist_id,therapist);
  assert.equal((await db.query('SELECT count(*) AS n FROM public.consent_events')).rows[0].n,0);
  await as('service_role',null,() => rpc('finish_patient_invitation',[begin.id,begin.operation_id,true]));
  await assert.rejects(() => as('service_role',null,() => rpc('begin_patient_invitation',[therapist,null,begin.id])),/rate_limited/);
  await db.query("UPDATE public.patient_invitations SET sent_at=now()-interval '2 minutes' WHERE id=$1",[begin.id]);
  const retry = await as('service_role',null,() => rpc('begin_patient_invitation',[therapist,null,begin.id]));
  assert.equal(retry.auth_user_id,adult);
  await as('service_role',null,() => rpc('provision_patient_invitation',[begin.id,retry.operation_id]));
  assert.equal((await db.query('SELECT count(*) AS n FROM public.patients WHERE user_id=$1',[adult])).rows[0].n,1);
  await as('service_role',null,() => rpc('finish_patient_invitation',[begin.id,retry.operation_id,false]));
  console.log('PASS durable lease, mail cooldown and retry without duplicate patients or assignments');

  await assert.rejects(() => as('service_role',null,() => rpc('begin_patient_invitation',[therapist,{...details,email:'existing@example.invalid'},null])),/email_conflict/);
  assert.equal((await db.query('SELECT count(*) AS n FROM public.patients WHERE user_id=$1',[existing])).rows[0].n,0);
  await assert.rejects(() => as('service_role',null,() => rpc('begin_patient_invitation',[other,null,begin.id])),/forbidden/);
  await assert.rejects(() => as('service_role',null,() => rpc('set_patient_followup_status',[other,adult,'paused'])),/forbidden/);
  await assert.rejects(() => as('authenticated',adult,() => rpc('begin_patient_invitation',[therapist,details,null])),/permission denied/);
  await assert.rejects(() => as('authenticated',therapist,() => db.query('UPDATE public.patient_invitations SET activated_at=now()')),/permission denied/);
  assert.equal((await as('authenticated',other,() => db.query('SELECT * FROM public.patient_invitations'))).rows.length,0);
  assert.equal((await as('authenticated',adult,() => db.query('SELECT * FROM public.patient_invitations'))).rows.length,0);
  assert.equal((await as('authenticated',therapist,() => db.query('SELECT * FROM public.patient_invitations'))).rows.length,1);
  console.log('PASS existing account protection, cross-therapist isolation, RLS and service-only RPC privileges');

  const kid = {...details,email:'child@example.invalid',date_of_birth:'2016-01-01',service_line:'clearmind_kids'};
  await assert.rejects(() => as('service_role',null,() => rpc('begin_patient_invitation',[therapist,kid,null])),/check constraint/);
  const kidBegin = await as('service_role',null,() => rpc('begin_patient_invitation',[therapist,{...kid,guardian_name:'Representante ficticio',guardian_email:'guardian@example.invalid',guardian_relationship:'mother'},null]));
  await db.query('INSERT INTO auth.users(id,email,raw_app_meta_data) VALUES($1,$2,$3)',[child,kid.email,{clearmind_invitation_id:kidBegin.id}]);
  await as('service_role',null,() => rpc('provision_patient_invitation',[kidBegin.id,kidBegin.operation_id]));
  assert.equal((await db.query('SELECT role FROM public.profiles WHERE id=$1',[child])).rows[0].role,'child_patient');
  assert.equal((await db.query('SELECT count(*) AS n FROM public.legal_representatives')).rows[0].n,0);
  assert.equal((await db.query('SELECT count(*) AS n FROM public.consent_events')).rows[0].n,0);
  console.log('PASS Kids requires representative contact without fabricating verification or consent');

  await assert.rejects(() => as('authenticated',adult,() => rpc('complete_patient_activation',[])),/password_required/);
  await db.query("UPDATE auth.users SET encrypted_password='fixture-hash' WHERE id=$1",[adult]);
  await as('authenticated',adult,() => rpc('complete_patient_activation',[]));
  await assert.rejects(() => as('service_role',null,() => rpc('begin_patient_invitation',[therapist,null,begin.id])),/already_activated/);
  await as('authenticated',adult,() => db.query("INSERT INTO public.consent_events(patient_id,consent_type,event_type,document_version,actor_id) VALUES($1,'emotional_data_processing','accepted','fixture-only',$1)",[adult]));
  const recordInsert = () => db.query("INSERT INTO public.emotional_records(patient_id,context,emotions,intensity,associated_thought,behavior,coping_strategy,current_feeling) VALUES($1,'fixture',ARRAY['calma'],0,'fixture','fixture','fixture','fixture') RETURNING id",[adult]);
  const record = await as('authenticated',adult,recordInsert);
  await as('service_role',null,() => rpc('set_patient_followup_status',[therapist,adult,'paused']));
  await assert.rejects(() => as('authenticated',adult,recordInsert),/row-level security/);
  assert.equal((await as('authenticated',adult,() => db.query('SELECT * FROM public.emotional_records'))).rows.length,1);
  assert.equal((await as('authenticated',adult,() => db.query("UPDATE public.emotional_records SET context='changed' WHERE id=$1 RETURNING id",[record.rows[0].id]))).rows.length,0);
  await as('service_role',null,() => rpc('set_patient_followup_status',[therapist,adult,'active']));
  await as('authenticated',adult,recordInsert);
  console.log('PASS activation requires password; pause blocks diary writes, preserves reading and can be reversed');

  await db.exec('ALTER TABLE auth.users ADD COLUMN created_at timestamptz DEFAULT now()');
  await db.exec(fs.readFileSync(new URL('../supabase/migrations/202610140004_manual_patient_accounts.sql',import.meta.url),'utf8'));
  const manual='66666666-6666-4666-8666-666666666666';
  const manualDetails={...details,email:'manual@example.invalid'};
  const started=await as('service_role',null,()=>rpc('begin_patient_account',[therapist,manualDetails]));
  await db.query('INSERT INTO auth.users(id,email,raw_app_meta_data,encrypted_password) VALUES($1,$2,$3,$4)',[manual,manualDetails.email,{clearmind_invitation_id:started.id},'temporary-hash']);
  await as('service_role',null,()=>rpc('provision_patient_account',[started.id,started.operation_id]));
  assert.equal(await as('authenticated',manual,()=>rpc('patient_password_change_required',[])),true);
  await assert.rejects(()=>as('authenticated',manual,()=>rpc('complete_patient_password_change',[])),/password_change_required/);
  await assert.rejects(()=>as('authenticated',manual,()=>rpc('complete_patient_activation',[])),/permission denied/);
  await assert.rejects(()=>as('authenticated',manual,()=>db.query('SELECT * FROM private.patient_account_security')),/permission denied/);
  await assert.rejects(()=>as('authenticated',therapist,()=>rpc('begin_patient_password_reset',[therapist,manual])),/permission denied/);
  const originalCount=(await db.query('SELECT count(*) AS n FROM public.consent_events')).rows[0].n;
  await assert.rejects(()=>as('authenticated',manual,()=>db.query("INSERT INTO public.consent_events(patient_id,consent_type,event_type,document_version,actor_id) VALUES($1,'emotional_data_processing','accepted','fixture-only',$1)",[manual])),/row-level security/);
  assert.equal((await db.query('SELECT count(*) AS n FROM public.consent_events')).rows[0].n,originalCount);
  await db.query("INSERT INTO public.emotional_records(patient_id,context,emotions,intensity,associated_thought,behavior,coping_strategy,current_feeling) VALUES($1,'fixture',ARRAY['calma'],0,'fixture','fixture','fixture','fixture')",[manual]);
  assert.equal((await as('authenticated',manual,()=>db.query('SELECT * FROM public.emotional_records WHERE patient_id=$1',[manual]))).rows.length,0);
  assert.equal((await as('authenticated',therapist,()=>db.query('SELECT * FROM public.emotional_records WHERE patient_id=$1',[manual]))).rows.length,1);
  await db.query("UPDATE auth.users SET encrypted_password='personal-hash' WHERE id=$1",[manual]);
  await as('authenticated',manual,()=>rpc('complete_patient_password_change',[]));
  assert.equal(await as('authenticated',manual,()=>rpc('patient_password_change_required',[])),false);
  assert.equal((await as('authenticated',manual,()=>db.query('SELECT * FROM public.emotional_records WHERE patient_id=$1',[manual]))).rows.length,1);
  await assert.rejects(()=>as('service_role',null,()=>rpc('begin_patient_account',[therapist,manualDetails])),/already_activated|account_exists/);
  await assert.rejects(()=>as('service_role',null,()=>rpc('begin_patient_password_reset',[other,manual])),/forbidden/);
  const reset=await as('service_role',null,()=>rpc('begin_patient_password_reset',[therapist,manual]));
  await assert.rejects(()=>as('service_role',null,()=>rpc('begin_patient_password_reset',[therapist,manual])),/busy/);
  await db.query("UPDATE auth.users SET encrypted_password='reset-temporary-hash' WHERE id=$1",[manual]);
  await assert.rejects(()=>as('authenticated',manual,()=>rpc('complete_patient_password_change',[])),/password_change_required/);
  await as('service_role',null,()=>rpc('finish_patient_password_reset',[manual,reset.operation_id]));
  await assert.rejects(()=>as('authenticated',manual,()=>rpc('complete_patient_password_change',[])),/password_change_required/);
  await db.query("UPDATE auth.users SET encrypted_password='new-personal-hash' WHERE id=$1",[manual]);
  await as('authenticated',manual,()=>rpc('complete_patient_password_change',[]));
  assert.equal(await as('authenticated',manual,()=>rpc('patient_password_change_required',[])),false);
  const states=await as('authenticated',therapist,()=>db.query('SELECT * FROM public.list_patient_accounts()'));
  assert.equal(states.rows.find(row=>row.patient_id===manual).password_change_required,false);
  assert.equal(JSON.stringify(states.rows).includes('personal-hash'),false);
  assert.equal((await as('authenticated',other,()=>db.query('SELECT * FROM public.list_patient_accounts()'))).rows.length,0);
  await assert.rejects(()=>as('authenticated',manual,()=>rpc('list_patient_accounts',[])),/forbidden/);
  const failedReset=await as('service_role',null,()=>rpc('begin_patient_password_reset',[therapist,manual]));
  await as('service_role',null,()=>rpc('cancel_patient_password_reset',[manual,failedReset.operation_id]));
  await assert.rejects(()=>as('authenticated',manual,()=>rpc('complete_patient_password_change',[])),/password_change_required/);
  console.log('PASS manual accounts: temporary credentials, server-enforced change, private hashes, reset leases and no consent bypass');

} finally { await db.close(); }
