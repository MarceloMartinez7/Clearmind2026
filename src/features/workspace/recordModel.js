export const emotions = [
  { id: 'tristeza', label: 'Tristeza', kids: 'Triste', emoji: '😔', color: '#a2bdf4' },
  { id: 'enojo', label: 'Enojo', kids: 'Enojado', emoji: '😠', color: '#f58442' },
  { id: 'ansiedad', label: 'Ansiedad', kids: 'Nervioso', emoji: '😟', color: '#c6b3dc' },
  { id: 'alegría', label: 'Alegría', kids: 'Feliz', emoji: '😊', color: '#fad062' },
  { id: 'calma', label: 'Calma', kids: 'Tranquilo', emoji: '😌', color: '#9dc3ac' },
  { id: 'miedo', label: 'Miedo', kids: 'Con miedo', emoji: '😨', color: '#a2bdf4' },
  { id: 'frustración', label: 'Frustración', kids: 'Frustrado', emoji: '😣', color: '#f5a1c3' },
  { id: 'culpa', label: 'Culpa', kids: 'Con culpa', emoji: '😞', color: '#d9c7c4' },
  { id: 'vergüenza', label: 'Vergüenza', kids: 'Con vergüenza', emoji: '🫣', color: '#f5a1c3' },
  { id: 'soledad', label: 'Soledad', kids: 'Solo', emoji: '🥺', color: '#a2bdf4' },
  { id: 'esperanza', label: 'Esperanza', kids: 'Con ilusión', emoji: '🌱', color: '#9dc3ac' },
  { id: 'otra', label: 'Otra emoción', kids: 'Otra emoción', emoji: '💭', color: '#fad062' },
];
export const emotionFor = (id) => emotions.find((emotion) => emotion.id === id) || emotions.at(-1);
export const localDay = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const localDateTime = (date = new Date()) => `${localDay(date)}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
export const dateLabel = (date, options = {}) => new Date(date).toLocaleDateString('es-NI', { day: 'numeric', month: 'short', ...options });
export const recordFields = [
  { key: 'context', label: 'Situación / Contexto', kidsLabel: '¿Qué pasó?', placeholder: '¿Qué pasó? ¿Dónde estabas? ¿Con quién?', kidsPlaceholder: 'Estaba en… con… y pasó que…' },
  { key: 'associated_thought', label: 'Pensamiento asociado', kidsLabel: '¿Qué pensaste?', placeholder: '¿Qué pasó por tu mente en ese momento?', kidsPlaceholder: 'En ese momento pensé…' },
  { key: 'behavior', label: 'Reacción / conducta', kidsLabel: '¿Qué hiciste?', placeholder: '¿Qué hiciste? ¿Cómo respondiste?', kidsPlaceholder: 'Cuando me sentí así, hice…' },
  { key: 'coping_strategy', label: 'Alternativa o estrategia de afrontamiento', kidsLabel: '¿Qué te ayudó o podría ayudarte?', placeholder: 'Respirar, hablar con alguien, escribir, distraerte…', kidsPlaceholder: 'Puedo hablar con alguien, escribir, jugar…' },
  { key: 'current_feeling', label: 'Resultado / cómo me siento ahora', kidsLabel: '¿Cómo te sentís ahora?', placeholder: '¿Qué cambió? ¿Cómo te sentís después?', kidsPlaceholder: 'Ahora me siento…' },
];
export function recordPayload(record) {
  const selected = record.emotions;
  if (!Array.isArray(selected) || selected.length < 1 || selected.length > 2 || new Set(selected).size !== selected.length || selected.some((id) => !emotions.some((emotion) => emotion.id === id))) throw new Error('Elegí una o dos emociones diferentes.');
  if (!Number.isInteger(record.intensity) || record.intensity < 0 || record.intensity > 10) throw new Error('La intensidad debe estar entre 0 y 10.');
  const date = new Date(record.recorded_at);
  if (!Number.isFinite(date.getTime())) throw new Error('Revisá la fecha y hora del registro.');
  if (date.getTime() > Date.now() + 60000) throw new Error('La fecha y hora no pueden estar en el futuro.');
  if (!record.patient_id) throw new Error('No se pudo identificar al paciente.');
  const payload = { patient_id: record.patient_id, recorded_at: date.toISOString(), emotions: [...selected], intensity: record.intensity };
  for (const { key, label } of recordFields) {
    const value = typeof record[key] === 'string' ? record[key].trim() : '';
    if (!value || value.length > 10000) throw new Error(`Completá «${label}» con entre 1 y 10 000 caracteres.`);
    payload[key] = value;
  }
  return payload;
}
