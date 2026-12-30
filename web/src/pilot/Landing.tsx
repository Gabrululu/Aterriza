// The front page of aterriza.mintedinpe.com. The app itself lives behind `#/premio`.
import "./landing.css";
import { useEffect, useState } from "react";
import { MAX_USDC, sellPrice } from "./chain";
import { countryInfo, currencies, symbol, type Currency } from "./country";
import { LangSelect, locale, tr, useLang } from "./lang";
import { Logo } from "./ui";

const winner = () => [
  [
    tr("Abre tu link", "Abra seu link", "Open your link"),
    tr("Guarda el premio con tu huella o tu rostro. No instalas nada.", "Guarde o prêmio com sua digital ou seu rosto. Sem instalar nada.", "Save the prize with your fingerprint or face. Nothing to install."),
  ],
  [
    tr("Ya es tuyo", "Já é seu", "It's yours"),
    tr("Míralo en la red pública. Guárdalo o úsalo cuando quieras.", "Veja na rede pública. Guarde ou use quando quiser.", "See it on the public network. Keep it or use it whenever you like."),
  ],
  [
    tr("Pásalo a tu moneda", "Troque pela sua moeda", "Turn it into your currency"),
    tr("Eliges tu país, pones tus datos de cobro y una persona de la red P2P.me te deposita.", "Escolha seu país, informe seus dados e uma pessoa da rede P2P.me faz o depósito.", "Pick your country, enter your payout details and a person on the P2P.me network pays you."),
  ],
];
const problems = () => [
  [
    tr("Te piden una wallet antes de pagarte", "Pedem uma wallet antes de pagar", "You need a wallet before getting paid"),
    tr("Instalar una app, guardar 12 palabras y entender redes, solo para recibir un premio.", "Instalar um app, guardar 12 palavras e entender redes, só para receber um prêmio.", "Install an app, store 12 words and learn about networks, just to receive a prize."),
  ],
  [
    tr("El premio llega en cripto", "O prêmio chega em cripto", "The prize arrives in crypto"),
    tr("Para gastarlo hay que abrir un exchange, verificarse y aprender a vender.", "Para gastar é preciso abrir uma exchange, se verificar e aprender a vender.", "To spend it you open an exchange account, get verified and learn to sell."),
  ],
  [
    tr("El organizador persigue direcciones", "O organizador corre atrás de endereços", "Organizers chase addresses"),
    tr("Pide una por una, las copia a mano y un error significa dinero perdido.", "Pede um por um, copia à mão, e um erro significa dinheiro perdido.", "They ask one by one, copy them by hand, and one mistake means lost money."),
  ],
];
const solutions = () => [
  [
    tr("Un link y tu huella", "Um link e sua digital", "A link and your fingerprint"),
    tr("El premio se guarda con tu huella o tu rostro. Sin frases secretas ni instalaciones.", "O prêmio fica guardado com sua digital ou rosto. Sem frases secretas nem instalações.", "Your fingerprint or face keeps the prize. No secret phrases, nothing to install."),
  ],
  [
    tr("Cobras como siempre cobras", "Receba como sempre recebe", "Get paid the way you always do"),
    tr("Yape, PIX, Nequi, Pago Móvil o tu cuenta bancaria, sin pasar por un exchange.", "Yape, PIX, Nequi, Pago Móvil ou sua conta bancária, sem passar por uma exchange.", "Yape, PIX, Nequi, Pago Móvil or your bank account, with no exchange in between."),
  ],
  [
    tr("El organizador paga una vez", "O organizador paga uma vez", "Organizers pay once"),
    tr("Bloquea los premios, reparte links y recupera los que nadie reclame.", "Trava os prêmios, distribui links e recupera os que ninguém resgatar.", "Lock the prizes, hand out links and take back the unclaimed ones."),
  ],
];
const organizer = () => [
  [
    tr("Bloquea el dinero", "Trave o dinheiro", "Lock the money"),
    tr("Conecta tu billetera de Stellar y crea todos los premios de una vez.", "Conecte sua carteira Stellar e crie todos os prêmios de uma vez.", "Connect your Stellar wallet and create all the prizes at once."),
  ],
  [
    tr("Envía un link o un QR", "Envie um link ou QR code", "Send a link or a QR code"),
    tr("Cada ganador recibe el suyo. No tienes que pedirle su dirección.", "Cada vencedor recebe o seu. Não precisa pedir o endereço.", "Each winner gets their own. No need to ask for addresses."),
  ],
  [
    tr("Recupera lo que sobre", "Recupere o que sobrar", "Take back what's left"),
    tr("Si nadie reclama un premio antes de que venza, vuelve a ti.", "Se ninguém resgatar um prêmio antes do vencimento, ele volta para você.", "If nobody claims a prize before it expires, it returns to you."),
  ],
];
const faq = () => [
  [
    tr("¿Necesito saber de cripto?", "Preciso entender de cripto?", "Do I need to know crypto?"),
    tr("No. Entras con tu huella o tu rostro y ves tu premio con su valor aproximado en tu moneda.", "Não. Você entra com a digital ou o rosto e vê o prêmio com o valor aproximado na sua moeda.", "No. You sign in with your fingerprint or face and see your prize with its rough value in your currency."),
  ],
  [
    tr("¿En qué países puedo cobrar?", "Em quais países posso receber?", "In which countries can I be paid?"),
    tr(
      "Perú, Argentina, Brasil, Colombia, Bolivia, Ecuador, Venezuela y Nigeria. Por ahora solo se ha probado con dinero real en Perú, y en cada país depende de que haya alguien disponible.",
      "Peru, Argentina, Brasil, Colômbia, Bolívia, Equador, Venezuela e Nigéria. Por enquanto só foi testado com dinheiro real no Peru, e em cada país depende de haver alguém disponível.",
      "Peru, Argentina, Brazil, Colombia, Bolivia, Ecuador, Venezuela and Nigeria. So far it has only been tried with real money in Peru, and each country depends on someone being available.",
    ),
  ],
  [
    tr("¿Quién guarda mi huella?", "Quem guarda minha digital?", "Who keeps my fingerprint?"),
    tr("Se queda en tu dispositivo. Aterriza nunca la recibe.", "Ela fica no seu aparelho. O Aterriza nunca a recebe.", "It stays on your device. Aterriza never receives it."),
  ],
  [
    tr("¿Cuánto cuesta?", "Quanto custa?", "What does it cost?"),
    tr("El organizador cubre las comisiones de red. En montos pequeños, P2P.me puede descontar una comisión.", "O organizador cobre as taxas de rede. Em valores pequenos, a P2P.me pode descontar uma taxa.", "The organizer covers the network fees. On small amounts P2P.me may deduct a fee."),
  ],
  [
    tr("¿Cuánto demora?", "Quanto demora?", "How long does it take?"),
    tr("El cambio a tu moneda toma unos minutos y depende de que haya alguien disponible para depositarte.", "A troca leva alguns minutos e depende de haver alguém disponível para depositar.", "The exchange takes a few minutes and depends on someone being available to pay you."),
  ],
];

function Flow({ title, steps }: { title: string; steps: string[][] }) {
  return (
    <section className="flow">
      <h2>{title}</h2>
      <ol>
        {steps.map(([name, text], i) => (
          <li key={name}>
            <span>{i + 1}</span>
            <h3>{name}</h3>
            <p>{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Points({ items }: { items: string[][] }) {
  return (
    <ul>
      {items.map(([name, text]) => (
        <li key={name}>
          <h3>{name}</h3>
          <p>{text}</p>
        </li>
      ))}
    </ul>
  );
}

/** The country whose money the example shows in each language. */
const EXAMPLE = { es: "PEN", pt: "BRL", en: "NGN" } satisfies Record<string, Currency>;

/** What 10 USDC are worth today in P2P.me; nothing until we know, never an old figure. */
function ExampleValue() {
  const currency = EXAMPLE[useLang()];
  const [quoted, setQuoted] = useState<{ currency: Currency; price: bigint } | null>(null);
  useEffect(() => {
    sellPrice(currency).then((price) => setQuoted({ currency, price }), () => {});
  }, [currency]);
  if (quoted?.currency !== currency || quoted.price === 0n) return <p>&nbsp;</p>;
  const value = Math.round(Number(quoted.price * 10n) / 1e6).toLocaleString(locale());
  return <p>≈ {symbol(currency)} {value}</p>;
}

export function Landing() {
  return (
    <div className="landing">
      <header className="top">
        <Logo />
        <div className="top-end">
          <span className="net">MAINNET</span>
          <a className="pill" href="#/premio">{tr("Mi premio", "Meu prêmio", "My prize")}</a>
          <LangSelect />
        </div>
      </header>

      <main>
        <section className="intro">
          <div>
            <p className="kicker">{tr("Premios de hackathons y eventos", "Prêmios de hackathons e eventos", "Hackathon and event prizes")}</p>
            <h1>
              {tr("Tu premio aterriza en tu ", "Seu prêmio aterrissa na sua ", "Your prize lands in your ")}
              <em>{tr("moneda local", "moeda local", "local currency")}</em>
            </h1>
            <p className="lead">
              {tr(
                "Ganar en cripto no debería ser otro reto. Abre tu link, guarda el premio con tu huella y cóbralo como cobras todos los días.",
                "Ganhar em cripto não deveria ser outro desafio. Abra seu link, guarde o prêmio com sua digital e receba como recebe todo dia.",
                "Winning in crypto shouldn't be one more challenge. Open your link, save the prize with your fingerprint and get paid the way you do every day.",
              )}
            </p>
            <div className="actions">
              <a className="cta" href="#/premio">{tr("Tengo un premio", "Tenho um prêmio", "I have a prize")} <span aria-hidden>↘</span></a>
              <a className="cta alt" href="#/organizador">{tr("Quiero repartir premios", "Quero distribuir prêmios", "I want to hand out prizes")}</a>
            </div>
          </div>
          <div className="ticket" aria-label={tr("Ejemplo de un premio", "Exemplo de um prêmio", "Example prize")}>
            <p className="ticket-tag">{tr("Ejemplo", "Exemplo", "Example")}</p>
            <p>{tr("¡Ya es tuyo!", "Já é seu!", "It's yours!")}</p>
            <p className="ticket-amount">10 USDC</p>
            <ExampleValue />
            <p className="ticket-foot">{tr("En tu moneda local", "Na sua moeda local", "In your local currency")}</p>
          </div>
        </section>

        <section className="compare">
          <div className="problem">
            <h2>{tr("El problema", "O problema", "The problem")}</h2>
            <p className="compare-lead">{tr("Ganas un premio y no puedes usarlo.", "Você ganha um prêmio e não consegue usar.", "You win a prize and can't use it.")}</p>
            <Points items={problems()} />
          </div>
          <div className="solution">
            <h2>{tr("Con Aterriza", "Com o Aterriza", "With Aterriza")}</h2>
            <p className="compare-lead">{tr("Lo recibes con un link y lo cobras en tu moneda.", "Você recebe por um link e saca na sua moeda.", "You get it by link and cash it in your currency.")}</p>
            <Points items={solutions()} />
          </div>
        </section>

        <ul className="countries" aria-label={tr("Países donde puedes cobrar", "Países onde você pode receber", "Countries where you can be paid")}>
          {currencies.map((code) => {
            const c = countryInfo(code);
            return <li key={code}>{c.flag} {c.name}</li>;
          })}
        </ul>

        <Flow title={tr("Si ganaste", "Se você ganhou", "If you won")} steps={winner()} />
        <Flow title={tr("Si organizas", "Se você organiza", "If you organize")} steps={organizer()} />

        <section className="truth">
          <h2>{tr("Antes de usarlo", "Antes de usar", "Before you use it")}</h2>
          <p>
            {tr(
              `Es un piloto con dinero real y sin auditoría de seguridad: úsalo con montos pequeños y gente de confianza. El máximo es ${MAX_USDC} USDC por premio. P2P.me limita cada venta, así que los premios grandes se cambian en partes.`,
              `É um piloto com dinheiro real e sem auditoria de segurança: use com valores pequenos e pessoas de confiança. O máximo é ${MAX_USDC} USDC por prêmio. A P2P.me limita cada venda, então prêmios grandes são trocados em partes.`,
              `This is a pilot with real money and no security audit: use it for small amounts with people you trust. The maximum is ${MAX_USDC} USDC per prize. P2P.me limits each sale, so big prizes are exchanged in parts.`,
            )}
          </p>
        </section>

        <section className="questions">
          <h2>{tr("Preguntas", "Perguntas", "Questions")}</h2>
          {faq().map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>
      </main>

      <footer className="note">
        {tr("Hecho en Perú", "Feito no Peru", "Made in Peru")} 🇵🇪 · {tr("Sobre Stellar y Base", "Sobre Stellar e Base", "Built on Stellar and Base")} ·{" "}
        <a href="https://github.com/Gabrululu/Aterriza" target="_blank" rel="noreferrer">{tr("Código en GitHub", "Código no GitHub", "Code on GitHub")}</a> ·{" "}
        <a href="#/terminos">{tr("Términos", "Termos", "Terms")}</a>
      </footer>
    </div>
  );
}
