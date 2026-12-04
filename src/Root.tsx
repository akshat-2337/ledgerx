import App from './App';
import { Landing } from './components/landing/Landing';
import { ToastProvider } from './components/Toast';
import type { Repository } from './lib/repository';
import { usePageMeta, useRoute } from './lib/route';
import { StoreProvider } from './state/store';

/** Picks the page for the current URL. The store only opens once the user enters the tracker. */
export function Root({ repository }: { repository: Repository }) {
  const route = useRoute();
  usePageMeta(route === 'app' ? 'LedgerX' : 'LedgerX — Know where your money actually goes');

  if (route === 'landing') return <Landing />;

  return (
    <ToastProvider>
      <StoreProvider repository={repository}>
        <App />
      </StoreProvider>
    </ToastProvider>
  );
}
