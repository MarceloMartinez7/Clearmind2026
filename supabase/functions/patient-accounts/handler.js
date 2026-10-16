import { validateInvitation, validateTemporaryPassword } from './validation.js';
const messages = {
  forbidden: 'No tenés permiso para gestionar esta cuenta.',
  email_conflict: 'Ese correo ya está registrado. No se modificó la cuenta existente.',
  already_activated: 'La cuenta ya existe. Usá Restablecer contraseña si necesita recuperar el acceso.',
  account_exists: 'La cuenta ya existe. Usá Restablecer contraseña si necesita recuperar el acceso.',
  busy: 'Hay una solicitud en curso. Esperá unos minutos y volvé a intentar.',
  rate_limited: 'Esperá un minuto y volvé a intentar.',
  invalid_psychologist: 'El psicólogo seleccionado no está disponible. Actualizá el equipo.',
};
export function createAccountHandler(admin, appUrl) {
  return async function handle(request) {
    let origin;
    try {
      const url = new URL(appUrl);
      if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) throw new Error();
      origin = url.origin;
    } catch { return Response.json({ error: 'Falta configurar la dirección de ClearMind en el servidor.' }, { status: 503 }); }
    const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', Vary: 'Origin' };
    const reply = (data, status = 200) => Response.json(data, { status, headers });
    if (request.headers.get('origin') && request.headers.get('origin') !== origin) return reply({ error: 'Origen no permitido.' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply({ error: 'Método no permitido.' }, 405);
    const bearer = request.headers.get('authorization') || '';
    if (!bearer.startsWith('Bearer ')) return reply({ error: 'Iniciá sesión nuevamente.' }, 401);
    let reservation;
    let reset;
    try {
      const { data: identity, error: identityError } = await admin.auth.getUser(bearer.slice(7));
      if (identityError || !identity?.user) return reply({ error: 'Tu sesión venció. Iniciá sesión nuevamente.' }, 401);
      const actor = identity.user.id;
      const { data: profile, error: profileError } = await admin.from('profiles').select('role').eq('id', actor).single();
      if (profileError || profile?.role !== 'psychologist') return reply({ error: messages.forbidden }, 403);
      let body;
      try { body = await request.json(); } catch { return reply({ error: 'La solicitud no es válida.' }, 400); }
      if (!body || typeof body !== 'object') return reply({ error: 'La solicitud no es válida.' }, 400);
      if (body.action === 'status') {
        if (!isUuid(body.patient_id) || !['active', 'paused'].includes(body.status)) return reply({ error: 'Estado de seguimiento inválido.' }, 400);
        const { error } = await admin.rpc('set_patient_followup_status', { p_therapist_id: actor, p_patient_id: body.patient_id, p_status: body.status });
        if (error) throw error;
        return reply({ ok: true });
      }
      if (!['create', 'reset_password'].includes(body.action)) return reply({ error: 'Acción no válida.' }, 400);
      let password;
      try { password = validateTemporaryPassword(body.temporary_password); } catch (error) { return reply({ error: error.message }, 400); }
      if (body.action === 'reset_password') {
        if (!isUuid(body.patient_id)) return reply({ error: 'Paciente no válido.' }, 400);
        const { data, error } = await admin.rpc('begin_patient_password_reset', { p_therapist_id: actor, p_patient_id: body.patient_id });
        if (error) throw error;
        reset = data;
        const { error: passwordError } = await admin.auth.admin.updateUserById(reset.patient_id, { password, email_confirm: true });
        if (passwordError) throw passwordError;
        const { error: finishError } = await admin.rpc('finish_patient_password_reset', { p_patient_id: reset.patient_id, p_operation_id: reset.operation_id });
        if (finishError) throw finishError;
        return reply({ ok: true });
      }
      let details;
      try { details = validateInvitation(body.patient); } catch (error) { return reply({ error: error.message }, 400); }
      if (body.assigned_psychologist_id !== undefined && !isUuid(body.assigned_psychologist_id)) return reply({ error: 'Elegí un psicólogo válido.' }, 400);
      const { data, error } = body.assigned_psychologist_id
        ? await admin.rpc('begin_assigned_patient_account', { p_actor_id: actor, p_therapist_id: body.assigned_psychologist_id, p_details: details })
        : await admin.rpc('begin_patient_account', { p_therapist_id: actor, p_details: details });
      if (error) throw error;
      reservation = data;
      const credentials = { password, email_confirm: true };
      // Email is the login ID. Credentials are delivered directly by the clinician.
      const result = reservation.auth_user_id
        ? await admin.auth.admin.updateUserById(reservation.auth_user_id, credentials)
        : await admin.auth.admin.createUser({ ...credentials, email: reservation.email,
            user_metadata: { full_name: reservation.full_name }, app_metadata: { clearmind_invitation_id: reservation.id } });
      if (result.error) throw result.error;
      const { data: patientId, error: provisionError } = await admin.rpc('provision_patient_account', { p_invitation_id: reservation.id, p_operation_id: reservation.operation_id });
      if (provisionError) throw provisionError;
      // Do not return or log passwords. Application tables contain no plaintext credentials.
      return reply({ ok: true, patient_id: patientId });
    } catch (error) {
      if (reset) {
        try { await admin.rpc('cancel_patient_password_reset', { p_patient_id: reset.patient_id, p_operation_id: reset.operation_id }); } catch { /* Access stays blocked; the lease expires. */ }
      }
      if (reservation) {
        try {
          await admin.rpc('finish_patient_invitation', { p_invitation_id: reservation.id, p_operation_id: reservation.operation_id, p_sent: false });
          if (reservation.auth_user_id) await admin.rpc('cancel_patient_password_reset', { p_patient_id: reservation.auth_user_id, p_operation_id: reservation.operation_id });
        } catch { /* Durable reservation permits a later retry. */ }
      }
      const known = Object.keys(messages).find(key => error.message === key);
      if (known) return reply({ error: messages[known] }, known === 'forbidden' ? 403 : 409);
      return reply({ error: reset ? 'No se completó el restablecimiento. Volvé a intentarlo; el acceso queda pendiente de completar ese paso.'
        : reservation ? 'No se completó el alta. Reintentá con los mismos datos y una contraseña temporal.'
        : 'No se pudo iniciar la solicitud. Verificá la conexión y que el módulo de cuentas esté instalado.' }, 503);
    }
  };
}
function isUuid(value) { return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value); }
