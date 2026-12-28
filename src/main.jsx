import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { StoreProvider } from './lib/store.jsx';
import { UiProvider } from './lib/ui.jsx';
import { startTableLabels } from './lib/tableLabels.js';
import { startMotion } from './lib/motion.js';
import './styles.css';
import './styles/extras.css';
import './styles/motion.css';
import './styles/theme.css';
import './styles/whatsapp.css';

// Motion starts before the first draw so the opening animations play once.
startMotion();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <UiProvider>
        <StoreProvider>
          <App />
        </StoreProvider>
      </UiProvider>
    </BrowserRouter>
  </React.StrictMode>
);

startTableLabels();
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
