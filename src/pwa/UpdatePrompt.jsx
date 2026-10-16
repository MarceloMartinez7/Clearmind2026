import { useRegisterSW } from 'virtual:pwa-register/react';

export default function UpdatePrompt() {
  const { needRefresh: [ready, setReady], updateServiceWorker } = useRegisterSW();
  if (!ready) return null;
  return <aside className="pwa-update"><p>Hay una nueva versión de ClearMind. Actualizá cuando termines de escribir.</p><button className="cm-button primary" onClick={() => updateServiceWorker(true)}>Actualizar app</button><button className="text-button" onClick={() => setReady(false)}>Más tarde</button></aside>;
}
