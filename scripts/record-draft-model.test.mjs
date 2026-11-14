import assert from 'node:assert/strict';
import { createRecordDraft, hasDraftContent, restoreRecordDraft, storedRecordDraft } from '../src/features/workspace/recordDraftModel.js';

const empty = createRecordDraft();
assert.equal(hasDraftContent(empty), false);
assert.equal(restoreRecordDraft(null), null);
const partial = { ...empty, step: 2, recordedAt: '', selected: ['alegría', 'calma'], intensity: 0, values: { ...empty.values, context: '  Situación ficticia\nSin terminar.  ', associated_thought: 'Un pensamiento' } };
const stored = storedRecordDraft({ ...partial, patient_id: 'not-a-draft-field', password: 'not-a-draft-field' });
assert.equal(hasDraftContent(partial), true);
assert.deepEqual(restoreRecordDraft(stored), partial);
assert.equal(stored.version, 1);
assert.equal(Number.isFinite(Date.parse(stored.updatedAt)), true);
assert.equal('password' in stored.draft, false);
assert.equal('patient_id' in stored.draft, false);
assert.equal(stored.draft.values.context, partial.values.context);
assert.equal(stored.draft.values.behavior, '');
assert.equal(stored.draft.intensity, 0);
assert.notEqual(stored.draft.values, partial.values);
assert.notEqual(stored.draft.selected, partial.selected);
for (const patch of [
  { step: 0 }, { step: 4 }, { intensity: -1 }, { intensity: 11 }, { intensity: '5' },
  { selected: ['calma', 'calma'] }, { selected: ['calma', 'miedo', 'alegría'] }, { selected: ['unknown'] },
  { recordedAt: 'invalid-date' }, { values: {} }, { values: { ...empty.values, context: 'a'.repeat(10001) } },
]) assert.throws(() => restoreRecordDraft({ version: 1, draft: { ...partial, ...patch } }));
assert.throws(() => restoreRecordDraft({ version: 2, draft: partial }));
assert.throws(() => restoreRecordDraft({}));
assert.equal(restoreRecordDraft(storedRecordDraft({ ...empty, step: 3, recordedAt: '2026-01-10T14:30' })).step, 3);
assert.equal(restoreRecordDraft(storedRecordDraft({ ...empty, values: { ...empty.values, context: 'a'.repeat(10000) } })).values.context.length, 10000);
console.log('PASS borrador: datos incompletos, paso/fecha/emociones/intensidad cero, texto sin recortar, contrato versionado y rechazo de datos corruptos');
