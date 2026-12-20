import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register the PWA Service Worker so tournament scoring & views stay available offline
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        // Periodically check for updated builds in the background
        window.setInterval(() => {
          void registration.update().catch(() => {});
        }, 60 * 60 * 1000);
      }
    },
    onRegisterError() {
      // Non-fatal: app continues normally with localStorage offline sync fallback
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
