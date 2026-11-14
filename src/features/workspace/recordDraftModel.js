import { emotions, localDateTime, recordFields } from './recordModel.js';

export function createRecordDraft() {
  return { step: 1, recordedAt: localDateTime(), selected: [], intensity: 5, values: Object.fromEntries(recordFields.map(({ key }) => [key, ''])) };
}

export function hasDraftContent(draft) {
  return Boolean(draft && (draft.selected.length || draft.intensity !== 5 || draft.step > 1 || recordFields.some(({ key }) => draft.values[key].length)));
}

function validDraft(draft) {
  return draft && Number.isInteger(draft.step) && draft.step >= 1 && draft.step <= 3
    && typeof draft.recordedAt === 'string' && (draft.recordedAt === '' || (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(draft.recordedAt) && Number.isFinite(new Date(draft.recordedAt).getTime())))
    && Array.isArray(draft.selected) && draft.selected.length <= 2 && new Set(draft.selected).size === draft.selected.length && draft.selected.every(id => emotions.some(emotion => emotion.id === id))
    && Number.isInteger(draft.intensity) && draft.intensity >= 0 && draft.intensity <= 10
    && recordFields.every(({ key }) => typeof draft.values?.[key] === 'string' && draft.values[key].length <= 10000);
}

export function storedRecordDraft(draft) {
  if (!validDraft(draft)) throw new Error('No pudimos preparar el borrador. Tu texto sigue en el formulario.');
  return { version: 1, updatedAt: new Date().toISOString(), draft: { step: draft.step, recordedAt: draft.recordedAt, selected: [...draft.selected], intensity: draft.intensity, values: Object.fromEntries(recordFields.map(({ key }) => [key, draft.values[key]])) } };
}

export function restoreRecordDraft(stored) {
  if (stored == null) return null;
  if (stored.version !== 1 || !validDraft(stored.draft)) throw new Error('No pudimos recuperar el borrador de este dispositivo. Reintentá o descartalo para empezar de nuevo.');
  return stored.draft;
}
