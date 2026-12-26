import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { CheckIcon, XIcon } from "./icons";

interface ToastItem {
  id: number;
  kind: "success" | "error";
  message: string;
}

interface ToastContextValue {
  success: (message: string) => void;
  error: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const DURATION_MS = 4500;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastItem["kind"], message: string) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev, { id, kind, message }]);
      setTimeout(() => dismiss(id), DURATION_MS);
    },
    [dismiss],
  );

  // The same object for the life of the app. Pages list it as an effect
  // dependency, so a fresh one per toast would make them load again.
  const value = useMemo<ToastContextValue>(
    () => ({
      success: (message) => push("success", message),
      error: (message) => push("error", message),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] z-50 flex flex-col items-center gap-2 md:bottom-6">
        {toasts.map((t) => (
          <div key={t.id} role={t.kind === "error" ? "alert" : "status"} className="material rise pointer-events-auto flex max-w-md items-center gap-3 rounded-[1.4rem] py-2 pr-2 pl-3.5 text-ui font-medium text-ink">
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-sheet ${t.kind === "success" ? "bg-good" : "bg-bad"}`} aria-hidden="true">
              {t.kind === "success" ? <CheckIcon className="h-3 w-3 [stroke-width:3]" /> : <XIcon className="h-2.5 w-2.5 [stroke-width:3.5]" />}
            </span>
            <p className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">{t.message}</p>
            <button type="button" onClick={() => dismiss(t.id)} className="btn-icon !h-8 !w-8" aria-label="Dismiss">
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
