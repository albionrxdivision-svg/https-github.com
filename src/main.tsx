import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  window.location.hostname !== 'appassets.local' &&
  (window.location.protocol === 'https:' || window.location.hostname === 'localhost')
) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    // Ignore SW registration failures in embedded contexts
  });
}

createRoot(document.getElementById('root')!).render(<App />);
