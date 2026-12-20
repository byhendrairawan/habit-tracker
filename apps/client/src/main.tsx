import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { flush } from './lib/store';
import '@fontsource-variable/inter/wght.css';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

window.addEventListener('pagehide', flush);
window.addEventListener('beforeunload', flush);

// PWA offline hanya untuk versi web (http/https), bukan file:// (Electron) atau WebView Capacitor.
if ('serviceWorker' in navigator && location.protocol === 'https:' && !location.hostname.startsWith('localhost') && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => undefined);
}
