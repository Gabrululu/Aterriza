// The pilot's own small pieces, on the same styles as the testnet app.
import { useCallback, useEffect, useState } from "react";
import { Problem, explain } from "./errors";
import { tr } from "./lang";

export type Run = (label: string, action: () => Promise<void>) => Promise<void>;

export function useRun() {
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const clear = useCallback(() => setProblem(null), []);
  const run = useCallback<Run>(async (label, action) => {
    setBusy(label);
    setProblem(null);
    try {
      await action();
    } catch (e) {
      console.error(e);
      setProblem(explain(e));
    } finally {
      setBusy("");
    }
  }, []);
  return { busy, problem, run, clear };
}

/** What happened and what to do; the technical text is one tap away. */
export function ProblemText({ problem }: { problem: Problem }) {
  return (
    <div className="problem">
      <strong>{problem.title}</strong>
      <span>{problem.hint}</span>
      <span className="errcode">{tr("Código", "Código", "Code")} {problem.code}</span>
      {problem.detail && (
        <details>
          <summary>{tr("Ver detalle técnico", "Ver detalhe técnico", "Show technical detail")}</summary>
          <small>{problem.detail}</small>
        </details>
      )}
    </div>
  );
}

export function Toasts({ busy, problem, clear }: { busy: string; problem: Problem | null; clear(): void }) {
  return (
    <div className="toasts" aria-live="polite">
      {busy && (
        <div className="toast">
          <span className="spinner" /> <span>{busy}</span>
        </div>
      )}
      {problem && (
        <div className="toast bad" role="alert">
          <ProblemText problem={problem} />
          <button className="close" onClick={clear} aria-label={tr("Cerrar", "Fechar", "Close")}>×</button>
        </div>
      )}
    </div>
  );
}

export function Card({ title, tone, children }: { title?: string; tone?: "ink" | "pink" | "blue" | "lime"; children: React.ReactNode }) {
  return (
    <section className={`card ${tone ?? ""}`}>
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

export function Steps({ labels, at }: { labels: string[]; at: number }) {
  return (
    <ol className="steps">
      {labels.map((label, i) => (
        <li key={label} className={i < at ? "done" : i === at ? "now" : ""}>
          <span>{i < at ? "✓" : i + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

/** A vertical list of what is happening during the cash-out. */
export function Timeline({ labels, at }: { labels: string[]; at: number }) {
  return (
    <ol className="timeline">
      {labels.map((label, i) => (
        <li key={label} className={i < at ? "done" : i === at ? "now" : ""}>
          <span>{i < at ? "✓" : i === at ? <i className="spinner dark" /> : i + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

export function Copy({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"" | "ok" | "no">("");
  useEffect(() => {
    if (!state) return;
    const timer = setTimeout(() => setState(""), 2500);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <button
      type="button"
      className="chip"
      onClick={() => navigator.clipboard.writeText(text).then(() => setState("ok"), () => setState("no"))}
    >
      {state === "ok" ? tr("¡Copiado!", "Copiado!", "Copied!") : state === "no" ? tr("No se pudo copiar", "Não foi possível copiar", "Couldn't copy") : label}
    </button>
  );
}

export function Logo() {
  return (
    <a href="#/" className="logo" aria-label="Aterriza">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M3 14a13 11 0 0 1 26 0c-3-2.500-6-2.500-8.700 0-2.800-2.500-5.800-2.500-8.600 0-2.700-2.500-5.700-2.500-8.700 0z" />
        <path d="M3.500 14.500 14 24M28.500 14.500 18 24M16 13v10" fill="none" stroke="currentColor" strokeWidth="1.600" />
        <rect x="11" y="23" width="10" height="7" rx="1.500" />
      </svg>
      <span>aterriza</span>
    </a>
  );
}
