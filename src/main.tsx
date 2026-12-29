import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register version-safe PWA service worker (never wipes IndexedDB offline queue on update)
if (typeof window !== 'undefined') {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      // Trigger an update check so installed PWAs promptly pick up fixes
      registration?.update().catch(() => {});
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
