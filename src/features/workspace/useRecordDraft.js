import { useCallback, useEffect, useRef, useState } from 'react';
import { readRecordDraft, writeRecordDraft, removeRecordDraft } from '../../offline/storage';
import { restoreRecordDraft, storedRecordDraft } from './recordDraftModel';

const demoKey = owner => `clearmind:record-draft:demo:${owner}`;

export default function useRecordDraft({ demo, userId }) {
  const [draft, setDraft] = useState(null);
  const [ready, setReady] = useState(false);
  const [loadedScope, setLoadedScope] = useState('');
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const queue = useRef(Promise.resolve());
  const revision = useRef(0);
  const scope = `${demo ? 'demo' : 'patient'}:${userId}`;
  const currentScope = useRef(scope);
  useEffect(() => { currentScope.current = scope; }, [scope]);

  const load = useCallback(async () => {
    const turn = ++revision.current;
    setReady(false);
    setError('');
    try {
      const stored = demo ? JSON.parse(localStorage.getItem(demoKey(userId))) : await readRecordDraft(userId);
      if (turn !== revision.current || currentScope.current !== scope) return;
      const restored = restoreRecordDraft(stored);
      setDraft(restored);
      setStatus(restored ? 'saved' : 'idle');
    } catch (error) {
      if (turn !== revision.current || currentScope.current !== scope) return;
      setDraft(null);
      setStatus('error');
      setError(error.message || 'No pudimos recuperar el borrador de este dispositivo.');
    } finally {
      if (turn === revision.current && currentScope.current === scope) { setLoadedScope(scope); setReady(true); }
    }
  }, [demo, userId, scope]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void load(); });
    return () => { active = false; };
  }, [load]);

  const persist = useCallback((next, remove = false) => {
    const turn = ++revision.current;
    setStatus('saving');
    setError('');
    const operation = queue.current.catch(() => {}).then(async () => {
      if (currentScope.current !== scope) return;
      if (demo) {
        if (remove) localStorage.removeItem(demoKey(userId));
        else localStorage.setItem(demoKey(userId), JSON.stringify(storedRecordDraft(next)));
      } else if (remove) await removeRecordDraft(userId);
      else await writeRecordDraft(userId, storedRecordDraft(next));
    });
    queue.current = operation;
    return operation.then(() => {
      if (turn === revision.current && currentScope.current === scope) {
        if (remove) setDraft(null);
        setStatus(remove ? 'idle' : 'saved');
      }
    }, () => {
      const message = remove ? 'No pudimos eliminar el borrador de este dispositivo. Reintentá.' : 'No pudimos guardar el borrador en este dispositivo. Tu texto sigue aquí; reintentá antes de salir.';
      if (turn === revision.current && currentScope.current === scope) { setStatus('error'); setError(message); }
      throw new Error(message);
    });
  }, [demo, userId, scope]);

  const save = useCallback(next => { setDraft(next); return persist(next); }, [persist]);
  const update = useCallback(next => { void save(next).catch(() => {}); }, [save]);
  const discard = useCallback(() => persist(null, true), [persist]);
  const completed = useCallback(async () => {
    // The record has already been saved. A draft-cleanup failure must never
    // turn that success into an invitation to submit the record again.
    try { await discard(); }
    catch { setDraft(null); setError('Tu registro quedó guardado, pero no pudimos eliminar su borrador de este dispositivo. Descartalo si vuelve a aparecer.'); }
  }, [discard]);

  return { draft: loadedScope === scope ? draft : null, ready: ready && loadedScope === scope, status, error: loadedScope === scope ? error : '', update, save, discard, completed, reload: load };
}
