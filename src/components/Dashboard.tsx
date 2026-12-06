import { useState } from 'react';
import { BalancePanel } from './BalancePanel';
import { ConfirmDeleteDialog } from './ConfirmDeleteDialog';
import { ExportMenu } from './ExportMenu';
import { TransactionDialog } from './TransactionDialog';
import { TransactionTable } from './TransactionTable';
import { useStore } from '../state/store';
import type { Transaction } from '../types';

type DialogState = { kind: 'add' } | { kind: 'edit'; transaction: Transaction } | { kind: 'delete'; transaction: Transaction } | null;

const focusAddButton = () => document.getElementById('add-transaction');

export function Dashboard() {
  const { status, transactions } = useStore();
  const [dialog, setDialog] = useState<DialogState>(null);
  const close = () => setDialog(null);

  return (
    <div className="page">
      <h1 className="sr-only">Dashboard</h1>
      <BalancePanel />

      <section className="panel panel-enter" aria-labelledby="tx-heading">
        <div className="section-head">
          <h2 id="tx-heading" className="section-title">
            Transactions
          </h2>
          <div className="section-actions">
            <ExportMenu />
            <button
              id="add-transaction"
              type="button"
              className="btn btn-primary btn-contrast"
              disabled={status !== 'ready'}
              onClick={() => setDialog({ kind: 'add' })}
            >
              + Add transaction
            </button>
          </div>
        </div>

        {status === 'ready' && transactions.length === 0 && (
          <p className="empty">No transactions yet. Add your first one to get started.</p>
        )}
        {status === 'ready' && transactions.length > 0 && (
          <TransactionTable
            transactions={transactions}
            onEdit={(t) => setDialog({ kind: 'edit', transaction: t })}
            onDelete={(t) => setDialog({ kind: 'delete', transaction: t })}
          />
        )}
      </section>

      {dialog?.kind === 'add' && <TransactionDialog onClose={close} fallbackFocus={focusAddButton} />}
      {dialog?.kind === 'edit' && (
        <TransactionDialog transaction={dialog.transaction} onClose={close} fallbackFocus={focusAddButton} />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDeleteDialog transaction={dialog.transaction} onClose={close} fallbackFocus={focusAddButton} />
      )}
    </div>
  );
}
