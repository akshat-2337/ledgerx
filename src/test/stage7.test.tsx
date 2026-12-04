import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createMemoryRepository } from '../lib/repository';
import { renderApp, makeTx } from './helpers';

const openCategory = (name: RegExp) => screen.findByRole('button', { name });

describe('Stage 7: category transactions window', () => {
  it('opens from a category card and lists only that category, newest first', async () => {
    const user = userEvent.setup();
    renderApp(
      createMemoryRepository({
        transactions: [
          makeTx({ title: 'Old lunch', category: 'food', transactionDate: '2026-01-05', amountPaise: 12000 }),
          makeTx({ title: 'New dinner', category: 'food', transactionDate: '2026-02-10', amountPaise: 30000 }),
          makeTx({ title: 'Bus pass', category: 'travel', amountPaise: 90050 }),
        ],
      }),
    );

    await user.click(await openCategory(/food.*view transactions/i));
    const dialog = screen.getByRole('dialog', { name: /food transactions/i });
    const items = within(within(dialog).getByRole('list', { name: /food transactions/i })).getAllByRole('listitem');
    expect(items.map((li) => li.querySelector('.cat-tx-title')!.textContent)).toEqual(['New dinner', 'Old lunch']);
    expect(dialog).toHaveTextContent('2 transactions');
    expect(dialog).toHaveTextContent('₹420.00');
    expect(dialog).not.toHaveTextContent('Bus pass');
  });

  it('shows a friendly message when the category has no transactions', async () => {
    const user = userEvent.setup();
    renderApp(createMemoryRepository({ transactions: [makeTx({ category: 'food' })] }));

    await user.click(await openCategory(/travel.*view transactions/i));
    const dialog = screen.getByRole('dialog', { name: /travel transactions/i });
    expect(dialog).toHaveTextContent(/no travel transactions yet/i);
    expect(within(dialog).queryByRole('list')).toBeNull();
  });

  it('closes with the top-right X button and returns focus to the card', async () => {
    const user = userEvent.setup();
    renderApp();

    const opener = await openCategory(/miscellaneous.*view transactions/i);
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: /miscellaneous transactions/i });
    await user.click(within(dialog).getByRole('button', { name: /close dialog/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
