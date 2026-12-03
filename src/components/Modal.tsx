import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

interface Props {
  title: string;
  onClose: () => void;
  /** Receives `close`, which plays the exit animation and then calls onClose (ignores `busy`). */
  children: ReactNode | ((close: () => void) => ReactNode);
  /** While true the dialog cannot be dismissed (e.g. a save is in flight). */
  busy?: boolean;
  role?: 'dialog' | 'alertdialog';
  /** Where focus lands if the opener no longer exists/is hidden when the dialog closes. */
  fallbackFocus?: () => HTMLElement | null;
  /** Dismiss on backdrop click. Off for forms so a stray click cannot discard typing. */
  closeOnBackdrop?: boolean;
  size?: 'sm' | 'md';
}

const EXIT_MS = 160;

/**
 * Native <dialog>: the browser provides the focus trap, inert background and Escape handling.
 * We add exit animation, focus restoration and a busy lock.
 */
export function Modal({
  title,
  onClose,
  children,
  busy = false,
  role = 'dialog',
  fallbackFocus,
  closeOnBackdrop = false,
  size = 'md',
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [closing, setClosing] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const fallbackRef = useRef(fallbackFocus);
  fallbackRef.current = fallbackFocus;
  const closeTimer = useRef<number | undefined>(undefined);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    // showModal() focuses the first control (the close button); prefer the dialog's own primary target.
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      window.clearTimeout(closeTimer.current);
      if (dialog.open) dialog.close();
      // An opener inside an inert region (e.g. a closed mobile drawer) cannot take focus either.
      const target = opener.current?.isConnected && !opener.current.closest('[inert]') ? opener.current : null;
      // Hidden openers (e.g. inside a closed mobile drawer) cannot take focus; fall back.
      queueMicrotask(() => {
        target?.focus();
        if (document.activeElement === document.body || document.activeElement === null) {
          fallbackRef.current?.()?.focus();
        }
      });
    };
  }, []);

  const animateClose = useCallback(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose();
      return;
    }
    setClosing(true);
    closeTimer.current = window.setTimeout(onClose, EXIT_MS);
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (!busyRef.current) animateClose();
  }, [animateClose]);

  useEffect(() => {
    const dialog = ref.current!;
    const onCancel = (e: Event) => {
      e.preventDefault(); // we drive closing so the exit animation can play
      requestClose();
    };
    dialog.addEventListener('cancel', onCancel);
    return () => dialog.removeEventListener('cancel', onCancel);
  }, [requestClose]);

  return (
    <dialog
      ref={ref}
      className="modal"
      data-size={size}
      data-closing={closing}
      role={role}
      aria-labelledby={titleId}
      onMouseDown={(e) => {
        if (closeOnBackdrop && e.target === ref.current) requestClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-head">
          <h2 id={titleId} className="modal-title">
            {title}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={requestClose}
            disabled={busy}
            aria-label="Close dialog"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="modal-body">{typeof children === 'function' ? children(animateClose) : children}</div>
      </div>
    </dialog>
  );
}

