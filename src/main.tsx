import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/ibm-plex-sans';
import './styles.css';
import App from './App';
import { ToastProvider } from './components/Toast';
import { createIndexedDbRepository } from './lib/idb';
import { StoreProvider } from './state/store';

const repository = createIndexedDbRepository();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToastProvider>
      <StoreProvider repository={repository}>
        <App />
      </StoreProvider>
    </ToastProvider>
  </StrictMode>,
);
