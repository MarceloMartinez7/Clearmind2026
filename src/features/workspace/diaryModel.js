export function diaryPayload(input) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const content = typeof input.content === 'string' ? input.content.trim() : '';
  if (!input.patient_id) throw new Error('No pudimos verificar tu cuenta. Volvé a iniciar sesión.');
  if (title.length > 150) throw new Error('El título puede tener hasta 150 caracteres.');
  if (!content || content.length > 10000) throw new Error('Escribí algo para tu diario terapéutico, con un máximo de 10 000 caracteres.');
  return { patient_id: input.patient_id, title, content };
}
