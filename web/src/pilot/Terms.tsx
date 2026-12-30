// What the pilot is and who is responsible for what. Plain language, three languages.
// Keep it true to the code: update it when the flow or the stored data changes.
import { MAX_USDC } from "./chain";
import { tr } from "./lang";
import { Card } from "./ui";

const sections = (): [title: string, body: string[]][] => [
  [
    tr("Qué es Aterriza", "O que é o Aterriza", "What Aterriza is"),
    [
      tr("Es un software piloto para entregar premios en USDC y cambiarlos a tu moneda. Funciona en las redes principales de Stellar y Base: usa dinero real.", "É um software piloto para entregar prêmios em USDC e trocá-los pela sua moeda. Funciona nas redes principais da Stellar e da Base: usa dinheiro real.", "It is pilot software to hand out prizes in USDC and exchange them into your currency. It runs on the Stellar and Base main networks: it uses real money."),
      tr("No es un banco, una casa de cambio ni un servicio de custodia. No declara estar registrado ni autorizado por ninguna autoridad.", "Não é um banco, uma casa de câmbio nem um serviço de custódia. Não declara estar registrado nem autorizado por nenhuma autoridade.", "It is not a bank, an exchange or a custody service. It does not claim to be registered or authorized by any authority."),
      tr(`No tiene auditoría de seguridad. Puede fallar y podrías perder dinero: úsalo con montos pequeños y gente de confianza. El máximo es ${MAX_USDC} USDC por premio.`, `Não tem auditoria de segurança. Pode falhar e você pode perder dinheiro: use com valores pequenos e pessoas de confiança. O máximo é ${MAX_USDC} USDC por prêmio.`, `It has had no security audit. It can fail and you could lose money: use small amounts with people you trust. The maximum is ${MAX_USDC} USDC per prize.`),
    ],
  ],
  [
    tr("Tu link y tu cuenta", "Seu link e sua conta", "Your link and your account"),
    [
      tr("El link de un premio es como dinero en efectivo: quien lo abra primero puede reclamarlo. No lo compartas.", "O link de um prêmio é como dinheiro vivo: quem abrir primeiro pode resgatar. Não compartilhe.", "A prize link is like cash: whoever opens it first can claim it. Don't share it."),
      tr("Tu cuenta se abre con la llave de acceso (passkey) guardada en tu equipo o en tu administrador de contraseñas. Si la pierdes, Aterriza no puede recuperar tu cuenta ni tu dinero.", "Sua conta abre com a chave de acesso (passkey) salva no seu aparelho ou no gerenciador de senhas. Se você a perder, o Aterriza não consegue recuperar sua conta nem seu dinheiro.", "Your account opens with the passkey saved on your device or password manager. If you lose it, Aterriza cannot recover your account or your money."),
    ],
  ],
  [
    tr("Premios y costos", "Prêmios e custos", "Prizes and costs"),
    [
      tr("El organizador bloquea el premio en un contrato. Si nadie lo reclama antes de que venza, puede retirarlo.", "O organizador trava o prêmio em um contrato. Se ninguém resgatar antes do vencimento, ele pode retirar.", "The organizer locks the prize in a contract. If nobody claims it before it expires, they can take it back."),
      tr("Pasar tu premio a Base y venderlo puede tener costos, que se descuentan de lo que recibes. Los montos en tu moneda son aproximados hasta que se crea la venta.", "Levar seu prêmio para a Base e vendê-lo pode ter custos, descontados do que você recebe. Os valores na sua moeda são aproximados até a venda ser criada.", "Moving your prize to Base and selling it can have costs, taken from what you receive. Amounts in your currency are approximate until the sale is placed."),
    ],
  ],
  [
    tr("Cambio a tu moneda", "Troca para sua moeda", "Exchange into your currency"),
    [
      tr("La venta la hace P2P.me, un servicio de terceros, con sus propias reglas, límites y disputas. Aterriza no garantiza que haya alguien disponible para pagarte ni el precio.", "A venda é feita pela P2P.me, um serviço de terceiros, com regras, limites e disputas próprios. O Aterriza não garante que haja alguém disponível para pagar nem o preço.", "The sale is made through P2P.me, a third-party service with its own rules, limits and disputes. Aterriza does not guarantee that someone is available to pay you, or the price."),
      tr("El pago en moneda local ocurre fuera de la red: revisa tu cuenta antes de darlo por recibido. Cobra solo en cuentas a tu nombre.", "O pagamento em moeda local acontece fora da rede: confira sua conta antes de considerar recebido. Receba apenas em contas no seu nome.", "The local-currency payment happens off the network: check your account before counting it as received. Only get paid into accounts in your own name."),
    ],
  ],
  [
    tr("Tus datos", "Seus dados", "Your data"),
    [
      tr("Tus datos de cobro se guardan en tu navegador mientras dura la venta y se publican cifrados en la red Base, para que solo quien tome tu orden pueda leerlos. Lo publicado no se puede borrar.", "Seus dados de recebimento ficam no seu navegador durante a venda e são publicados criptografados na rede Base, para que só quem pegar sua ordem possa ler. O que é publicado não pode ser apagado.", "Your payout details are kept in your browser while the sale runs and are published encrypted on Base, so only whoever takes your order can read them. What is published cannot be erased."),
      tr("Las cuentas, los montos y las operaciones son públicos en las redes.", "Contas, valores e operações são públicos nas redes.", "Accounts, amounts and operations are public on the networks."),
      tr("El correo que usas para cobrar lo gestiona thirdweb. El servicio de Aterriza guarda el nombre y la dirección de quienes piden organizar, y las cuentas que ya recibieron gas.", "O e-mail que você usa para receber é gerenciado pela thirdweb. O serviço do Aterriza guarda o nome e o endereço de quem pede para organizar e as contas que já receberam gas.", "The email you use to cash out is handled by thirdweb. The Aterriza service stores the name and address of people who ask to organize, and the accounts that already received gas."),
    ],
  ],
  [
    tr("Tus obligaciones", "Suas obrigações", "Your obligations"),
    [tr("Organizadores y ganadores responden por cumplir las leyes e impuestos de su país.", "Organizadores e vencedores são responsáveis por cumprir as leis e impostos do seu país.", "Organizers and winners are responsible for following their country's laws and taxes.")],
  ],
];

export function Terms() {
  return (
    <>
      <h1 className="page-title">{tr("Términos y condiciones", "Termos e condições", "Terms and conditions")}</h1>
      {sections().map(([title, body]) => (
        <Card key={title} title={title}>
          {body.map((p) => <p key={p}>{p}</p>)}
        </Card>
      ))}
    </>
  );
}
