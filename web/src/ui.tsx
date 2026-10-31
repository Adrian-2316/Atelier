import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, hueOf, initials } from "./api";

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.4, ["--h" as string]: hueOf(name) }} aria-hidden>
      {initials(name) || "?"}
    </span>
  );
}

type Toast = { id: number; text: string; tone: "ok" | "err"; action?: { label: string; href: string } };
const ToastCtx = createContext<(t: Omit<Toast, "id">) => void>(() => {});

export function Toasts({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const n = useRef(0);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = ++n.current;
    setList((l) => [...l.slice(-2), { ...t, id }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), t.tone === "err" ? 6000 : 3000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}>
            {t.text}
            {t.action && <a href={t.action.href}>{t.action.label}</a>}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Shows what went wrong; a plan limit gets a link to the billing page. */
export function useNotify(slug?: string) {
  const push = useContext(ToastCtx);
  return {
    ok: (text: string) => push({ text, tone: "ok" }),
    err: (e: unknown) => {
      const text = e instanceof Error ? e.message : "Something went wrong";
      const upgrade = e instanceof ApiError && e.status === 402 && slug;
      push({ text, tone: "err", action: upgrade ? { label: "See plans", href: `#/w/${slug}/billing` } : undefined });
    },
  };
}

/** Loads something and reloads it when `deps` change. `reload` refetches without a spinner. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: unknown; loading: boolean }>({ loading: true });
  const seq = useRef(0);
  const run = useCallback(() => {
    const mine = ++seq.current;
    return load().then(
      (data) => mine === seq.current && setState({ data, loading: false }),
      (error) => mine === seq.current && setState({ error, loading: false }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    setState((s) => ({ ...s, loading: true }));
    run();
  }, [run]);
  return { ...state, reload: run, set: (data: T) => setState({ data, loading: false }) };
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-mark" aria-hidden>
        <span />
        <span />
        <span />
      </div>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Meter({ used, limit, label }: { used: number; limit: number; label: string }) {
  const unlimited = limit < 0 || limit > 100000;
  const pct = unlimited ? 8 : Math.min(100, (used / limit) * 100);
  return (
    <div className="meter">
      <div className="meter-top">
        <span>{label}</span>
        <span>
          {used} {unlimited ? "· no limit" : `of ${limit}`}
        </span>
      </div>
      <div className="meter-bar">
        <span style={{ width: `${pct}%` }} className={!unlimited && used >= limit ? "full" : ""} />
      </div>
    </div>
  );
}
