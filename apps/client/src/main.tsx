import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadLang } from './lib/i18n';
import './fonts';
import './styles.css';
import './tata.css';
import './ceria.css';
import './pengaturan.css';
import './fitur.css';
import './rupa.css';

// Kamus dulu, baru aplikasinya: sebagian teks disusun sekali saat modulnya dimuat.
void loadLang().catch(() => undefined).then(async () => {
  const [{ App }, { flush }] = await Promise.all([import('./App'), import('./lib/store')]);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  window.addEventListener('pagehide', flush);
  window.addEventListener('beforeunload', flush);
});

// PWA offline hanya untuk versi web (http/https), bukan file:// (Electron) atau WebView Capacitor.
if ('serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.startsWith('localhost') && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}
