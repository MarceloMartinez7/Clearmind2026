// Opt-in integration check: creates and removes only marked fictitious accounts.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
const ref=process.env.CLEARMIND_LIVE_PROJECT_REF;
if (!ref || !/^[a-z]{20}$/.test(ref)) throw new Error('Set CLEARMIND_LIVE_PROJECT_REF explicitly to run the live check.');
const marker=crypto.randomUUID(), ids=[], email=`team.${marker}.patient@example.invalid`;
let admin,patientId,stage='configuration';
const options={auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Origin:'http://127.0.0.1:5173'}}};
function cli(args) { return execFileSync('cmd.exe',['/d','/c','npx','--yes','supabase',...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}); }
function sql(source) {
  const path='tmp/care-team-live-check.sql';fs.writeFileSync(path,source);
  const raw=cli(['db','query','--project-ref',ref,'--linked','--file',path,'--output','json']);
  return JSON.parse(raw.slice(raw.indexOf('{'))).rows;
}
function checked(result) { if(result.error) { const error=new Error('Service operation failed');error.code=result.error.code||result.error.status;throw error; } return result.data; }
try {
  const raw=cli(['projects','api-keys','--project-ref',ref,'--output','json']);
  const keys=JSON.parse(raw.slice(raw.indexOf('[')));
  admin=createClient(`https://${ref}.supabase.co`,keys.find(row=>row.name==='service_role').api_key,options);
  const publicKey=keys.find(row=>row.name==='anon').api_key;
  const clients=[];
  stage='create marked professional and admin fixtures';
  for (const role of ['psychologist','psychologist','admin']) {
    const password=`T1!${crypto.randomUUID()}`,email=`team.${marker}.${ids.length}@example.invalid`;
    const data=checked(await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{clearmind_team_check:marker}}));
    ids.push(data.user.id);assert.match(data.user.id,/^[0-9a-f-]{36}$/);
    const client=createClient(`https://${ref}.supabase.co`,publicKey,options);
    checked(await client.auth.signInWithPassword({email,password}));clients.push(client);
  }
  sql(`UPDATE public.profiles SET role=CASE WHEN id='${ids[2]}' THEN 'admin' ELSE 'psychologist' END,full_name='Equipo ficticio temporal' WHERE id IN (${ids.map(id=>`'${id}'`).join(',')}) AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=public.profiles.id AND u.raw_app_meta_data->>'clearmind_team_check'='${marker}');`);
  const [first,second,management]=clients;
  const team=checked(await first.rpc('list_care_team'));assert.ok(team.some(row=>row.id===ids[1]));
  stage='create directly for the selected psychologist';
  const temporary=`P1!${crypto.randomUUID()}`;
  const created=checked(await first.functions.invoke('patient-accounts',{body:{action:'create',assigned_psychologist_id:ids[1],patient:{full_name:'Paciente ficticio equipo',email,date_of_birth:'1990-01-01',service_line:'clearmind'},temporary_password:temporary}}));
  assert.equal(created.ok,true);patientId=created.patient_id;assert.match(patientId,/^[0-9a-f-]{36}$/);
  assert.equal(checked(await first.rpc('list_patient_accounts')).some(row=>row.patient_id===patientId),false);
  assert.equal(checked(await second.rpc('list_patient_accounts')).some(row=>row.patient_id===patientId),true);
  const patient=createClient(`https://${ref}.supabase.co`,publicKey,options);
  checked(await patient.auth.signInWithPassword({email,password:temporary}));
  assert.equal(checked(await patient.rpc('patient_password_change_required')),true);
  stage='transfer by the current psychologist';
  checked(await second.rpc('assign_patient_psychologist',{p_patient_id:patientId,p_therapist_id:ids[0],p_expected_therapist_id:ids[1]}));
  assert.equal(checked(await second.rpc('list_patient_accounts')).some(row=>row.patient_id===patientId),false);
  assert.equal(checked(await first.rpc('list_patient_accounts')).some(row=>row.patient_id===patientId),true);
  assert.ok((await second.rpc('assign_patient_psychologist',{p_patient_id:patientId,p_therapist_id:ids[1],p_expected_therapist_id:ids[0]})).error);
  stage='admin reassignment and metadata';
  checked(await management.rpc('assign_patient_psychologist',{p_patient_id:patientId,p_therapist_id:ids[1],p_expected_therapist_id:ids[0]}));
  assert.equal(checked(await management.rpc('list_patient_assignments')).find(row=>row.patient_id===patientId).therapist_id,ids[1]);
  assert.ok((await management.rpc('assign_patient_psychologist',{p_patient_id:patientId,p_therapist_id:ids[0],p_expected_therapist_id:ids[0]})).error);
  assert.ok((await patient.rpc('list_care_team')).error);
  console.log('PASS live team: selected clinician creation through deployed function, own caseloads, transfer, old clinician denied, administrator return, stale-form rejection and patient directory denied.');
} catch(error) { console.error('Live team verification failed at:',stage,'code:',error.code||'assertion');process.exitCode=1; }
finally {
  if (admin && ids.length) {
    try {
      const found=sql(`SELECT u.id FROM auth.users u JOIN public.patient_invitations i ON i.email=u.email WHERE i.email='${email}' AND i.therapist_id IN (${ids.map(id=>`'${id}'`).join(',')}) AND u.raw_app_meta_data->>'clearmind_invitation_id'=i.id::TEXT;`);
      patientId ||= found[0]?.id;
      if(patientId) assert.equal(found[0]?.id,patientId);
      const targetIds=[...ids,...(patientId?[patientId]:[])];
      for(const id of targetIds)assert.match(id,/^[0-9a-f-]{36}$/);
      const idsSql=ids.map(id=>`'${id}'`).join(',');
      const removePatient=patientId?`DELETE FROM public.therapist_patients WHERE patient_id='${patientId}'; DELETE FROM private.patient_account_security WHERE patient_id='${patientId}'; DELETE FROM public.patient_invitations WHERE patient_id='${patientId}'; DELETE FROM public.patients WHERE user_id='${patientId}'; DELETE FROM public.profiles WHERE id='${patientId}';`:'';
      sql(`DO $$ BEGIN IF (SELECT count(*) FROM auth.users WHERE id IN (${idsSql}) AND raw_app_meta_data->>'clearmind_team_check'='${marker}')=${ids.length} THEN ${removePatient} DELETE FROM public.patient_invitations WHERE therapist_id IN (${idsSql}) AND email='${email}'; DELETE FROM public.profiles WHERE id IN (${idsSql}); ELSE RAISE EXCEPTION 'fixture_guard_failed'; END IF; END $$;`);
      for(const id of targetIds)checked(await admin.auth.admin.deleteUser(id));
      console.log('PASS live cleanup: all marked fictitious accounts and provisioning rows removed. No clinical records or consent events created.');
    } catch(error) {console.error('Live fixture cleanup needs attention; code:',error.code||'assertion');process.exitCode=1;}
  }
}
