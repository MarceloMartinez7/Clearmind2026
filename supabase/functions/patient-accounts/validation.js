const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export function validateTemporaryPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || new TextEncoder().encode(password).length > 72) throw new Error('Usá una contraseña de al menos 12 caracteres y como máximo 72 bytes.');
  return password;
}
export function needsRepresentative(dateOfBirth, serviceLine, today = new Date()) {
  if (serviceLine === 'clearmind_kids') return true;
  const eighteenth = new Date(`${dateOfBirth}T12:00:00Z`);
  eighteenth.setUTCFullYear(eighteenth.getUTCFullYear() + 18);
  return eighteenth.toISOString().slice(0, 10) > today.toISOString().slice(0, 10);
}
export function validateInvitation(input, today = new Date()) {
  const full_name = typeof input?.full_name === 'string' ? input.full_name.trim() : '';
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  const dob = input?.date_of_birth;
  const service_line = input?.service_line;
  if (full_name.length < 2 || full_name.length > 150) throw new Error('Escribí el nombre completo del paciente (2 a 150 caracteres).');
  if (email.length > 254 || !emailPattern.test(email)) throw new Error('Escribí un correo de acceso válido.');
  if (typeof dob !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dob) || !Number.isFinite(Date.parse(`${dob}T12:00:00Z`))
      || new Date(`${dob}T12:00:00Z`).toISOString().slice(0, 10) !== dob || dob < '1900-01-01' || dob > today.toISOString().slice(0, 10)) throw new Error('Elegí una fecha de nacimiento válida.');
  if (!['clearmind', 'clearmind_kids'].includes(service_line)) throw new Error('Elegí Adultos o Kids.');
  const result = { full_name, email, date_of_birth: dob, service_line, guardian_name: null, guardian_email: null, guardian_relationship: null };
  if (needsRepresentative(dob, service_line, today)) {
    result.guardian_name = typeof input.guardian_name === 'string' ? input.guardian_name.trim() : '';
    result.guardian_email = typeof input.guardian_email === 'string' ? input.guardian_email.trim().toLowerCase() : '';
    result.guardian_relationship = input.guardian_relationship;
    if (result.guardian_name.length < 2 || result.guardian_name.length > 150 || result.guardian_email.length > 254
        || !emailPattern.test(result.guardian_email) || !['mother', 'father', 'guardian', 'other'].includes(result.guardian_relationship)) throw new Error('Completá el nombre, correo y vínculo del representante.');
    if (result.guardian_email === email) throw new Error('El acceso del paciente y el del representante deben usar correos distintos.');
  }
  return result;
}
