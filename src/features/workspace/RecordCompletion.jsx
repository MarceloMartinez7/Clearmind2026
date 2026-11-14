import { Check } from 'lucide-react';
import Modal from '../../components/workspace/Modal';
import { emotionFor } from './recordModel';
import { emotionMessages } from './emotionMessages';

export default function RecordCompletion({ entry, kids, onClose }) {
  return <Modal title="Un mensaje para vos" onClose={onClose}>
    <div className="modal-body-content record-completion">
      <p className="record-completion-status" role="status"><Check size={20} aria-hidden="true" />{entry.sync_status ? 'Tu registro quedó guardado en este dispositivo.' : kids ? '¡Tu registro ya está en tu libro!' : 'Tu registro emocional quedó guardado.'}</p>
      {entry.sync_status && <p className="notice">Se enviará al recuperar la conexión y abrir la app con esta cuenta.</p>}
      <p className="record-completion-intro">{kids ? 'Unas palabras para las caritas que elegiste.' : 'Unas palabras para acompañar las emociones que registraste.'}</p>
      {entry.emotions.map((id) => {
        const emotion = emotionFor(id);
        return <article className="emotion-support" key={id} style={{ '--emotion-color': emotion.color }}>
          <div className="emotion-support-heading"><span aria-hidden="true">{emotion.emoji}</span><h3>{kids ? emotion.kids : emotion.label}</h3></div>
          <blockquote>{emotionMessages[emotion.id][kids ? 'kids' : 'adult']}</blockquote>
        </article>;
      })}
      <button className="cm-button primary" onClick={onClose}>Volver a mi espacio</button>
    </div>
  </Modal>;
}
