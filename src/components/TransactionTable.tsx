import { Fragment, useId, useMemo, useState } from 'react';
import { Icon } from './Icon';
import { signedAmount, sortTransactions } from '../lib/calc';
import { formatDisplayDate } from '../lib/dates';
import { formatMoney } from '../lib/money';
import { useStore } from '../state/store';
import { categoryInfo } from '../lib/categories';
import type { Transaction } from '../types';

interface Props {
  transactions: readonly Transaction[];
  onEdit: (t: Transaction) => void;
  onDelete: (t: Transaction) => void;
}

function shortDateTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function TransactionTable({ transactions, onEdit, onDelete }: Props) {
  const baseId = useId();
  const { settings } = useStore();
  const rows = useMemo(() => sortTransactions(transactions), [transactions]);
  const [openId, setOpenId] = useState<string | null>(null);
  // A deleted row can no longer be "open"; derive instead of syncing state.
  const expandedId = rows.some((r) => r.id === openId) ? openId : null;

  return (
    <div className="table-scroll" role="region" aria-label="Transactions table" tabIndex={0}>
      <table className="tx-table">
        <colgroup>
          <col className="col-index" />
          <col className="col-title" />
          <col className="col-amount" />
          <col className="col-party" />
          <col className="col-category" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Index No.</th>
            <th scope="col">Transaction Title</th>
            <th scope="col">Transaction Amount</th>
            <th scope="col">TO/FROM</th>
            <th scope="col">Category</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t, i) => {
            const open = expandedId === t.id;
            const detailId = `${baseId}-detail-${t.id}`;
            const signed = signedAmount(t);
            const cat = categoryInfo(settings.categories, t.category);
            return (
              <Fragment key={t.id}>
                <tr className="tx-row" data-open={open} data-direction={t.direction}>
                  <td className="num">{i + 1}</td>
                  <td>
                    <button
                      type="button"
                      className="row-toggle"
                      aria-expanded={open}
                      aria-controls={open ? detailId : undefined}
                      onClick={() => setOpenId(open ? null : t.id)}
                    >
                      <span className="wrap-any">{t.title}</span>
                      <Icon name="chevron" size={18} className="chev" />
                      <span className="sr-only">{open ? ' — hide details' : ' — show details'}</span>
                    </button>
                  </td>
                  <td className={`amount ${t.direction === 'FROM' ? 'credit' : 'debit'}`}>
                    {formatMoney(signed, settings.currency, { plus: true })}
                  </td>
                  <td className="wrap-any">
                    <span className="dir-tag" data-direction={t.direction}>
                      {t.direction}
                    </span>{' '}
                    <span aria-hidden="true">·</span> {t.counterparty}
                  </td>
                  <td>
                    {cat.emoji ? (
                      <span aria-hidden="true">{cat.emoji}</span>
                    ) : (
                      <span className="cat-dot" aria-hidden="true" style={{ background: cat.color }} />
                    )}{' '}
                    {cat.label}
                  </td>
                </tr>
                {open && (
                  <tr className="tx-detail-row">
                    <td colSpan={5}>
                      <div id={detailId} className="tx-detail" role="group" aria-label={`Details for ${t.title}`}>
                        <dl className="detail-list">
                          <div>
                            <dt>Transaction date</dt>
                            <dd>{formatDisplayDate(t.transactionDate)}</dd>
                          </div>
                          <div>
                            <dt>Title</dt>
                            <dd className="wrap-any">{t.title}</dd>
                          </div>
                          <div>
                            <dt>{t.direction === 'TO' ? 'Paid to' : 'Received from'}</dt>
                            <dd className="wrap-any">{t.counterparty}</dd>
                          </div>
                          <div>
                            <dt>Direction</dt>
                            <dd>{t.direction === 'TO' ? 'TO — money spent' : 'FROM — money received'}</dd>
                          </div>
                          <div>
                            <dt>Added</dt>
                            <dd>{shortDateTime(t.createdAt)}</dd>
                          </div>
                          {t.updatedAt !== t.createdAt && (
                            <div>
                              <dt>Last edited</dt>
                              <dd>{shortDateTime(t.updatedAt)}</dd>
                            </div>
                          )}
                        </dl>
                        <div className="detail-actions">
                          <button type="button" className="btn btn-secondary" onClick={() => onEdit(t)}>
                            <Icon name="edit" size={18} />
                            Edit
                          </button>
                          <button type="button" className="btn btn-outline-danger" onClick={() => onDelete(t)}>
                            <Icon name="trash" size={18} />
                            Delete
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

