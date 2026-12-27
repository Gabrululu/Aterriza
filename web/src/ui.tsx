import { useCallback, useState } from "react";
import { Session, createPasskey, signOut, usePasskey, useWallet } from "./session";
import { wallets } from "./wallets";
import { short } from "./market";

export interface Actions {
  busy: string | null;
  error: string | null;
  run(label: string, work: () => Promise<unknown>): Promise<void>;
}

/** One action at a time, with its error shown in place. */
export function useAction(): Actions {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (label: string, work: () => Promise<unknown>) => {
    setError(null);
    setBusy(label);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo salió mal. Intenta otra vez.");
    } finally {
      setBusy(null);
    }
  }, []);
  return { busy, error, run };
}

export function Feedback({ action }: { action: Actions }) {
  return (
    <>
      {action.busy && <p className="hint">{action.busy}</p>}
      {action.error && <p className="error">{action.error}</p>}
    </>
  );
}

export function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="card">
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

export function SignIn({ name, onSession }: { name: string; onSession(s: Session): void }) {
  const action = useAction();
  const enter = (label: string, work: () => Promise<Session>) =>
    action.run(label, async () => onSession(await work()));
  const off = action.busy !== null;

  return (
    <Card title="Entra a Aterriza">
      <p className="lead">Con tu huella o rostro. Sin instalar nada ni pagar comisiones de red.</p>
      <button className="primary" disabled={off} onClick={() => enter("Creando tu llave…", () => createPasskey(name))}>
        Crear mi cuenta
      </button>
      <button disabled={off} onClick={() => enter("Buscando tu llave…", usePasskey)}>
        Ya tengo cuenta
      </button>
      <details>
        <summary>Usar una wallet que ya tengo</summary>
        {wallets.map((w) => (
          <button key={w.id} disabled={off} onClick={() => enter(`Conectando ${w.name}…`, () => useWallet(w.id))}>
            {w.name}
          </button>
        ))}
        <p className="hint">La wallet debe estar en testnet y tener XLM para las comisiones.</p>
      </details>
      <Feedback action={action} />
    </Card>
  );
}

export function Account({ session, onExit }: { session: Session; onExit(): void }) {
  const kind = session.kind === "passkey" ? "Huella o rostro" : wallets.find((w) => w.id === session.kind)?.name;
  return (
    <p className="account">
      {kind} · <code title={session.address}>{short(session.address)}</code>{" "}
      <button className="link" onClick={() => navigator.clipboard.writeText(session.address)}>copiar</button>
      <button className="link" onClick={() => signOut().then(onExit)}>salir</button>
    </p>
  );
}
