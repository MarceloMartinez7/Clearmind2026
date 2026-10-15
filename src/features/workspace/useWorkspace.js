import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/useAuth';
import { loadWorkspace } from './data';

export default function useWorkspace({ demo, professional = false, kids = false }) {
  const { user, profile } = useAuth();
  const userId = demo ? (professional ? 'demo-psychologist' : kids ? 'demo-mateo' : 'demo-paula') : user?.id;
  const name = demo ? (professional ? 'Dra. Isabel Rivas' : kids ? 'Mateo' : 'Paula') : profile?.full_name || (professional ? 'Psicóloga' : 'bienvenido');
  const [data, setData] = useState({ patients: [], entries: [], appointments: [], notes: [], features: { appointments: false, notes: false }, consentActive: false, followupActive: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setError('');
    try { setData(await loadWorkspace({ demo, professional, userId })); } catch { setError('No pudimos cargar la información. Verificá tu conexión y la configuración de la base de datos.'); } finally { setLoading(false); }
  }, [demo, professional, userId]);
  useEffect(() => { let active = true; loadWorkspace({ demo, professional, userId }).then((result) => { if (active) { setData(result); setError(''); } }).catch(() => { if (active) setError('No pudimos cargar la información. Verificá tu conexión y la configuración de la base de datos.'); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [demo, professional, userId]);
  return { ...data, userId, name, loading, error, refresh };
}
