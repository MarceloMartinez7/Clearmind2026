import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(process.env.CLEARMIND_PLAYWRIGHT_PATH || new URL('../package.json', import.meta.url));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel:'msedge',headless:true });
const page = await browser.newPage();
page.setDefaultTimeout(10000);
const base = process.env.CLEARMIND_URL || 'http://127.0.0.1:5173';
const record = { id:'contract-record',patient_id:'contract-patient',recorded_at:'2026-01-01T18:00:00Z',emotions:['alegría','calma'],intensity:0,context:'Situación',associated_thought:'Pensamiento',behavior:'Conducta',coping_strategy:'Estrategia',current_feeling:'Resultado' };
await page.route('**/src/services/supabase/client.js*', async route => {
  const response = await route.fetch();
  const source = (await response.text())
    .replace(/const url = [^\n]+;/, 'const url = "https://clearmind-contract.invalid";')
    .replace(/const key = [^\n]+;/, 'const key = "contract-public-key";');
  await route.fulfill({ response, body: source });
});
const requests = [];
let consent = 'accepted'; let rejectInsert = false;
await page.route('**/auth/v1/**', route => route.fulfill({ status:200,contentType:'application/json',body:JSON.stringify({ id:'contract-patient',aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z' }) }));
await page.route('**/rest/v1/**',async route => {
  const request=route.request(); const url=new URL(request.url()); const table=url.pathname.split('/').at(-1);
  requests.push({table,method:request.method(),query:url.search,body:request.postDataJSON()});
  let data;
  if (['appointments','clinical_notes'].includes(table)) return route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({code:'PGRST205',message:'Optional table absent'})});
  if (table==='emotional_records' && request.method()==='POST') {
    if(rejectInsert) return route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({code:'42501',message:'RLS denied'})});
    data={...record,...request.postDataJSON()};
  } else if(table==='emotional_records') data=[record];
  else if(table==='consent_events') data=[{event_type:consent,created_at:'2026-01-01T00:00:00Z',id:'consent'}];
  else if(table==='profiles') data={id:'contract-patient',full_name:'Paciente de prueba',role:'patient'};
  else if(table==='patient_password_change_required') data=false;
  else if(table==='patients') data={status:'active'};
  else if(table==='therapist_patients') data=[{patient:{user_id:'contract-patient',status:'active',service_line:'clearmind',profile:{id:'contract-patient',full_name:'Paciente de prueba',role:'patient'}}}];
  else throw new Error('Unexpected table: '+table);
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
});
try {
  await page.goto(base+'/demo/adultos');
  const loaded=await page.evaluate(async()=>{const data=await import('/src/features/workspace/data.js');const auth=await import('/src/features/auth/services/auth.service.js');return {workspace:await data.loadWorkspace({demo:false,professional:false,userId:'contract-patient'}),profile:await auth.getProfile('contract-patient')};});
  assert.equal(loaded.workspace.consentActive,true); assert.equal(loaded.workspace.entries[0].intensity,0); assert.equal(loaded.workspace.features.appointments,false); assert.equal(loaded.profile.full_name,'Paciente de prueba');
  consent='revoked';
  const revoked=await page.evaluate(async()=>{const data=await import('/src/features/workspace/data.js');return data.loadWorkspace({demo:false,professional:false,userId:'contract-patient'});});
  assert.equal(revoked.consentActive,false);
  const professional=await page.evaluate(async()=>{const data=await import('/src/features/workspace/data.js');return data.loadWorkspace({demo:false,professional:true,userId:'contract-therapist'});});
  assert.equal(professional.patients[0].display_name,'Paciente de prueba'); assert.equal(professional.features.notes,false);
  await page.evaluate(async record=>{const data=await import('/src/features/workspace/data.js');await data.saveEntry(false,{...record,shared:true,emotion:'obsolete',note:'obsolete'});},record);
  const posted=requests.find(item=>item.method==='POST' && item.table==='emotional_records'); assert.equal(posted.table,'emotional_records'); assert.equal(posted.body.intensity,0); assert.equal('shared' in posted.body,false);assert.equal('id' in posted.body,false); assert.equal('emotion' in posted.body,false); assert.deepEqual(posted.body.emotions,['alegría','calma']);
  assert.equal(requests.some(item=>['emotional_entries','patient_assignments'].includes(item.table)),false);
  assert.equal(requests.find(item=>item.table==='profiles').query.includes('full_name'),true);
  assert.equal(requests.find(item=>item.table==='therapist_patients').query.includes('status=eq.active'),true);
  rejectInsert=true;
  const denial=await page.evaluate(async record=>{try{const data=await import('/src/features/workspace/data.js');await data.saveEntry(false,record);return '';}catch(error){return error.message;}},record);
  assert.equal(denial.includes('consentimiento'),true);
  const token = ['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',Buffer.from(JSON.stringify({ sub:'contract-patient',aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600 })).toString('base64url'),Buffer.from('fixture-signature').toString('base64url')].join('.');
  await page.evaluate(async token => { const {supabase}=await import('/src/services/supabase/client.js'); const result=await supabase.auth.setSession({access_token:token,refresh_token:'fixture-refresh'}); if(result.error) throw result.error; },token);
  await page.goto(base+'/clearmind');
  await page.waitForFunction(() => !document.body.innerText.includes('Verificando sesión'));
  await page.getByRole('heading',{name:'Hola, Paciente de prueba. Este espacio es tuyo.'}).waitFor();
  await page.getByText('Antes de guardar registros, hace falta habilitar tu consentimiento de tratamiento de datos. Contactá a tu psicóloga para completar ese paso.',{exact:true}).waitFor();
  consent='accepted'; await page.reload();
  await page.getByRole('button',{name:'Registrar una emoción',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.locator('#record-context').fill('Contenido conservado tras error de RLS');
  await dialog.getByRole('button',{name:'Calma',exact:true}).click();
  await dialog.getByRole('button',{name:'Continuar',exact:true}).click();
  await dialog.locator('#record-associated_thought').fill('Pensamiento de prueba');
  await dialog.locator('#record-behavior').fill('Conducta de prueba');
  await dialog.getByRole('button',{name:'Continuar',exact:true}).click();
  await dialog.locator('#record-coping_strategy').fill('Estrategia de prueba');
  await dialog.locator('#record-current_feeling').fill('Resultado de prueba');
  await dialog.getByRole('button',{name:'Guardar mi registro',exact:true}).click();
  await dialog.getByRole('alert').filter({hasText:'consentimiento'}).waitFor();
  await dialog.getByRole('button',{name:'Atrás',exact:true}).click();
  await dialog.getByRole('button',{name:'Atrás',exact:true}).click();
  assert.equal(await dialog.locator('#record-context').inputValue(),'Contenido conservado tras error de RLS');
  console.log('PASS sesión simulada: nombre real, aviso de consentimiento y formulario conservado después de rechazo al guardar');
  console.log('PASS integración simulada: emotional_records, full_name, therapist_patients, campos exactos, consentimiento aceptado/revocado, error RLS y módulos opcionales ausentes');
} finally { await browser.close(); }
