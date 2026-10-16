import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require=createRequire(process.env.CLEARMIND_PLAYWRIGHT_PATH||new URL('../package.json',import.meta.url));
const {chromium}=require('playwright');
const browser=await chromium.launch({channel:'msedge',headless:true});
const page=await browser.newPage();page.setDefaultTimeout(10000);
const base=process.env.CLEARMIND_URL||'http://127.0.0.1:5173';
const requests=[];const errors=[];page.on('pageerror',error=>errors.push(error.message));
const patientId='33333333-3333-4333-8333-333333333333';
let role='psychologist',required=false,passwordChanged=false,failConfirmation=false,rejectCreate=false;
let assignedTherapist=patientId;
const accounts=[];const temporary='Temporal ficticia 2026',personal='Personal ficticia 2026';
const user=()=>({id:patientId,email:'fixture@example.invalid',aud:'authenticated',role:'authenticated',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z'});
const token=['eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',Buffer.from(JSON.stringify({sub:patientId,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url'),Buffer.from('fixture-signature').toString('base64url')].join('.');
const session=()=>({access_token:token,refresh_token:'fixture-refresh',expires_in:3600,token_type:'bearer',user:user()});
await page.route('**/src/services/supabase/client.js*',async route=>{
  const response=await route.fetch();const body=(await response.text()).replace(/const url = [^\n]+;/,'const url = "https://clearmind-contract.invalid";').replace(/const key = [^\n]+;/,'const key = "contract-public-key";');
  await route.fulfill({response,body});
});
await page.route('https://clearmind-contract.invalid/**',async route=>{
  const req=route.request(),url=new URL(req.url()),body=req.postData()?req.postDataJSON():null;
  requests.push({path:url.pathname,method:req.method(),body});
  const reply=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
  if(url.pathname==='/auth/v1/recover'||url.pathname.includes('/invite'))throw new Error('Email endpoint must not be called');
  if(url.pathname==='/auth/v1/token')return reply(session());
  if(url.pathname==='/auth/v1/logout')return reply({});
  if(url.pathname==='/auth/v1/user'){
    if(req.method()==='PUT'){
      if(body.password===temporary)return reply({code:'same_password',error_code:'same_password',msg:'Same password'},422);
      passwordChanged=true;
    }
    return reply(user());
  }
  if(url.pathname==='/functions/v1/patient-accounts'){
    if(rejectCreate&&body.action==='create')return reply({error:'Ese correo ya está registrado. No se modificó la cuenta existente.'},409);
    if(body.action==='create')accounts.unshift({...body.patient,id:'11111111-1111-4111-8111-111111111111',patient_id:patientId,credentials_ready_at:'2026-01-01T00:00:00Z',password_change_required:true});
    if(body.action==='reset_password')accounts[0].password_change_required=true;
    return reply({ok:true,patient_id:patientId});
  }
  const table=url.pathname.split('/').at(-1);
  if(table==='patient_password_change_required')return reply(required);
  if(table==='complete_patient_password_change'){
    if(failConfirmation){failConfirmation=false;return reply({message:'db unavailable',code:'P0001'},503);}
    if(!passwordChanged)return reply({message:'password_change_required',code:'P0001'},400);
    required=false;return reply(null);
  }
  if(table==='list_patient_accounts')return reply(accounts);
  if(table==='list_care_team')return reply([{id:patientId,full_name:'Profesional de prueba'},{id:'22222222-2222-4222-8222-222222222222',full_name:'Segunda profesional'}]);
  if(table==='list_patient_assignments')return reply([{patient_id:patientId,full_name:'Paciente para asignar',service_line:'clearmind',status:'active',therapist_id:assignedTherapist,therapist_name:assignedTherapist===patientId?'Profesional de prueba':'Segunda profesional'}]);
  if(table==='assign_patient_psychologist'){assignedTherapist=body.p_therapist_id;return reply(null);}
  if(table==='profiles')return reply({id:patientId,full_name:'Paciente de prueba',role});
  if(table==='patients')return reply({status:'active'});
  if(table==='therapist_patients')return reply([{patient:{user_id:patientId,status:'active',service_line:'clearmind',profile:{id:patientId,full_name:'Paciente de prueba',role:'patient'}}}]);
  if(['consent_events','emotional_records','patient_diary_entries','appointments','clinical_notes'].includes(table))return reply([]);
  throw new Error('Unexpected fixture endpoint '+url.pathname);
});
async function fillPatient(name,email,birth,program='clearmind'){
  await page.locator('#patient-full-name').fill(name);await page.locator('#patient-email').fill(email);
  await page.locator('#patient-birth').fill(birth);await page.locator('#patient-program').selectOption(program);
  await page.locator('#patient-password').fill(temporary);await page.locator('#patient-password-confirmation').fill(temporary);
}
try {
  await page.goto(base+'/demo/psicologa');await page.getByRole('button',{name:'Agregar paciente',exact:true}).click();
  await fillPatient('Adulto ficticio','adult@example.invalid','1990-01-01');
  await page.locator('#patient-password-confirmation').fill('No coincide 2026');await page.getByRole('button',{name:'Simular creación de cuenta',exact:true}).click();
  await page.getByText('Las contraseñas no coinciden.',{exact:true}).waitFor();
  await page.locator('#patient-password-confirmation').fill(temporary);await page.getByRole('button',{name:'Simular creación de cuenta',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  const stored=await page.evaluate(()=>localStorage.getItem('clearmind:demo:v2'));
  assert.equal(stored.includes(temporary),false);assert.equal(JSON.parse(stored).entries.length,42);assert.equal(JSON.parse(stored).patients.length,7);
  const row=page.locator('.invitation-list li').filter({hasText:'Adulto ficticio'});
  await row.getByText('Simulada · cambio de contraseña pendiente',{exact:true}).waitFor();
  await row.getByRole('button',{name:'Restablecer contraseña',exact:true}).click();
  await page.locator('#reset-password').fill(temporary);await page.locator('#reset-password-confirmation').fill(temporary);
  await page.getByRole('button',{name:'Guardar contraseña temporal',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal((await page.evaluate(()=>localStorage.getItem('clearmind:demo:v2'))).includes(temporary),false);
  await page.getByRole('button',{name:'Agregar paciente',exact:true}).click();
  await fillPatient('Menor ficticio','child@example.invalid','2016-01-01','clearmind_kids');
  await page.getByRole('button',{name:'Simular creación de cuenta',exact:true}).click();assert.equal(await page.getByRole('dialog').count(),1);
  await page.locator('#guardian-name').fill('Representante ficticio');await page.locator('#guardian-email').fill('guardian@example.invalid');await page.locator('#guardian-relationship').selectOption('mother');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.querySelector('dialog').scrollWidth>document.querySelector('dialog').clientWidth),false);
  await page.screenshot({path:'tmp/brand/cuenta-manual-kids-mobile.png',fullPage:false});
  await page.getByRole('button',{name:'Simular creación de cuenta',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(requests.length,0);
  console.log('PASS demo manual adult/Kids, required representative and confirmation, reset and no passwords in storage');

  await page.setViewportSize({width:1400,height:1000});
  await page.evaluate(async token=>{const {supabase}=await import('/src/services/supabase/client.js');await supabase.auth.setSession({access_token:token,refresh_token:'fixture-refresh'});},token);
  await page.goto(base+'/psicologa');await page.getByRole('button',{name:'Agregar paciente',exact:true}).click();
  await fillPatient('Cuenta nueva ficticia','new@example.invalid','1995-01-01');
  await page.getByRole('button',{name:'Crear cuenta',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.getByText('Cambio de contraseña pendiente',{exact:true}).waitFor();
  const create=requests.find(req=>req.body?.action==='create').body;
  assert.equal(create.temporary_password,temporary);assert.equal('temporary_password' in create.patient,false);assert.equal('therapist_id' in create,false);
  await page.getByRole('button',{name:'Restablecer contraseña',exact:true}).click();
  await page.locator('#reset-password').fill(temporary);await page.locator('#reset-password-confirmation').fill(temporary);
  await page.getByRole('button',{name:'Guardar contraseña temporal',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(requests.some(req=>req.body?.action==='reset_password'),true);
  rejectCreate=true;await page.getByRole('button',{name:'Agregar paciente',exact:true}).click();await fillPatient('Duplicado ficticio','new@example.invalid','1995-01-01');
  await page.getByRole('button',{name:'Crear cuenta',exact:true}).click();await page.getByRole('alert').filter({hasText:'Ese correo ya está registrado'}).waitFor();
  assert.equal(await page.locator('#patient-full-name').inputValue(),'Duplicado ficticio');
  await page.getByRole('dialog').getByRole('button',{name:'Cerrar',exact:true}).click();
  await page.setViewportSize({width:390,height:844});await page.waitForFunction(()=>document.querySelector('.sidebar').getBoundingClientRect().right<=0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:'tmp/brand/cuentas-manuales-mobile.png',fullPage:false});
  console.log('PASS professional UI: direct credentials, reset, duplicate preserves input, mobile and no invitation endpoints');

  await page.evaluate(async()=>{const {supabase}=await import('/src/services/supabase/client.js');await supabase.auth.signOut();});
  role='patient';required=true;requests.length=0;
  await page.goto(base+'/login');await page.locator('#email').fill('fixture@example.invalid');await page.locator('#password').fill(temporary);
  await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();await page.waitForURL('**/cambiar-contrasena');
  assert.equal(requests.some(req=>req.path.endsWith('/emotional_records')),false);
  await page.goto(base+'/clearmind');await page.waitForURL('**/cambiar-contrasena');
  await page.screenshot({path:'tmp/brand/primer-ingreso-contrasena.png',fullPage:false});
  await page.locator('#personal-password').fill(personal);await page.locator('#personal-confirmation').fill('Otra personal 2026');
  await page.getByRole('button',{name:'Guardar mi contraseña',exact:true}).click();await page.getByText('Las contraseñas no coinciden.',{exact:true}).waitFor();
  await page.locator('#personal-password').fill(temporary);await page.locator('#personal-confirmation').fill(temporary);
  await page.getByRole('button',{name:'Guardar mi contraseña',exact:true}).click();await page.getByText('Elegí una contraseña diferente a la temporal o anterior.',{exact:true}).waitFor();
  failConfirmation=true;await page.locator('#personal-password').fill(personal);await page.locator('#personal-confirmation').fill(personal);
  await page.getByRole('button',{name:'Guardar mi contraseña',exact:true}).click();await page.getByRole('button',{name:'Confirmar cambio de contraseña',exact:true}).waitFor();
  const writes=requests.filter(req=>req.path==='/auth/v1/user'&&req.method==='PUT').length;
  await page.getByRole('button',{name:'Confirmar cambio de contraseña',exact:true}).click();await page.getByRole('heading',{name:'Tu acceso está listo.'}).waitFor();
  assert.equal(required,false);assert.equal(requests.filter(req=>req.path==='/auth/v1/user'&&req.method==='PUT').length,writes);
  await page.getByRole('link',{name:'Entrar a mi espacio',exact:true}).click();await page.waitForURL('**/clearmind');
  await page.getByRole('heading',{name:'Hola, Paciente de prueba. Este espacio es tuyo.'}).waitFor();
  await page.goto(base+'/recuperar-acceso');await page.getByText('Contactá a tu psicóloga para que establezca una nueva contraseña temporal desde su panel.',{exact:true}).waitFor();
  assert.equal(await page.locator('input').count(),0);
  assert.equal(requests.some(req=>req.path.includes('/recover')||req.path.includes('/invite')||req.path.includes('/admin/')),false);
  await page.setViewportSize({width:1400,height:1000});
  await page.goto(base+'/clearmind');
  await page.getByRole('button',{name:'Cambiar contraseña',exact:true}).click();
  await page.locator('#personal-password').fill('Otra personal ficticia 2026');
  await page.locator('#personal-confirmation').fill('Otra personal ficticia 2026');
  await page.getByRole('button',{name:'Mostrar contraseña',exact:true}).click();
  assert.equal(await page.locator('#personal-password').getAttribute('type'),'text');
  const confirmations=requests.filter(req=>req.path.endsWith('/complete_patient_password_change')).length;
  await page.getByRole('button',{name:'Guardar mi contraseña',exact:true}).click();
  await page.getByText('Tu contraseña personal quedó guardada.',{exact:true}).waitFor();
  assert.equal(requests.filter(req=>req.path.endsWith('/complete_patient_password_change')).length,confirmations);
  role='child_patient';required=true;passwordChanged=false;
  await page.goto(base+'/clearmind-kids');await page.waitForURL('**/cambiar-contrasena');
  assert.equal(await page.locator('.theme-kids').count(),1);
  await page.locator('#personal-password').fill(personal);await page.locator('#personal-confirmation').fill(personal);
  await page.getByRole('button',{name:'Guardar mi contraseña',exact:true}).click();
  await page.getByRole('link',{name:'Entrar a mi espacio',exact:true}).click();await page.waitForURL('**/clearmind-kids');
  await page.getByRole('button',{name:'Cambiar contraseña',exact:true}).click();
  await page.getByRole('heading',{name:'Una llave para tu espacio',exact:true}).waitFor();
  console.log('PASS visible password setting, password update keeps form mounted, no activation RPC for routine change, Kids required change and setting');
  role='admin';required=false;
  await page.goto(base+'/');await page.waitForURL('**/admin');
  await page.getByRole('heading',{name:'Asignaciones de pacientes',exact:true}).waitFor();
  await page.getByRole('button',{name:'Cambiar psicólogo',exact:true}).click();
  await page.getByLabel('Asignar psicólogo',{exact:true}).selectOption('22222222-2222-4222-8222-222222222222');
  await page.getByRole('button',{name:'Cambiar asignación',exact:true}).click();
  await page.getByRole('button',{name:'Confirmar asignación',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  const assignment=requests.find(req=>req.path.endsWith('/assign_patient_psychologist')).body;
  assert.deepEqual(assignment,{p_patient_id:patientId,p_therapist_id:'22222222-2222-4222-8222-222222222222',p_expected_therapist_id:patientId});
  assert.match(await page.getByRole('row').filter({hasText:'Paciente para asignar'}).innerText(),/Segunda profesional/);
  role='patient';await page.goto(base+'/admin');await page.waitForURL('**/clearmind');
  console.log('PASS real admin route and metadata UI, assignment RPC parameters and patient route protection');
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS first login/direct route forced password change, mismatch/same password errors, confirmation retry and recovery without email');
} finally {await browser.close();}
