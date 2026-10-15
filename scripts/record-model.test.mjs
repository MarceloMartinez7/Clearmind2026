import assert from 'node:assert/strict';
import { recordPayload } from '../src/features/workspace/recordModel.js';
const valid = { patient_id: 'test-patient', recorded_at: '2026-01-01T12:00:00-06:00', emotions: ['alegría', 'calma'], intensity: 0, context: ' En casa, con mi familia. ', associated_thought: 'Pensé que podía pedir ayuda.', behavior: 'Hablé con alguien.', coping_strategy: 'Escribir lo que siento.', current_feeling: 'Ahora me siento acompañado.' };
const payload = recordPayload({ ...valid, shared: true, note: 'obsolete', emotion: 'happy' });
assert.equal(payload.intensity, 0);
assert.equal(payload.recorded_at, '2026-01-01T18:00:00.000Z');
assert.equal(payload.context, valid.context.trim());
assert.deepEqual(payload.emotions, ['alegría', 'calma']);
assert.deepEqual(Object.keys(payload).sort(), ['patient_id','recorded_at','emotions','intensity','context','associated_thought','behavior','coping_strategy','current_feeling'].sort());
assert.equal(recordPayload({ ...valid, intensity: 10 }).intensity, 10);
for (const intensity of [-1,11,2.5,'5',NaN]) assert.throws(() => recordPayload({ ...valid, intensity }));
for (const selected of [[], ['alegría','calma','miedo'], ['calma','calma'], ['happy']]) assert.throws(() => recordPayload({ ...valid, emotions: selected }));
for (const key of ['context','associated_thought','behavior','coping_strategy','current_feeling']) {
  assert.throws(() => recordPayload({ ...valid, [key]: '  ' }));
  assert.throws(() => recordPayload({ ...valid, [key]: 'a'.repeat(10001) }));
}
assert.throws(() => recordPayload({ ...valid, recorded_at: 'not-a-date' }));
assert.throws(() => recordPayload({ ...valid, recorded_at: new Date(Date.now()+3600000).toISOString() }));
console.log('PASS contrato de registro: campos exactos, 0/10, 1–2 emociones, fechas y límites');
