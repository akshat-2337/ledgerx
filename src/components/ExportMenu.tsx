import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon';
import { useToast } from './Toast';
import { toCsv } from '../lib/csv';
import { todayLocal } from '../lib/dates';
import { downloadBlob } from '../lib/download';
import { exportFilename } from '../lib/exportData';
import { useStore } from '../state/store';

type Format = 'csv' | 'xlsx';

export function ExportMenu() {
  const { status, transactions, settings } = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<Format | null>(null);
  const [failed, setFailed] = useState<Format | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(true);
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) close(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, close]);

  const run = async (format: Format) => {
    if (busy) return;
    setBusy(format);
    setFailed(null);
    try {
      const today = todayLocal();
      let blob: Blob;
      if (format === 'csv') {
        blob = new Blob([toCsv(transactions, settings.currency, settings.categories)], { type: 'text/csv;charset=utf-8' });
      } else {
        const { buildWorkbook } = await import('../lib/xlsx');
        const buffer = await buildWorkbook(transactions, settings, today.slice(0, 7));
        blob = new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
      }
      const filename = exportFilename(format, today);
      downloadBlob(blob, filename);
      close(true);
      toast.show(`Downloaded ${filename}.`);
    } catch (err) {
      console.error('LedgerX: export failed', err);
      setFailed(format);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="export" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="btn btn-secondary btn-contrast"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        disabled={status !== 'ready'}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="download" size={18} />
        Export
        <Icon name="chevron" size={16} className="export-chev" />
      </button>

      {open && (
        <div id={panelId} className="export-panel" role="group" aria-label="Export options">
          <button type="button" className="export-item" onClick={() => run('csv')} disabled={busy !== null}>
            <Icon name="file" />
            <span>
              <strong>{busy === 'csv' ? 'Preparing CSV…' : 'Download CSV'}</strong>
              <small>Plain text, opens anywhere</small>
            </span>
          </button>
          <button type="button" className="export-item" onClick={() => run('xlsx')} disabled={busy !== null}>
            <Icon name="table" />
            <span>
              <strong>{busy === 'xlsx' ? 'Preparing Excel file…' : 'Download Excel (.xlsx)'}</strong>
              <small>Transactions and Summary sheets</small>
            </span>
          </button>
        </div>
      )}

      {failed && (
        <div className="export-error form-error" role="alert">
          <Icon name="alert" size={18} />
          <span>The {failed === 'csv' ? 'CSV' : 'Excel'} export failed. Your data is unchanged.</span>
          <button type="button" className="btn btn-secondary export-retry" onClick={() => run(failed)}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
