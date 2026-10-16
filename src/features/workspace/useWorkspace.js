import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../contexts/useAuth';
import { loadCachedWorkspace, loadWorkspace } from './data';
import { OFFLINE_CHANGED } from '../../offline/storage';
import { syncPending } from '../../offline/sync';

export default function useWorkspace({ demo, professional = false, kids = false, demoProfessionalId = 'demo-psychologist' }) {
  const { user, profile } = useAuth();
  const userId = demo ? (professional ? demoProfessionalId : kids ? 'demo-mateo' : 'demo-paula') : user?.id;
  const name = demo ? (professional ? demoProfessionalId === 'demo-psychologist' ? 'Dra. Isabel Rivas' : 'Lic. Ana Morales' : kids ? 'Mateo' : 'Paula') : profile?.full_name || (professional ? 'Profesional' : 'bienvenido');
  const [data, setData] = useState({ patients: [], entries: [], diaries: [], diaryError: '', appointments: [], notes: [], features: { appointments: false, notes: false, diary: false }, consentActive: false, followupActive: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    setError('');
    try { setData(await loadWorkspace({ demo, professional, userId })); } catch (error) { setError(error.message || 'No pudimos cargar la información. Verificá tu conexión.'); } finally { setLoading(false); }
  }, [demo, professional, userId]);
  useEffect(() => { let active = true; loadWorkspace({ demo, professional, userId }).then((result) => { if (active) { setData(result); setError(''); } }).catch(error => { if (active) setError(error.message || 'No pudimos cargar la información. Verificá tu conexión.'); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [demo, professional, userId]);
  useEffect(() => {
    if (demo || !userId) return;
    let active = true;
    const local = () => loadCachedWorkspace(userId).then(result => { if (active) setData(result); }).catch(() => {});
    const reconnect = async () => {
      if (navigator.onLine === false || document.visibilityState === 'hidden') return;
      try { const result = await loadWorkspace({ demo, professional, userId }); if (active) { setData(result); setError(''); } } catch { /* Keep the last view and durable pending items. */ }
    };
    const retry = async () => { await syncPending(userId, { retryBlocked: true }).catch(() => {}); await reconnect(); };
    window.addEventListener(OFFLINE_CHANGED, local);
    window.addEventListener('online', reconnect); window.addEventListener('offline', local);
    window.addEventListener('clearmind:retry-sync', retry); document.addEventListener('visibilitychange', reconnect);
    const timer = setInterval(reconnect, 30000);
    return () => {
      active = false; clearInterval(timer); window.removeEventListener(OFFLINE_CHANGED, local);
      window.removeEventListener('online', reconnect); window.removeEventListener('offline', local);
      window.removeEventListener('clearmind:retry-sync', retry); document.removeEventListener('visibilitychange', reconnect);
    };
  }, [demo, professional, userId]);
  return { ...data, userId, name, loading, error, refresh };
}
