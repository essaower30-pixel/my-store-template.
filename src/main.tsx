/// <reference types="vite/client" />
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { initGlobalModalScrollLock } from './utils/useGlobalModalScrollLock';
import './index.css';

// Initialize global modal scroll lock immediately on page load
initGlobalModalScrollLock();

// Global event listener to capture the beforeinstallprompt event as early as possible
if (typeof window !== 'undefined') {
  const urlParams = new URLSearchParams(window.location.search);
  const storeId = urlParams.get('store');
  const manifestEl = document.getElementById('pwa-manifest') || document.querySelector('link[rel="manifest"]');
  if (manifestEl) {
    if (storeId) {
      manifestEl.setAttribute('href', `/manifest.json?store=${encodeURIComponent(storeId)}`);
    } else {
      manifestEl.setAttribute('href', '/manifest.json');
    }
  }

  (window as any).deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    (window as any).deferredPrompt = e;
    // Dispatch a custom event to notify listeners that the prompt is ready
    window.dispatchEvent(new CustomEvent('pwa-prompt-ready', { detail: e }));
  });
}

// Intercept HTMLMediaElement.prototype.play to catch and suppress "interrupted by a new load request" abort errors globally.
const originalPlay = HTMLMediaElement.prototype.play;
HTMLMediaElement.prototype.play = function(...args: any[]) {
  const promise = originalPlay.apply(this, args);
  if (promise !== undefined) {
    promise.catch(err => {
      const errMsg = err?.message || '';
      if (
        err?.name === 'AbortError' || 
        errMsg.includes('interrupted by a new load request') || 
        errMsg.includes('The play() request was interrupted') ||
        errMsg.includes('The play() request was paused')
      ) {
        // Quietly suppress benign play interruption or paused errors
        console.log('Suppressed media play() interruption error:', errMsg);
      } else {
        console.warn('Media play() deferred or failed:', err);
      }
    });
  }
  return promise;
};

// Service Worker Management: Prevent caching development Vite modules, enable for production
if ('serviceWorker' in navigator) {
  if (import.meta.env.DEV) {
    // In development mode, proactively unregister any lingering service workers and delete caches
    // to prevent caching old Vite ESM chunks which causes duplicate React instances
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const reg of registrations) {
        reg.unregister().catch(() => {});
      }
    }).catch(() => {});

    if ('caches' in window) {
      caches.keys().then((keys) => {
        for (const key of keys) {
          caches.delete(key).catch(() => {});
        }
      }).catch(() => {});
    }
  } else {
    // In production build, register PWA service worker for offline support & auto-update
    const hadController = Boolean(navigator.serviceWorker.controller);
    const registerSW = () => {
      navigator.serviceWorker.register('/sw.js')
        .then((reg) => {
          reg.update().catch(() => {});
          // Also check for updates whenever the user brings the PWA back to the foreground
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              reg.update().catch(() => {});
            }
          });
        })
        .catch((err) => console.warn('ServiceWorker registration skipped:', err));
    };

    if (document.readyState === 'complete') {
      registerSW();
    } else {
      window.addEventListener('load', registerSW);
    }

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

