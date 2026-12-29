import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register version-safe PWA service worker (never wipes IndexedDB offline queue on update)
if (typeof window !== 'undefined') {
  registerSW({
    immediate: true,
    onRegisteredSW() {
      // Service worker active for standalone install and shell caching
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
