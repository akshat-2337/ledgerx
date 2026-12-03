import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from './Icon';

type Kind = 'success' | 'error';
interface ToastItem {
  id: number;
  kind: Kind;
  message: string;
}
interface ToastApi {
  show(message: string, kind?: Kind): void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback<ToastApi['show']>(
    (message, kind = 'success') => {
      const id = nextId.current++;
      setItems((prev) => [...prev.slice(-2), { id, kind, message }]);
      timers.current.set(id, window.setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 3500));
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => map.forEach((t) => window.clearTimeout(t));
  }, []);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-region" role="region" aria-label="Notifications">
        <div aria-live="polite" aria-atomic="false">
          {items
            .filter((t) => t.kind === 'success')
            .map((t) => (
              <ToastView key={t.id} item={t} onClose={dismiss} />
            ))}
        </div>
        <div role="alert">
          {items
            .filter((t) => t.kind === 'error')
            .map((t) => (
              <ToastView key={t.id} item={t} onClose={dismiss} />
            ))}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

function ToastView({ item, onClose }: { item: ToastItem; onClose: (id: number) => void }) {
  return (
    <div className="toast" data-kind={item.kind}>
      <Icon name={item.kind === 'success' ? 'check' : 'alert'} size={20} />
      <span className="toast-msg">{item.message}</span>
      <button type="button" className="icon-btn toast-close" onClick={() => onClose(item.id)} aria-label="Dismiss notification">
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
