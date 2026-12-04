import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/ibm-plex-sans';
import './styles.css';
import { Root } from './Root';
import { createIndexedDbRepository } from './lib/idb';

const repository = createIndexedDbRepository();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root repository={repository} />
  </StrictMode>,
);
