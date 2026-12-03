import { render } from '@testing-library/react';
import App from '../App';
import { ToastProvider } from '../components/Toast';
import { createMemoryRepository, type Repository } from '../lib/repository';
import { StoreProvider } from '../state/store';
import { todayLocal } from '../lib/dates';
import type { Transaction } from '../types';

let seq = 0;
export function makeTx(p: Partial<Transaction> = {}): Transaction {
  seq += 1;
  return {
    id: `seed-${seq}`,
    title: `Seed ${seq}`,
    amountPaise: 10000,
    direction: 'TO',
    counterparty: 'Someone',
    category: 'food',
    transactionDate: todayLocal(),
    createdAt: new Date(2026, 0, 1, 0, 0, seq).toISOString(),
    updatedAt: new Date(2026, 0, 1, 0, 0, seq).toISOString(),
    ...p,
  };
}

export function renderApp<R extends Repository = ReturnType<typeof createMemoryRepository>>(repo: R = createMemoryRepository() as unknown as R) {
  const utils = render(
    <ToastProvider>
      <StoreProvider repository={repo}>
        <App />
      </StoreProvider>
    </ToastProvider>,
  );
  return { repo, ...utils };
}
