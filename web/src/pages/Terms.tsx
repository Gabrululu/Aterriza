// Who is responsible for what. Plain language, both languages.
import { Logo, PrefsMenu } from "../Logo";
import { t } from "../i18n";

const sections = () => [
  {
    title: t("Qué es Aterriza", "What Aterriza is"),
    body: [
      t("Es software de prueba que funciona en la red de pruebas de Stellar. No usa dinero real.", "It is prototype software running on the Stellar test network. It does not use real money."),
      t("No es un banco, una casa de cambio ni una billetera que guarde tu dinero. No declara estar registrada ni autorizada por ninguna autoridad.", "It is not a bank, an exchange or a wallet that keeps your money. It does not claim to be registered or authorized by any authority."),
    ],
  },
  {
    title: t("Quién hace qué", "Who does what"),
    body: [
      t("La bodega es un negocio independiente: fija su precio y te paga directamente.", "The shop is an independent business: it sets its price and pays you directly."),
      t("Quien organiza el evento entrega los premios, aprueba bodegas e inscribe personas.", "The event organizer hands out the prizes, approves shops and registers people."),
      t("Los reclamos los deciden tres árbitros con 2 votos iguales. Si el evento aún no los nombró, decide quien organiza.", "Complaints are settled by three arbiters with 2 matching votes. If the event has not named them yet, the organizer decides."),
    ],
  },
  {
    title: t("Tu dinero", "Your money"),
    body: [
      t("Mientras la bodega paga, los dólares quedan retenidos en un contrato. Solo pueden ir a ti o a la bodega.", "While the shop pays, the dollars are held in a contract. They can only go to you or to the shop."),
      t("El pago en moneda local ocurre fuera de la red: confirma solo cuando lo veas en tu cuenta.", "The local-currency payment happens off the network: confirm only when you see it in your account."),
      t("Recibe únicamente en cuentas a tu nombre.", "Only get paid into accounts in your own name."),
    ],
  },
  {
    title: t("Tus datos", "Your data"),
    body: [
      t("Tu número de cobro se guarda cifrado en la red y solo la bodega elegida puede leerlo. No se puede borrar.", "Your payment number is stored encrypted on the network and only the shop you pick can read it. It cannot be erased."),
      t("Los montos, las cuentas y las bodegas de cada operación son públicos.", "The amounts, accounts and shops of each operation are public."),
    ],
  },
  {
    title: t("Tus obligaciones", "Your obligations"),
    body: [t("Cada persona y cada bodega responde por cumplir las leyes e impuestos de su país.", "Each person and each shop is responsible for following their country's laws and taxes.")],
  },
];

export default function Terms() {
  return (
    <div className="app">
      <header className="top">
        <Logo />
        <PrefsMenu />
      </header>
      <main>
        <h1>{t("Términos y responsabilidades", "Terms and responsibilities")}</h1>
        {sections().map((s) => (
          <section key={s.title} className="card">
            <h2>{s.title}</h2>
            {s.body.map((p) => <p key={p}>{p}</p>)}
          </section>
        ))}
      </main>
    </div>
  );
}
