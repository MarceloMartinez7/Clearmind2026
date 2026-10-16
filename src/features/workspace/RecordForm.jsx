import { useState } from 'react';
import { ArrowRight, Check, ChevronLeft, Heart, ShieldCheck } from 'lucide-react';
import Modal from '../../components/workspace/Modal';
import { RecordDetails } from '../../components/workspace/RecordCard';
import { emotions, emotionFor, localDateTime, recordFields } from './recordModel';
import { saveEntry } from './data';

export default function RecordForm({ demo, kids, userId, consentActive, onClose, onSaved }) {
  const [step, setStep] = useState(1);
  const [recordedAt, setRecordedAt] = useState(() => localDateTime());
  const [selected, setSelected] = useState([]);
  const [intensity, setIntensity] = useState(5);
  const [values, setValues] = useState({ context: '', associated_thought: '', behavior: '', coping_strategy: '', current_feeling: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  function toggle(id) { setSelected((previous) => previous.includes(id) ? previous.filter((item) => item !== id) : previous.length < 2 ? [...previous, id] : previous); }
  const textField = (key) => {
    const field = recordFields.find((item) => item.key === key);
    return <div className="record-form-field" key={key}><label htmlFor={`record-${key}`}>{kids ? field.kidsLabel : field.label}</label><textarea id={`record-${key}`} name={key} required maxLength={10000} rows={3} value={values[key]} onChange={(event) => setValues((previous) => ({ ...previous, [key]: event.target.value }))} placeholder={kids ? field.kidsPlaceholder : field.placeholder} /><small>{values[key].length.toLocaleString('es-NI')}/10 000</small></div>;
  };
  async function submit(event) {
    event.preventDefault(); if (saving) return; setError('');
    if (step === 1 && !selected.length) { setError('Elegí una o dos emociones.'); return; }
    const stepKeys = step === 1 ? ['context'] : step === 2 ? ['associated_thought', 'behavior'] : ['coping_strategy', 'current_feeling'];
    if (stepKeys.some((key) => !values[key].trim())) { setError('Completá los campos con tus palabras antes de continuar.'); return; }
    if (step < 3) { setStep(step + 1); return; }
    if (!consentActive) { setError('Hace falta habilitar el consentimiento de tratamiento de datos antes de guardar. Contactá a tu psicóloga.'); return; }
    setSaving(true);
    try {
      const result = await saveEntry(demo, { patient_id: userId, recorded_at: recordedAt, emotions: selected, intensity, ...values });
      await onSaved(result);
    } catch (error) { setError(error.message || 'No pudimos guardar. Tu registro sigue aquí; intentá nuevamente.'); } finally { setSaving(false); }
  }
  return <Modal wide title={kids ? 'Mi registro emocional diario' : 'Registro emocional diario'} onClose={() => { if (!saving) onClose(); }}><form className="modal-body-content cm-form emotion-form" onSubmit={submit}>
    <div className="step-indicator" aria-label={`Paso ${step} de 3`}>{[1, 2, 3].map((item) => <span key={item} className={step >= item ? 'complete' : ''}>{item < step ? <Check size={13} /> : item}<small>{['Sentir', 'Comprender', 'Cuidarme'][item - 1]}</small></span>)}</div>
    {!consentActive && <p className="notice" role="alert">Para guardar, tu ficha de paciente debe tener consentimiento activo de tratamiento de datos. Contactá a tu psicóloga para completar ese paso.</p>}
    {step === 1 && <><h3>{kids ? '¿Qué pasó y cómo te sentiste?' : '¿Qué pasó y qué sentiste?'}</h3><label htmlFor="record-datetime">Fecha y hora del momento</label><input id="record-datetime" type="datetime-local" required max={localDateTime()} value={recordedAt} onChange={(event) => setRecordedAt(event.target.value)} />{textField('context')}
      <fieldset className="emotion-fieldset"><legend>{kids ? 'Elegí una o dos caritas' : 'Emoción principal · elegí una o dos'}</legend><p className="muted">{selected.length}/2 seleccionadas. Para cambiar una, desmarcala primero.</p><div className="emotion-grid">{emotions.map((item) => <button type="button" key={item.id} aria-label={kids ? item.kids : item.label} aria-pressed={selected.includes(item.id)} disabled={selected.length === 2 && !selected.includes(item.id)} className={`emotion-choice ${selected.includes(item.id) ? 'selected' : ''}`} style={{ '--emotion-color': item.color }} onClick={() => toggle(item.id)}><span aria-hidden="true">{item.emoji}</span>{kids ? item.kids : item.label}{selected.includes(item.id) && <Check size={14} />}</button>)}</div></fieldset>
      <label htmlFor="emotion-intensity">{kids ? '¿Qué tan fuerte se siente?' : 'Intensidad de la emoción'}<strong>{intensity}/10</strong></label><input id="emotion-intensity" type="range" min="0" max="10" step="1" value={intensity} onChange={(event) => setIntensity(Number(event.target.value))} /><div className="range-labels"><span>0 · Nada intensa</span><span>10 · Muy intensa</span></div></>}
    {step === 2 && <><h3>{kids ? 'Lo que pensaste y lo que hiciste' : 'Reconocé tu pensamiento y tu reacción'}</h3>{textField('associated_thought')}{textField('behavior')}</>}
    {step === 3 && <><h3>{kids ? '¿Qué te puede ayudar?' : 'Tu estrategia y cómo te sentís ahora'}</h3>{textField('coping_strategy')}{textField('current_feeling')}<details className="record-expand"><summary>Revisar mi registro</summary><p>{selected.map((id) => `${emotionFor(id).emoji} ${emotionFor(id).label}`).join(' + ')} · Intensidad {intensity}/10</p><RecordDetails entry={values} kids={kids} /></details><p className="notice"><ShieldCheck size={17} />Este registro podrá ser leído por tu psicóloga actualmente asignada, según los permisos de tu cuenta.</p></>}
    {error && <p className="error-text" role="alert">{error}</p>}
    <div className="form-actions">{step > 1 ? <button type="button" className="cm-button subtle" disabled={saving} onClick={() => { setError(''); setStep(step - 1); }}><ChevronLeft size={16} />Atrás</button> : <span />}<button type="submit" className="cm-button primary" disabled={saving || (step === 1 && !selected.length) || (step === 3 && !consentActive)}>{saving ? 'Guardando…' : step < 3 ? 'Continuar' : kids ? 'Guardar en mi libro' : 'Guardar mi registro'}{step < 3 ? <ArrowRight size={16} /> : <Heart size={16} />}</button></div>
  </form></Modal>;
}
