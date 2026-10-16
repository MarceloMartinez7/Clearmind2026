import { ShieldCheck } from 'lucide-react';
import { dateLabel, emotionFor, recordFields } from '../../features/workspace/recordModel';
import { pendingLabel } from '../../offline/sync';

export function RecordDetails({ entry, kids = false }) {
  return <dl className="record-details">{recordFields.map(({ key, label, kidsLabel }) => <div key={key}><dt>{kids ? kidsLabel : label}</dt><dd>{entry[key]}</dd></div>)}</dl>;
}
export default function RecordCard({ entry, kids = false, patientName }) {
  const first = emotionFor(entry.emotions[0]);
  return <article className="journal-card" data-record-id={entry.id}>
    <div className="journal-card-top"><span className="record-emotion" style={{ background: `${first.color}35` }} aria-hidden="true">{first.emoji}</span><div><h3>{patientName || entry.emotions.map((id) => kids ? emotionFor(id).kids : emotionFor(id).label).join(' + ')}</h3><time dateTime={entry.recorded_at}>{dateLabel(entry.recorded_at, { weekday: 'short' })} · {new Date(entry.recorded_at).toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit' })}</time></div><span className="record-access"><ShieldCheck size={14} />{patientName ? 'Paciente asignado' : 'Mi psicóloga asignada'}</span></div>
    {patientName && <p className="record-emotion-label">{entry.emotions.map((id) => `${emotionFor(id).emoji} ${emotionFor(id).label}`).join(' · ')}</p>}
    {entry.sync_status && <p className="sync-badge">{pendingLabel(entry.sync_status)}</p>}
    <p>{entry.context}</p><details className="record-expand"><summary>Ver registro completo</summary><RecordDetails entry={entry} kids={kids} /></details>
    <div className="journal-card-bottom"><span>Registro emocional diario</span><span>Intensidad {entry.intensity}/10</span></div>
  </article>;
}
