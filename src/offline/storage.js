const DB_NAME = 'clearmind-offline-v1';
export const OFFLINE_CHANGED = 'clearmind:offline-changed';
let opening;
export function announce() { window.dispatchEvent(new Event(OFFLINE_CHANGED)); }
function database() {
  if (!opening) opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('state', { keyPath: 'key' });
      request.result.createObjectStore('outbox', { keyPath: 'id' }).createIndex('owner', 'owner');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
    request.onerror = () => { opening = undefined; reject(new Error('No pudimos abrir el almacenamiento de este dispositivo.')); };
    request.onblocked = () => { opening = undefined; reject(new Error('Cerrá las otras pestañas de ClearMind y reintentá.')); };
  });
  return opening;
}
async function transaction(stores, mode, run) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onerror = tx.onabort = () => reject(new Error('No pudimos guardar en este dispositivo. Tu texto sigue en el formulario. Revisá el espacio disponible.'));
    try { run(tx, value => { result = value; }); }
    catch { tx.abort(); reject(new Error('No pudimos guardar en este dispositivo. Tu texto sigue en el formulario. Revisá el espacio disponible.')); }
  });
}
export function readState(key) {
  return transaction(['state'], 'readonly', (tx, finish) => {
    tx.objectStore('state').get(key).onsuccess = event => finish(event.target.result?.value);
  });
}
export function writeState(key, value) {
  return transaction(['state'], 'readwrite', tx => tx.objectStore('state').put({ key, value }));
}
function recordDraftOperation(owner, mode, run) {
  return transaction(['state'], mode, (tx, finish) => {
    const store = tx.objectStore('state');
    store.get('active').onsuccess = event => {
      // Check ownership in the same transaction so a delayed write cannot
      // restore a draft after this account has signed out or switched.
      if (!owner || event.target.result?.value?.id !== owner) {
        tx.abort();
        return;
      }
      try { run(store, `record-draft:${owner}`, finish); }
      catch { tx.abort(); }
    };
  });
}
export function readRecordDraft(owner) {
  return recordDraftOperation(owner, 'readonly', (store, key, finish) => {
    store.get(key).onsuccess = event => finish(event.target.result?.value);
  });
}
export function writeRecordDraft(owner, value) {
  return recordDraftOperation(owner, 'readwrite', (store, key) => store.put({ key, value }));
}
export function removeRecordDraft(owner) {
  return recordDraftOperation(owner, 'readwrite', (store, key) => store.delete(key));
}
export function operations(owner) {
  return transaction(['outbox'], 'readonly', (tx, finish) => {
    tx.objectStore('outbox').index('owner').getAll(owner).onsuccess = event => finish(event.target.result.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
  });
}
export async function putOperation(operation) {
  await transaction(['outbox'], 'readwrite', tx => tx.objectStore('outbox').put(operation));
  announce();
}
export async function removeOperation(id) {
  await transaction(['outbox'], 'readwrite', tx => tx.objectStore('outbox').delete(id));
  announce();
}
export function readOperation(id) {
  return transaction(['outbox'], 'readonly', (tx, finish) => {
    tx.objectStore('outbox').get(id).onsuccess = event => finish(event.target.result);
  });
}
export function cacheWorkspace(owner, data) {
  return transaction(['state', 'outbox'], 'readwrite', tx => {
    const state = tx.objectStore('state');
    state.get('active').onsuccess = active => {
      // A response begun before logout must not recreate the downloaded cache.
      if (active.target.result?.value?.id !== owner) return;
      state.put({ key: `workspace:${owner}`, value: { ...data, cachedAt: new Date().toISOString() } });
      const outbox = tx.objectStore('outbox');
      outbox.index('owner').getAll(owner).onsuccess = event => {
        for (const op of event.target.result) {
          // Retain acknowledgements until a server read contains them.
          if (op.status === 'sent' && data[op.collection]?.some(row => row.client_entry_id === op.id)) outbox.delete(op.id);
        }
      };
    };
  });
}
export async function rememberProfile(profile) {
  await transaction(['state'], 'readwrite', tx => {
    const store = tx.objectStore('state');
    store.put({ key: `profile:${profile.id}`, value: profile });
    store.put({ key: 'active', value: { id: profile.id } });
  });
}
export async function removeCachedPatient(owner, patientId) {
  await transaction(['state'], 'readwrite', tx => {
    const store = tx.objectStore('state');
    store.get(`workspace:${owner}`).onsuccess = event => {
      const data = event.target.result?.value;
      if (!data) return;
      const value = { ...data, patients: data.patients.filter(row => row.id !== patientId) };
      for (const collection of ['entries','diaries','notes','appointments']) value[collection] = (data[collection] || []).filter(row => row.patient_id !== patientId);
      store.put({ key: `workspace:${owner}`, value });
    };
  });
  announce();
}
export async function forgetSession(owner) {
  await transaction(['state', 'outbox'], 'readwrite', tx => {
    const store = tx.objectStore('state');
    if (!owner) return;
    store.get('active').onsuccess = event => { if (event.target.result?.value?.id === owner) store.delete('active'); };
    store.delete(`profile:${owner}`); store.delete(`workspace:${owner}`);
    const outbox = tx.objectStore('outbox');
    outbox.index('owner').getAll(owner).onsuccess = event => {
      for (const op of event.target.result) if (op.status === 'sent') outbox.delete(op.id);
    };
  });
  announce();
}
export async function offlineProfile() {
  const active = await readState('active');
  return active?.id ? readState(`profile:${active.id}`) : null;
}
export function isNetworkError(error) {
  return navigator.onLine === false || error instanceof TypeError || error?.name === 'AbortError' || error?.name === 'TimeoutError'
    || error?.status === 0 || error?.status >= 500 || [408, 429].includes(error?.status)
    || /failed to fetch|fetch failed|networkerror|network request|abort|timeout/i.test(error?.message || '');
}
