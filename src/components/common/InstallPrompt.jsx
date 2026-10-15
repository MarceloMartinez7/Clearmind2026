import { useEffect, useState, useSyncExternalStore } from 'react';
import { Download, Share, X } from 'lucide-react';
import { dismissInstall, getInstallState, requestInstall, subscribeInstall } from '../../pwa/install';
import '../../styles/install.css';

export default function InstallPrompt() {
  const { prompt, installed, dismissed, ios, iosSafari } = useSyncExternalStore(subscribeInstall, getInstallState);
  const [ready, setReady] = useState(false);
  const [instructions, setInstructions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const timeout = window.setTimeout(() => setReady(true), 6000);
    return () => window.clearTimeout(timeout);
  }, []);

  async function install() {
    if (ios && !prompt) {
      setInstructions(true);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await requestInstall();
    } catch {
      setError('No se pudo abrir la instalación. Podés intentarlo desde el menú de tu navegador.');
    } finally {
      setBusy(false);
    }
  }

  if (!ready || installed || dismissed || (!prompt && !ios && !error)) return null;

  return (
    <aside className="install-prompt" aria-labelledby="install-prompt-title">
      <img className="install-prompt-icon" src="/pwa/icon-192.png" alt="" width="48" height="48" />
      <div className="install-prompt-content">
        <span className="install-prompt-eyebrow">TU ESPACIO, MÁS CERCA</span>
        <h2 id="install-prompt-title">Llevá ClearMind con vos</h2>
        <p>Instalá la app para abrir tu espacio desde la pantalla de inicio.</p>
        {instructions && (
          <div className="install-prompt-steps" role="status">
            {!iosSafari && <p>Abrí esta página en Safari para instalar ClearMind.</p>}
            <ol>
              <li>Tocá <Share size={15} aria-hidden="true" /> <strong>Compartir</strong> en Safari.</li>
              <li>Elegí <strong>Agregar a pantalla de inicio</strong>.</li>
              <li>Confirmá con <strong>Agregar</strong>.</li>
            </ol>
          </div>
        )}
        {error && <p className="install-prompt-error" role="status">{error}</p>}
        <div className="install-prompt-actions">
          {(prompt || (ios && !instructions)) && (
            <button type="button" className="cm-button primary" onClick={install} disabled={busy}>
              <Download size={16} aria-hidden="true" />
              {busy ? 'Abriendo…' : ios && !prompt ? 'Cómo instalar' : 'Instalar ClearMind'}
            </button>
          )}
          <button type="button" className="install-prompt-later" onClick={dismissInstall} disabled={busy}>
            {instructions ? 'Entendido' : 'Ahora no'}
          </button>
        </div>
      </div>
      <button type="button" className="icon-button install-prompt-close" aria-label="Posponer instalación" onClick={dismissInstall} disabled={busy}>
        <X size={18} aria-hidden="true" />
      </button>
    </aside>
  );
}
