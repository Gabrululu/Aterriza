// The public front page. It must stay light: no account or chain code here.
import { useEffect, useState } from "react";
import { CODES, COUNTRIES, getCountry, useCountry } from "../country";
import { methodList } from "../payments";
import { CountrySelect, Logo, PrefsMenu } from "../Logo";
import { locale, moneyWord, t } from "../i18n";
import { money, parseUsdc, toCents } from "../format";
import { useRate } from "../rate";

// Each step: who acts, what happens, one line of detail.
const steps = () => [
  [t("El organizador", "The organizer"), t("Te manda un link", "Sends you a link"), t("Ya apartó el dinero de tu premio.", "Your prize money is already set aside.")],
  [t("Tú", "You"), t("Lo reclamas con tu huella", "Claim it with your fingerprint"), t("Sin descargar nada y sin contraseñas.", "Nothing to download, no passwords.")],
  [t("Tú", "You"), t("Eliges una bodega", "Pick a corner shop"), t(`Ves cuántos ${moneyWord()} te paga cada una.`, `You see how many ${moneyWord()} each one pays.`)],
  [t("La bodega y tú", "The shop and you"), t("Te paga y confirmas", "It pays, you confirm"), t(`Por ${methodList(getCountry())}, transferencia o efectivo.`, `By ${methodList(getCountry())}, bank transfer or cash.`)],
];

const safety = () => [
  [t("Tu dinero espera", "Your money waits"), t("La bodega recibe los dólares cuando confirmas que te pagó. Si no están de acuerdo, lo revisa el organizador.", "The shop gets the dollars when you confirm it paid. If you disagree, the organizer reviews it.")],
  [t("Si no cumple, vuelve", "No payment, money back"), t("Si la bodega no paga a tiempo, pides que los dólares regresen a ti.", "If the shop doesn't pay in time, you take your dollars back.")],
  [t("Tus datos, privados", "Your details stay private"), t("Tu número o cuenta solo los puede leer la bodega que eliges.", "Only the shop you pick can read your number or account.")],
];

const roles = () => [
  { tone: "pink", title: t("Gané un premio", "I won a prize"), text: t(`Abre el link que te enviaron. Si ya lo reclamaste, entra y cámbialo por ${moneyWord()}.`, `Open the link you were sent. Already claimed it? Sign in and swap it for ${moneyWord()}.`), href: "#/premio", cta: t(`Cobrar en ${moneyWord()}`, `Get my ${moneyWord()}`) },
  { tone: "blue", title: t("Tengo una bodega", "I run a shop"), text: t(`Recibe clientes nuevos: pagas ${moneyWord()} y te quedas con dólares digitales, al precio que tú pones.`, `Get new customers: you pay ${moneyWord()} and keep digital dollars, at the price you set.`), href: "#/bodega", cta: t("Sumar mi bodega", "Add my shop") },
  { tone: "ink", title: t("Organizo un evento", "I run an event"), text: t("Paga todos los premios de una vez y manda un link a cada ganador.", "Fund every prize at once and send each winner a link."), href: "#/organizador", cta: t("Repartir premios", "Hand out prizes") },
];

const faq = () => [
  [t("¿En qué países funciona?", "Which countries does it work in?"), t("El piloto es en Perú. En esta versión de prueba puedes elegir otros países de Latinoamérica con su moneda y sus formas de pago; en cada uno hacen falta bodegas inscritas.", "The pilot is in Peru. In this test version you can pick other Latin American countries with their currency and payment methods; each one needs shops to sign up.")],
  [t("¿Qué es un dólar digital?", "What is a digital dollar?"), t("Es un dólar que vive en internet y se envía como un mensaje. Aterriza usa USDC sobre la red Stellar.", "A dollar that lives on the internet and is sent like a message. Aterriza uses USDC on the Stellar network.")],
  [t("¿Necesito saber de criptomonedas?", "Do I need to know about crypto?"), t("No. Entras con tu huella o tu rostro, y ves todo en dólares y en tu moneda.", "No. You sign in with your fingerprint or face and see everything in dollars and your currency.")],
  [t("¿Y si la bodega no me paga?", "What if the shop doesn't pay?"), t("Tus dólares quedan retenidos. Si la bodega no paga a tiempo, pides que vuelvan a ti. Si dice que pagó y no te llegó, el organizador revisa el caso.", "Your dollars stay on hold. If the shop doesn't pay in time, you take them back. If it says it paid and nothing arrived, the organizer reviews the case.")],
  [t("¿Me piden mis documentos?", "Do you ask for my ID?"), t("No para montos pequeños. Para vender más, el organizador te inscribe una vez y luego confirmas que estás en la lista sin decir quién eres.", "Not for small amounts. To sell more, the organizer registers you once, and you then prove you are on the list without saying who you are.")],
  [t("¿Es dinero de verdad?", "Is this real money?"), t("Todavía no. Esta es una versión de prueba: nada de lo que ves tiene valor real.", "Not yet. This is a test version: nothing you see has real value.")],
];

/** The currency word in the headline, changing every couple of seconds. */
function Currency() {
  const country = useCountry();
  // The chosen country first, then every other currency word once.
  const words = [...new Set([country, ...CODES].map((c) => moneyWord(c)))];
  const [at, setAt] = useState(0);
  useEffect(() => {
    setAt(0);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setAt((i) => i + 1), 2200);
    return () => window.clearInterval(timer);
  }, [country]);
  const word = words[at % words.length];
  return (
    <span key={word} className="swap">
      {word}
    </span>
  );
}

function Calculator() {
  const country = useCountry();
  const rate = useRate(country);
  const [text, setText] = useState("20");
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setLate(true), 12_000);
    return () => window.clearTimeout(timer);
  }, []);
  let amount: bigint | null = null;
  try {
    amount = parseUsdc(text);
  } catch {
    amount = null;
  }

  return (
    <div className="calc">
      <p className="calc-head">
        <span>{t("Un ejemplo", "An example")}</span>
        <CountrySelect />
      </p>
      <label>
        {t("Ganaste", "You won")}
        <span className="money">
          <b>US$</b>
          <input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} aria-label={t("Dólares", "Dollars")} />
        </span>
      </label>
      <p className="calc-arrow">
        <i aria-hidden="true">↓</i> {t("lo cambias en la bodega de tu barrio", "you swap it at your corner shop")}
      </p>
      <div className="calc-out">
        <span>{t("Recibes aproximadamente", "You get about")}</span>
        <strong>{rate && amount !== null ? money(toCents(amount, rate.cents)) : `${COUNTRIES[country].symbol} —`}</strong>
        {amount === null && text.trim() !== "" && <span className="why">{t("Escribe solo números, por ejemplo 20.", "Type numbers only, for example 20.")}</span>}
        <span>
          {t("por", "by")} {methodList(country)} {t("o en efectivo", "or in cash")}
        </span>
      </div>
      <p className="hint">
        {rate ? (
          <>
            {t("Referencia del", "Reference for")} {new Date(rate.date).toLocaleDateString(locale(), { day: "numeric", month: "long", timeZone: "UTC" })}: {t("1 dólar", "1 dollar")} = {money(rate.cents)}.{" "}
            {t("Cada bodega pone su precio. Datos de", "Each shop sets its price. Data by")}{" "}
            <a href={rate.source.url} target="_blank" rel="noreferrer">{rate.source.name}</a>.
          </>
        ) : (
          late
            ? t("No pudimos cargar el tipo de cambio (código N-04). Actualiza la página; cada bodega te muestra su precio dentro de la app.", "We could not load the exchange rate (code N-04). Reload the page; each shop shows its price inside the app.")
            : t("Cargando el tipo de cambio de hoy…", "Loading today's exchange rate…")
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
          <PrefsMenu />
          <a href="#/premio" className="pill">{t("Entrar", "Sign in")}</a>
        </nav>
      </header>

      <section className="hero">
        <svg className="shape a" viewBox="0 0 200 140" aria-hidden="true"><path d="M20 30 120 8l68 44-14 66-112 16L8 86z" /></svg>
        <div className="pitch">
          <h1 aria-label={t(`Tu premio aterriza en ${moneyWord()}`, `Your prize lands in ${moneyWord()}`)}>
            {t("Tu premio", "Your prize")}<br />{t("aterriza en", "lands in")}<br /><Currency />
          </h1>
          <p>{t("¿Ganaste en un evento? Cambia tu premio por dinero en la bodega de tu barrio. Solo necesitas tu celular.", "Won something at an event? Turn your prize into money at your corner shop. All you need is your phone.")}</p>
          <div className="actions">
            <a className="pill big" href="#/premio">{t("Cobrar mi premio", "Cash my prize")} ↘</a>
            <button className="link" onClick={() => go("como")}>{t("Ver cómo funciona", "See how it works")}</button>
          </div>
          <p className="other">
            {t("¿Tienes una bodega u organizas un evento?", "Run a shop or an event?")}{" "}
            <button className="link" onClick={() => go("quien")}>{t("Empieza aquí", "Start here")}</button>
          </p>
        </div>
        <Calculator />
      </section>

      <section id="como" className="how">
        <h2>{t("Cómo funciona", "How it works")}</h2>
        <ol>
          {steps().map(([who, title, text], i) => (
            <li key={title}>
              <span className="num">{i + 1}</span>
              <span className="who">{who}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section id="quien" className="roles-wrap">
        <h2>{t("¿Quién eres?", "Who are you?")}</h2>
        <div className="roles">
          {roles().map((r) => (
            <a key={r.href} href={r.href} className={`role ${r.tone}`}>
              <h3>{r.title}</h3>
              <p>{r.text}</p>
              <span className="cta"><i>↘</i> {r.cta}</span>
            </a>
          ))}
        </div>
      </section>

      <section className="safe">
        <h2>{t("Por qué es seguro", "Why it is safe")}</h2>
        <ul>
          {safety().map(([title, text]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="preguntas" className="faq">
        <h2>{t("Preguntas", "Questions")}</h2>
        <div>
          {faq().map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer className="end">
        <div className="wordmark">aterriza</div>
        <p>{t("Construido en Testnet. Hecho en Perú.", "Built on Testnet. Made in Peru.")}</p>
        <nav className="end-links">
          <a href="#/terminos">{t("Términos y responsabilidades", "Terms and responsibilities")}</a>
          <a href="https://github.com/Gabrululu/Aterriza" target="_blank" rel="noreferrer">Open source <span aria-hidden>↗</span></a>
        </nav>
      </footer>
    </div>
  );
}
