// App-wide feedback: toasts, styled confirm dialogs, and the colour theme.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

const UiCtx = createContext(null);
const THEME_KEY = 'somo_theme';
let nextToastId = 1;

function readTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function UiProvider({ children }) {
  const [theme, setTheme] = useState(readTheme);
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const timers = useRef(new Map());
  const dialogRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const toast = useCallback(
    (message, kind = 'success') => {
      const text = String(message || '').trim();
      if (!text) return;
      const id = nextToastId++;
      const duration = kind === 'error' ? 5600 : 3400;
      setToasts((list) => [...list.slice(-3), { id, text, kind }]);
      timers.current.set(
        id,
        window.setTimeout(() => dismiss(id), duration)
      );
    },
    [dismiss]
  );

  const closeDialog = useCallback((answer) => {
    const current = dialogRef.current;
    dialogRef.current = null;
    setDialog(null);
    if (current?.resolve) current.resolve(answer);
  }, []);

  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => {
        const entry = {
          title: 'Are you sure?',
          body: '',
          confirmLabel: 'Confirm',
          cancelLabel: 'Cancel',
          danger: false,
          ...(typeof options === 'string' ? { body: options } : options),
          resolve,
        };
        if (dialogRef.current?.resolve) dialogRef.current.resolve(false);
        dialogRef.current = entry;
        setDialog(entry);
      }),
    []
  );

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) window.clearTimeout(timer);
      timers.current.clear();
    },
    []
  );

  const value = useMemo(
    () => ({
      theme,
      setTheme,
      toggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
      toast,
      dismissToast: dismiss,
      confirm,
    }),
    [theme, toast, dismiss, confirm]
  );

  return (
    <UiCtx.Provider value={value}>
      {children}
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            <span className="toast-dot" aria-hidden="true" />
            <span className="toast-text">{t.text}</span>
            <button
              type="button"
              className="toast-x"
              aria-label="Dismiss message"
              onClick={() => dismiss(t.id)}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      {dialog && <ConfirmDialog dialog={dialog} onClose={closeDialog} />}
    </UiCtx.Provider>
  );
}

function ConfirmDialog({ dialog, onClose }) {
  const titleId = useId();
  const bodyId = useId();
  const confirmRef = useRef(null);
  const cancelRef = useRef(null);
  const restoreTo = useRef(null);

  useEffect(() => {
    restoreTo.current = document.activeElement;
    (dialog.danger ? cancelRef.current : confirmRef.current)?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose(false);
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [cancelRef.current, confirmRef.current].filter(Boolean);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (restoreTo.current?.focus) restoreTo.current.focus();
    };
  }, [dialog.danger, onClose]);

  return (
    <div
      className="confirm-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}
    >
      <div
        className="confirm-card"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={dialog.body ? bodyId : undefined}
      >
        <span className={`confirm-icon ${dialog.danger ? 'danger' : ''}`} aria-hidden="true">
          {dialog.danger ? '!' : '?'}
        </span>
        <h3 id={titleId}>{dialog.title}</h3>
        {dialog.body && <p id={bodyId}>{dialog.body}</p>}
        <div className="confirm-actions">
          <button
            type="button"
            className="btn"
            ref={cancelRef}
            onClick={() => onClose(false)}
          >
            {dialog.cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${dialog.danger ? 'btn-danger-solid' : 'btn-ink'}`}
            ref={confirmRef}
            onClick={() => onClose(true)}
          >
            {dialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useUi() {
  const ctx = useContext(UiCtx);
  if (!ctx) throw new Error('useUi must be used inside UiProvider');
  return ctx;
}

export function useToast() {
  return useUi().toast;
}

export function useConfirm() {
  return useUi().confirm;
}

export function ThemeToggle({ className = '' }) {
  const { theme, toggleTheme } = useUi();
  const dark = theme === 'dark';
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button
      type="button"
      className={`theme-toggle ${className}`.trim()}
      onClick={toggleTheme}
      aria-label={label}
      title={label}
    >
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
    </button>
  );
}
