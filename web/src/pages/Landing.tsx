// The public front page. It must stay light: no account or chain code here.
import { useState } from "react";
import { LangSwitch, Logo } from "../Logo";
import { locale, t } from "../i18n";
import { parseUsdc, soles, toCents } from "../format";
import { useRate } from "../rate";

const steps = () => [
  [t("Te llega un link", "You get a link"), t("El organizador de un evento te manda el link de tu premio.", "An event organizer sends you the link to your prize.")],
  [t("Lo reclamas con tu huella", "Claim it with your fingerprint"), t("Sin descargar nada y sin contraseñas. Tu premio queda guardado en tu cuenta.", "Nothing to download, no passwords. Your prize is saved in your account.")],
  [t("Eliges una bodega", "Pick a corner shop"), t("Ves cuántos soles te paga cada una antes de decidir.", "See how many soles each one pays before you decide.")],
  [t("Cobras y confirmas", "Get paid and confirm"), t("Te paga por Yape, Plin, la app de tu banco o en efectivo. Recién cuando confirmas, la bodega recibe los dólares.", "Paid by Yape, Plin, your bank app or cash. The shop only gets the dollars once you confirm.")],
];

const roles = () => [
  { tone: "pink", title: t("Gané un premio", "I won a prize"), text: t("Abre el link que te enviaron. Si ya lo reclamaste, entra y cámbialo por soles.", "Open the link you were sent. Already claimed it? Sign in and swap it for soles."), href: "#/premio", cta: t("Cobrar en soles", "Get my soles") },
  { tone: "blue", title: t("Tengo una bodega", "I run a shop"), text: t("Recibe clientes nuevos: pagas soles y te quedas con dólares digitales, al precio que tú pones.", "Get new customers: you pay soles and keep digital dollars, at the price you set."), href: "#/bodega", cta: t("Sumar mi bodega", "Add my shop") },
  { tone: "ink", title: t("Organizo un evento", "I run an event"), text: t("Paga todos los premios de una vez y manda un link a cada ganador.", "Fund every prize at once and send each winner a link."), href: "#/organizador", cta: t("Repartir premios", "Hand out prizes") },
];

const faq = () => [
  [t("¿Qué es un dólar digital?", "What is a digital dollar?"), t("Es un dólar que vive en internet y se envía como un mensaje. Aterriza usa USDC sobre la red Stellar.", "A dollar that lives on the internet and is sent like a message. Aterriza uses USDC on the Stellar network.")],
  [t("¿Necesito saber de criptomonedas?", "Do I need to know about crypto?"), t("No. Entras con tu huella o tu rostro, y ves todo en dólares y soles.", "No. You sign in with your fingerprint or face and see everything in dollars and soles.")],
  [t("¿Y si la bodega no me paga?", "What if the shop doesn't pay?"), t("Tus dólares quedan retenidos. Si la bodega no paga a tiempo, pides que vuelvan a ti. Si dice que pagó y no te llegó, el organizador revisa el caso.", "Your dollars stay on hold. If the shop doesn't pay in time, you take them back. If it says it paid and nothing arrived, the organizer reviews the case.")],
  [t("¿Me piden mis documentos?", "Do you ask for my ID?"), t("No para montos pequeños. Para vender más, el organizador te inscribe una vez y luego confirmas que estás en la lista sin decir quién eres.", "Not for small amounts. To sell more, the organizer registers you once, and you then prove you are on the list without saying who you are.")],
  [t("¿Es dinero de verdad?", "Is this real money?"), t("Todavía no. Esta es una versión de prueba: nada de lo que ves tiene valor real.", "Not yet. This is a test version: nothing you see has real value.")],
];

function Calculator() {
  const rate = useRate();
  const [text, setText] = useState("20");
  let amount: bigint | null = null;
  try {
    amount = parseUsdc(text);
  } catch {
    amount = null;
  }

  return (
    <div className="calc">
      <label>
        {t("Tengo", "I have")}
        <span className="money">
          <b>US$</b>
          <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} aria-label={t("Dólares", "Dollars")} />
        </span>
      </label>
      <div className="calc-out">
        <span>{t("Son aproximadamente", "That is about")}</span>
        <strong>{rate && amount !== null ? soles(toCents(amount, rate.cents)) : "S/ —"}</strong>
      </div>
      <p className="hint">
        {rate ? (
          <>
            {t("Referencia del", "Reference for")} {new Date(rate.date).toLocaleDateString(locale(), { day: "numeric", month: "long", timeZone: "UTC" })}: {t("1 dólar", "1 dollar")} = {soles(rate.cents)}.{" "}
            {t("Cada bodega pone su precio. Datos de", "Each shop sets its price. Data by")}{" "}
            <a href={rate.source.url} target="_blank" rel="noreferrer">{rate.source.name}</a>.
          </>
        ) : (
          t("Cargando el tipo de cambio de hoy…", "Loading today's exchange rate…")
        )}
      </p>
    </div>
  );
}

export default function Landing() {
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });

  return (
    <div className="landing">
      <header className="top">
        <Logo />
        <nav>
          <button className="link" onClick={() => go("como")}>{t("Cómo funciona", "How it works")}</button>
          <button className="link" onClick={() => go("preguntas")}>{t("Preguntas", "Questions")}</button>
          <a href="#/premio" className="pill">{t("Entrar", "Sign in")}</a>
          <LangSwitch />
        </nav>
      </header>

      <section className="hero">
        <svg className="shape a" viewBox="0 0 200 140" aria-hidden="true"><path d="M20 30 120 8l68 44-14 66-112 16L8 86z" /></svg>
        <svg className="shape b" viewBox="0 0 220 110" aria-hidden="true"><rect x="8" y="8" width="204" height="94" rx="22" /></svg>
        <h1>{t("Tu premio", "Your prize")}<br />{t("aterriza en soles", "lands in soles")}</h1>
        <p>{t("Ganaste un premio en un evento. Reclámalo con tu huella y cóbralo en la bodega de tu barrio, por Yape, Plin o en efectivo.", "You won a prize at an event. Claim it with your fingerprint and cash it at your corner shop, by Yape, Plin or in cash.")}</p>
        <div className="actions">
          <a className="cta" href="#/premio"><i>↘</i> {t("Cobrar mi premio", "Cash my prize")}</a>
          <button className="link" onClick={() => go("como")}>{t("Ver cómo funciona", "See how it works")}</button>
        </div>
      </section>

      <section className="band">
        <h2>{t("¿Cuánto es en soles?", "How much in soles?")}</h2>
        <Calculator />
      </section>

      <section id="como" className="how">
        <h2>{t("Cuatro pasos", "Four steps")}</h2>
        <ol>
          {steps().map(([title, text], i) => (
            <li key={title}>
              <span className="num">0{i + 1}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="roles">
        {roles().map((r) => (
          <a key={r.href} href={r.href} className={`role ${r.tone}`}>
            <h3>{r.title}</h3>
            <p>{r.text}</p>
            <span className="cta"><i>↘</i> {r.cta}</span>
          </a>
        ))}
      </section>

      <section id="preguntas" className="faq">
        <h2>{t("Preguntas", "Questions")}</h2>
        {faq().map(([q, a]) => (
          <details key={q}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>

      <footer className="end">
        <div className="wordmark">aterriza</div>
        <p>{t("Versión de prueba: no es dinero real. Hecho en Lima para Stellar Hacks: Full Orbit.", "Test version: not real money. Made in Lima for Stellar Hacks: Full Orbit.")}</p>
        <a href="https://github.com/Gabrululu/Aterriza" target="_blank" rel="noreferrer">{t("Código abierto", "Open source")}</a>
      </footer>
    </div>
  );
}
