import assert from 'node:assert/strict';
import test from 'node:test';
import { createAccountHandler } from '../supabase/functions/patient-accounts/handler.js';
import { validateInvitation, validateTemporaryPassword } from '../supabase/functions/patient-accounts/validation.js';
const accountId='11111111-1111-4111-8111-111111111111';
const patientId='22222222-2222-4222-8222-222222222222';
const password='Temporal ficticia 2026';
const patient={full_name:'Paciente ficticio',email:'patient@example.invalid',date_of_birth:'1990-01-01',service_line:'clearmind'};
function fixture({role='psychologist',invalidSession=false,conflict='',existing=false,provisionFailure=false,passwordFailure=false}={}) {
  const calls=[];
  const admin={auth:{
    getUser:async()=>({data:{user:invalidSession?null:{id:'trusted-professional'}}}),
    admin:{
      createUser:async attributes=>{calls.push(['create',attributes]);return {data:{user:{id:patientId}}};},
      updateUserById:async(id,attributes)=>{calls.push(['password',id,attributes]);return {error:passwordFailure?new Error('rejected'):null};},
    },
    resetPasswordForEmail:()=>{throw new Error('Email must never be used');},
  },from:()=>({select:()=>({eq:()=>({single:async()=>({data:{role}})})})}),
  rpc:async(name,args)=>{
    calls.push([name,args]);
    if(['begin_patient_account','begin_assigned_patient_account'].includes(name))return {error:conflict?new Error(conflict):null,data:{id:accountId,operation_id:'operation',email:patient.email,full_name:patient.full_name,auth_user_id:existing?patientId:null}};
    if(name==='begin_patient_password_reset')return {error:conflict?new Error(conflict):null,data:{patient_id:patientId,operation_id:'operation'}};
    if(name==='provision_patient_account')return {data:patientId,error:provisionFailure?new Error('db unavailable'):null};
    return {error:null};
  }};
  const handler=createAccountHandler(admin,'https://clearmind.example');
  const request=(body,options={})=>handler(new Request('https://function.example',{method:'POST',headers:{authorization:options.token??'Bearer valid','content-type':'application/json',origin:options.origin||'https://clearmind.example'},body:JSON.stringify(body)}));
  return {calls,request};
}
test('validation rejects calendar errors, missing guardian, weak/oversized credentials; strips role and password from patient details',()=>{
  for(const date_of_birth of ['2026-02-30','1899-01-01','2099-01-01'])assert.throws(()=>validateInvitation({...patient,date_of_birth}));
  assert.throws(()=>validateInvitation({...patient,date_of_birth:'2016-01-01'}),/representante/);
  for(const weak of ['',null,'short','a'.repeat(73),'😀'.repeat(20)])assert.throws(()=>validateTemporaryPassword(weak));
  assert.equal(validateTemporaryPassword(password),password);
  const cleaned=validateInvitation({...patient,password,temporary_password:password,role:'admin',therapist_id:'forged'});
  assert.equal('password' in cleaned,false);assert.equal('temporary_password' in cleaned,false);assert.equal('role' in cleaned,false);
});
test('origin, auth and professional role checked before any credential operation',async()=>{
  for(const [config,options,status] of [[{}, {origin:'https://evil.invalid'},403],[{}, {token:''},401],[{invalidSession:true},{},401],[{role:'patient'},{},403]]) {
    const f=fixture(config);assert.equal((await f.request({action:'create',patient,temporary_password:password},options)).status,status);assert.equal(f.calls.length,0);
  }
});
test('manual creation uses verified actor, sets credentials and provisions; no password in database arguments or response',async()=>{
  const f=fixture();const response=await f.request({action:'create',patient,temporary_password:password,therapist_id:'forged'});
  assert.equal(response.status,200);assert.deepEqual(f.calls.map(([name])=>name),['begin_patient_account','create','provision_patient_account']);
  assert.equal(f.calls[0][1].p_therapist_id,'trusted-professional');assert.equal(f.calls[1][1].password,password);assert.equal(f.calls[1][1].email_confirm,true);
  assert.equal(JSON.stringify(f.calls.filter(([name])=>!['create','password'].includes(name))).includes(password),false);
  assert.deepEqual(await response.json(),{ok:true,patient_id:patientId});
});
test('safe retry reuses only owned account; provisioning failure releases reservation without mailing',async()=>{
  const retry=fixture({existing:true});assert.equal((await retry.request({action:'create',patient,temporary_password:password})).status,200);
  assert.equal(retry.calls.some(([name])=>name==='create'),false);assert.equal(retry.calls[1][1],patientId);
  const f=fixture({provisionFailure:true});assert.equal((await f.request({action:'create',patient,temporary_password:password})).status,503);
  assert.equal(f.calls.at(-1)[0],'finish_patient_invitation');assert.equal(f.calls.at(-1)[1].p_sent,false);
});
test('reset locks access before Auth password update and snapshots afterwards; denies other assignments',async()=>{
  const f=fixture();assert.equal((await f.request({action:'reset_password',patient_id:patientId,temporary_password:password,therapist_id:'forged'})).status,200);
  assert.deepEqual(f.calls.map(([name])=>name),['begin_patient_password_reset','password','finish_patient_password_reset']);
  assert.equal(f.calls[0][1].p_therapist_id,'trusted-professional');
  const denied=fixture({conflict:'forbidden'});assert.equal((await denied.request({action:'reset_password',patient_id:patientId,temporary_password:password})).status,403);
  assert.equal(denied.calls.some(([name])=>name==='password'),false);
  const failed=fixture({passwordFailure:true});assert.equal((await failed.request({action:'reset_password',patient_id:patientId,temporary_password:password})).status,503);
  assert.equal(failed.calls.at(-1)[0],'cancel_patient_password_reset');
});
test('old email actions disabled and duplicate creation cannot replace existing credentials',async()=>{
  for(const action of ['invite','resend']){const f=fixture();assert.equal((await f.request({action,patient,temporary_password:password})).status,400);assert.equal(f.calls.length,0);}
  for(const conflict of ['email_conflict','account_exists','already_activated','busy']){const f=fixture({conflict});assert.equal((await f.request({action:'create',patient,temporary_password:password})).status,409);assert.equal(f.calls.length,1);}
});
test('selected psychologist uses trusted actor and validated target; no credential changes for invalid targets',async()=>{
  const f=fixture();
  assert.equal((await f.request({action:'create',patient,temporary_password:password,assigned_psychologist_id:accountId})).status,200);
  assert.equal(f.calls[0][0],'begin_assigned_patient_account');
  assert.equal(f.calls[0][1].p_actor_id,'trusted-professional');
  assert.equal(f.calls[0][1].p_therapist_id,accountId);
  const invalid=fixture();assert.equal((await invalid.request({action:'create',patient,temporary_password:password,assigned_psychologist_id:'bad'})).status,400);
  assert.equal(invalid.calls.length,0);
  const rejected=fixture({conflict:'invalid_psychologist'});
  assert.equal((await rejected.request({action:'create',patient,temporary_password:password,assigned_psychologist_id:accountId})).status,409);
  assert.equal(rejected.calls.some(([name])=>name==='create'),false);
});
