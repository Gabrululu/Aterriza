import { useCallback, useEffect, useRef, useState } from "react";
import { friendly } from "./errors";
import { t } from "./i18n";
import { Session, createPasskey, signOut, usePasskey, useWallet } from "./session";
import { wallets } from "./wallets";
import { short } from "./market";

export interface Actions {
  busy: string | null;
  error: { message: string; detail?: string } | null;
  success: string | null;
  run(label: string, work: () => Promise<unknown>, success?: string): Promise<void>;
  clear(): void;
}

/** One action at a time: what it is doing, then how it ended. */
export function useAction(): Actions {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<Actions["error"]>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const clear = useCallback(() => {
    setError(null);
    setSuccess(null);
  }, []);
  const run = useCallback(async (label: string, work: () => Promise<unknown>, done?: string) => {
    window.clearTimeout(timer.current);
    setError(null);
    setSuccess(null);
    setBusy(label);
    try {
      await work();
      if (done) {
        setSuccess(done);
        timer.current = window.setTimeout(() => setSuccess(null), 5000);
      }
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }, []);
  return { busy, error, success, run, clear };
}

/** Always visible at the bottom of the screen, wherever the button was. */
export function Feedback({ action }: { action: Actions }) {
  const { busy, error, success, clear } = action;
  return (
    <div className="toasts" aria-live="polite">
      {busy && (
        <div className="toast">
          <span className="spinner" /> <span>{busy}</span>
        </div>
      )}
      {error && (
        <div className="toast bad" role="alert">
          <div>
            {error.message}
            {error.detail && (
              <details>
                <summary>{t("Ver detalle", "Show detail")}</summary>
                <small>{error.detail}</small>
              </details>
            )}
          </div>
          <button className="close" onClick={clear} aria-label={t("Cerrar", "Close")}>×</button>
        </div>
      )}
      {success && <div className="toast good">✓ {success}</div>}
    </div>
  );
}

export function Card({ title, step, tone, children }: {
  title?: string;
  step?: string;
  tone?: "ink" | "pink" | "blue";
  children: React.ReactNode;
}) {
  return (
    <section className={`card ${tone ?? ""}`}>
      {step && <span className="step">{step}</span>}
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

export function Copy({ text, label, className }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className ?? "ghost"}
      onClick={() =>
        navigator.clipboard.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        })
      }
    >
      {copied ? t("¡Copiado!", "Copied!") : label}
    </button>
  );
}

export function SignIn({ title, lead, name, onSession }: {
  title: string;
  lead: string;
  name: string;
  onSession(s: Session): void;
}) {
  const action = useAction();
  const enter = (label: string, work: () => Promise<Session>) =>
    action.run(label, async () => onSession(await work()));
  const off = action.busy !== null;

  return (
    <>
      <h1 className="page-title">{title}</h1>
      <p className="page-lead">{lead}</p>
      <Card>
        <button className="primary" disabled={off} onClick={() => enter(t("Creando tu cuenta…", "Creating your account…"), () => createPasskey(name))}>
          {t("Crear mi cuenta", "Create my account")} <span aria-hidden>↘</span>
        </button>
        <button className="ghost" disabled={off} onClick={() => enter(t("Buscando tu cuenta…", "Finding your account…"), usePasskey)}>
          {t("Ya tengo cuenta", "I already have an account")}
        </button>
        <p className="hint">{t("Usas tu huella, tu rostro o el PIN de tu equipo. No hay contraseñas que recordar.", "You use your fingerprint, face or device PIN. No passwords to remember.")}</p>
        <details>
          <summary>{t("Ya uso una billetera cripto", "I already use a crypto wallet")}</summary>
          {wallets.map((w) => (
            <button key={w.id} className="ghost" disabled={off} onClick={() => enter(`${t("Conectando", "Connecting")} ${w.name}…`, () => useWallet(w.id))}>
              {w.name}
            </button>
          ))}
          <p className="hint">{t("Debe estar en modo de prueba (testnet) y tener saldo XLM para sus cobros de red.", "It must be on testnet and hold XLM to pay network fees.")}</p>
        </details>
      </Card>
      <Feedback action={action} />
    </>
  );
}

export function Account({ session, onExit }: { session: Session; onExit(): void }) {
  const kind = session.kind === "passkey" ? t("Tu cuenta", "Your account") : wallets.find((w) => w.id === session.kind)?.name;
  return (
    <p className="account">
      <span className="dot" /> {kind} <span title={session.address}>{short(session.address)}</span>
      <Copy text={session.address} label={t("copiar", "copy")} className="link" />
      <button className="link" onClick={() => signOut().then(onExit)}>{t("salir", "sign out")}</button>
    </p>
  );
}

/** Where someone is in a short journey; `at` is the current step, from 0. */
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
