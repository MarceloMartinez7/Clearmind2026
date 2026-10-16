import { useEffect, useState } from 'react';
import { CloudCheck, CloudUpload, WifiOff } from 'lucide-react';
import { useAuth } from '../contexts/useAuth';
import useConnection from './useConnection';
import { OFFLINE_CHANGED, operations } from './storage';

export default function OfflineStatus({ demo }) {
  const { user } = useAuth();
  const online = useConnection();
  const [queue, setQueue] = useState({ owner: null, rows: [] });
  const pending = queue.owner === user?.id ? queue.rows : [];
  useEffect(() => {
    if (demo || !user?.id) return;
    let active = true;
    const update = () => operations(user.id).then(rows => { if (active) setQueue({ owner: user.id, rows: rows.filter(op => op.status !== 'sent') }); }).catch(() => {});
    void update(); window.addEventListener(OFFLINE_CHANGED, update);
    return () => { active = false; window.removeEventListener(OFFLINE_CHANGED, update); };
  }, [demo, user?.id]);
  if (demo) return null;
  const blocked = pending.filter(op => op.status === 'blocked');
  return <aside className={`offline-status ${!online || pending.length ? 'has-pending' : ''}`} aria-label="Conexión y sincronización">
    <div role="status">{!online ? <WifiOff size={18} /> : pending.length ? <CloudUpload size={18} /> : <CloudCheck size={18} />}<span>{!online ? 'Sin conexión. Podés usar los datos guardados en este dispositivo.' : pending.length ? `${pending.length} ${pending.length === 1 ? 'envío guardado' : 'envíos guardados'} en este dispositivo.` : 'Con conexión. Tus nuevos registros se enviarán a tu psicóloga.'}{pending.length > 0 && ' Se enviarán al recuperar la conexión y abrir la app con esta cuenta.'}</span></div>
    {pending.length > 0 && online && <button className="text-button" onClick={() => window.dispatchEvent(new Event('clearmind:retry-sync'))}>Reintentar envíos</button>}
    {blocked.length > 0 && <details><summary>{blocked.length} {blocked.length === 1 ? 'envío necesita' : 'envíos necesitan'} revisión</summary><ul>{blocked.map(op => <li key={op.id}><strong>{op.collection === 'diaries' ? op.payload.title || 'Página del diario terapéutico' : op.collection === 'entries' ? 'Registro emocional' : op.collection === 'notes' ? 'Nota profesional' : 'Sesión agendada'}</strong><p>{op.message}</p></li>)}</ul></details>}
  </aside>;
}
