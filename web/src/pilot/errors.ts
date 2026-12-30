// Every failure as: what happened, what to do, a short code to report it, and the
// technical text for whoever helps. The messages the patterns look for are not
// translated: they are what our own code and the libraries throw.
// Codes: H passkey · E email wallet · W billetera · P prize contract · S relayer ·
// G gas · M P2P.me sale · N network · X anything else.

import { tr } from "./lang";

export interface Problem {
  title: string;
  hint: string;
  code: string;
  detail?: string;
}

/** Where it failed, when the same text means different things. */
export type Where = "entrar" | "premio" | "billetera" | "relayer" | "venta" | "correo";

export const at = (where: Where) => (e: unknown): never => {
  if (e && typeof e === "object") Object.assign(e, { where });
  throw e;
};

/** An error we raise ourselves, already explained. */
export class Explained extends Error {
  problem: Problem;
  constructor(problem: Problem) {
    super(problem.title);
    this.problem = problem;
  }
}
export const fail = (code: string, title: string, hint: string, detail?: string) =>
  new Explained({ code, title, hint, detail });

type Entry = [code: string, title: string, hint: string];

const prizeErrors = (): Record<number, Entry> => ({
  1: ["P-01", tr("El monto no es válido.", "O valor não é válido.", "The amount is not valid."), tr("Escribe un número mayor que cero.", "Digite um número maior que zero.", "Type a number above zero.")],
  2: ["P-02", tr("La fecha de vencimiento ya pasó.", "A data de validade já passou.", "The expiry date is in the past."), tr("Pon más días de plazo.", "Coloque mais dias de prazo.", "Allow more days.")],
  3: ["P-03", tr("Este premio no existe.", "Este prêmio não existe.", "This prize doesn't exist."), tr("Pide el link otra vez al organizador y ábrelo completo.", "Peça o link novamente ao organizador e abra-o completo.", "Ask the organizer for the link again and open all of it.")],
  4: ["P-04", tr("Este premio ya fue reclamado o retirado.", "Este prêmio já foi resgatado ou retirado.", "This prize was already claimed or taken back."), tr("Si lo reclamaste tú, entra a «Mi premio» con tu huella.", "Se foi você, entre em «Meu prêmio» com sua digital.", "If you claimed it, open «My prize» with your fingerprint.")],
  5: ["P-05", tr("Este premio venció.", "Este prêmio venceu.", "This prize has expired."), tr("Habla con el organizador.", "Fale com o organizador.", "Talk to the organizer.")],
  6: ["P-06", tr("Este premio todavía no vence.", "Este prêmio ainda não venceu.", "This prize hasn't expired yet."), tr("Solo se puede recuperar después de la fecha límite.", "Só pode ser recuperado depois do prazo.", "It can only be taken back after the deadline.")],
  7: ["P-07", tr("No se pueden crear tantos premios juntos.", "Não dá para criar tantos prêmios de uma vez.", "Too many prizes at once."), tr("Crea entre 1 y 20.", "Crie de 1 a 20.", "Create between 1 and 20.")],
});

/** Reasons the P2P.me contract gives, by name. */
const saleErrors = (): Record<string, Entry> => ({
  SellOrderAmountExceedsLimit: ["M-11", tr("El monto supera tu límite por venta en P2P.me.", "O valor passa do seu limite por venda na P2P.me.", "The amount is above your P2P.me limit per sale."), tr("Vende un monto menor.", "Venda um valor menor.", "Sell a smaller amount.")],
  SellOrderAmountLimitExceeded: ["M-12", tr("Llegaste a tu límite de hoy en P2P.me.", "Você atingiu o limite de hoje na P2P.me.", "You've reached today's P2P.me limit."), tr("Prueba con menos o vuelve mañana.", "Tente um valor menor ou volte amanhã.", "Try less or come back tomorrow.")],
  DailySellOrderPlacementLimitExceeded: ["M-13", tr("Llegaste al número de órdenes de hoy.", "Você atingiu o número de ordens de hoje.", "You've reached today's number of orders."), tr("Vuelve mañana.", "Volte amanhã.", "Come back tomorrow.")],
  UserYearlyVolumeLimitExceeded: ["M-14", tr("Llegaste al límite anual en tu moneda.", "Você atingiu o limite anual na sua moeda.", "You've reached this year's limit for your currency."), tr("Escribe a soporte de P2P.me.", "Escreva para o suporte da P2P.me.", "Contact P2P.me support.")],
  FiatAmountBelowMinimum: ["M-15", tr("El monto es demasiado pequeño para venderlo.", "O valor é pequeno demais para vender.", "The amount is too small to sell."), tr("Junta un monto mayor.", "Junte um valor maior.", "Wait until you have more.")],
  SlippageExceeded: ["M-16", tr("El precio cambió justo ahora.", "O preço acabou de mudar.", "The price just changed."), tr("Vuelve a tocar el botón de cambiar.", "Toque no botão de trocar outra vez.", "Tap the exchange button again.")],
  ExchangeNotOperational: ["M-17", tr("P2P.me tiene las ventas en pausa.", "A P2P.me pausou as vendas.", "P2P.me has paused sales."), tr("Tu dinero está seguro. Prueba más tarde.", "Seu dinheiro está seguro. Tente mais tarde.", "Your money is safe. Try later.")],
  CurrencyNotSupported: ["M-18", tr("P2P.me no está aceptando esta moneda ahora.", "A P2P.me não está aceitando esta moeda agora.", "P2P.me isn't taking this currency right now."), tr("Prueba más tarde.", "Tente mais tarde.", "Try later.")],
  DisputeTimeNotReached: ["M-21", tr("Todavía es pronto para reportar.", "Ainda é cedo para denunciar.", "It's too early to report."), tr("Se puede reportar desde 30 minutos después de crear la orden.", "Dá para reportar a partir de 30 minutos após criar a ordem.", "You can report from 30 minutes after placing the order.")],
  DisputeTimeExpired: ["M-22", tr("Ya no se puede reportar esta orden.", "Não dá mais para reportar esta ordem.", "This order can no longer be reported."), tr("El plazo para reportar es de 7 días.", "O prazo para reportar é de 7 dias.", "Reports are accepted for 7 days.")],
  CannotRaiseDisputeTwice: ["M-23", tr("Ya reportaste esta orden.", "Você já reportou esta ordem.", "You already reported this order."), tr("Usa «Ver estado del reporte».", "Use «Ver status do relato».", "Use «Check report status».")],
  DisputeAlreadySettled: ["M-24", tr("Este reporte ya fue resuelto.", "Este relato já foi resolvido.", "This report has been decided."), tr("Revisa el estado del reporte.", "Veja o status do relato.", "Check the report status.")],
  DisputeAppealNotDue: ["M-25", tr("Todavía no puedes apelar.", "Você ainda não pode recorrer.", "You can't appeal yet."), tr("Tu reporte sigue en revisión.", "Seu relato ainda está em análise.", "Your report is still being reviewed.")],
  DisputeAppealWindowClosed: ["M-26", tr("Terminó el plazo para apelar.", "O prazo para recorrer acabou.", "The time to appeal is over."), tr("Escribe a soporte de P2P.me.", "Escreva para o suporte da P2P.me.", "Contact P2P.me support.")],
});

const kept = () => tr("Tu dinero sigue en tu cuenta.", "Seu dinheiro continua na sua conta.", "Your money is still in your account.");

/** Failures recognized by their text, checked in order. */
const knownErrors = (): [pattern: RegExp, entry: Entry, where?: Where][] => [
  [/No merchant is free/i, ["M-01", tr("Ahora no hay nadie disponible para pagarte en tu moneda.", "Agora não há ninguém disponível para pagar na sua moeda.", "Nobody is available to pay you in your currency right now."), `${kept()} ${tr("Vuelve a intentarlo en un rato.", "Tente de novo daqui a pouco.", "Try again in a while.")}`]],
  [/Order cancelled/i, ["M-02", tr("La venta se canceló.", "A venda foi cancelada.", "The sale was cancelled."), `${kept()} ${tr("Puedes intentarlo otra vez.", "Você pode tentar de novo.", "You can try again.")}`]],
  [/Order expired/i, ["M-03", tr("Se acabó el tiempo de la venta.", "O tempo da venda acabou.", "The sale ran out of time."), `${kept()} ${tr("Puedes intentarlo otra vez.", "Você pode tentar de novo.", "You can try again.")}`]],
  [/No order was placed/i, ["M-04", tr("La orden no llegó a crearse.", "A ordem não chegou a ser criada.", "The order wasn't placed."), `${kept()} ${tr("Puedes intentarlo otra vez.", "Você pode tentar de novo.", "You can try again.")}`]],
  [/order isn't confirmed/i, ["M-05", tr("La red todavía no confirma tu orden.", "A rede ainda não confirmou sua ordem.", "The network hasn't confirmed your order yet."), tr("Espera un momento y toca «Continuar».", "Espere um momento e toque em «Continuar».", "Wait a moment and tap «Continue».")]],
  [/subgraph didn't answer/i, ["M-06", tr("No pudimos buscar quién te pague.", "Não conseguimos procurar quem pague.", "We couldn't look for someone to pay you."), tr("Espera un minuto y vuelve a intentarlo.", "Espere um minuto e tente de novo.", "Wait a minute and try again.")]],
  [/approved amount is too low/i, ["M-07", tr("Se aprobó menos de lo que la orden necesita.", "Foi aprovado menos do que a ordem precisa.", "Less was approved than the order needs."), tr("Toca «Continuar».", "Toque em «Continuar».", "Tap «Continue».")]],
  [/Not enough USDC/i, ["M-08", tr("No alcanza el saldo para esta venta.", "O saldo não é suficiente para esta venda.", "The balance isn't enough for this sale."), tr("Actualiza la página y revisa el monto.", "Atualize a página e confira o valor.", "Reload the page and check the amount.")]],
  [/payout details are missing|Add your payout details/i, ["M-09", tr("Faltan los datos para pagarte.", "Faltam os dados para pagar você.", "Your payout details are missing."), tr("Completa tus datos de cobro.", "Preencha seus dados de recebimento.", "Fill in your payout details.")]],
  [/Check this field/i, ["M-10", tr("Un dato de cobro no es válido.", "Um dado de recebimento não é válido.", "A payout detail isn't valid."), tr("Revisa el campo que indica el detalle y vuelve a intentarlo.", "Confira o campo indicado no detalhe e tente de novo.", "Check the field named in the detail and try again.")]],
  [/cash-out is already running/i, ["M-19", tr("Ya hay una venta en curso en otra pestaña.", "Já há uma venda em andamento em outra aba.", "A sale is already running in another tab."), tr("Termínala allí primero.", "Termine lá primeiro.", "Finish it there first.")]],

  [/prize organizer is not allowed/i, ["P-11", tr("Este servicio no cubre premios de ese organizador.", "Este serviço não cobre prêmios desse organizador.", "This service doesn't cover that organizer's prizes."), tr("Pide el link a quien organiza este piloto.", "Peça o link a quem organiza este piloto.", "Ask whoever runs this pilot for the link.")]],
  [/prize token is not supported|prize is too small/i, ["P-10", tr("Este premio no se puede reclamar aquí.", "Este prêmio não pode ser resgatado aqui.", "This prize can't be claimed here."), tr("Tiene que ser en USDC y de al menos 0.5 USDC.", "Precisa ser em USDC e de pelo menos 0.5 USDC.", "It must be in USDC and at least 0.5 USDC.")]],
  [/no prize from this account reached Base/i, ["G-01", tr("El servicio no puede enviarte gas para este premio.", "O serviço não pode enviar gas para este prêmio.", "The service can't send you gas for this prize."), tr("Avisa al organizador: el premio se reclamó antes de activar el envío de gas, o fue menor a 0.5 USDC.", "Avise o organizador: o prêmio foi resgatado antes de ativar o envio de gas, ou era menor que 0.5 USDC.", "Tell the organizer: the prize was claimed before gas was turned on, or was under 0.5 USDC.")]],
  [/gas was already sent/i, ["G-02", tr("Esta cuenta ya recibió su gas.", "Esta conta já recebeu o gas.", "This account already got its gas."), tr("Avisa al organizador para que envíe un poco de ETH en Base.", "Peça ao organizador para enviar um pouco de ETH na Base.", "Ask the organizer to send a little ETH on Base.")]],
  [/daily gas limit/i, ["G-03", tr("Se llegó al límite de hoy para preparar cambios.", "O limite de hoje para preparar trocas foi atingido.", "Today's limit for preparing exchanges was reached."), tr("Vuelve mañana. Tu premio está seguro.", "Volte amanhã. Seu prêmio está seguro.", "Come back tomorrow. Your prize is safe.")]],
  [/no gas wallet/i, ["G-04", tr("El servicio no tiene activado el envío de gas.", "O serviço não está com o envio de gas ativado.", "The service doesn't have gas turned on."), tr("Avisa al organizador.", "Avise o organizador.", "Tell the organizer.")]],
  [/could not send gas/i, ["G-05", tr("No se pudo enviar el gas.", "Não foi possível enviar o gas.", "The gas couldn't be sent."), tr("Avisa al organizador: la billetera de gas puede estar sin ETH.", "Avise o organizador: a carteira de gas pode estar sem ETH.", "Tell the organizer: the gas wallet may be out of ETH.")]],
  [/insufficient funds/i, ["G-06", tr("Falta un poco de ETH en Base para pagar la red.", "Falta um pouco de ETH na Base para pagar a rede.", "A little ETH on Base is missing to pay the network."), tr("Avisa al organizador.", "Avise o organizador.", "Tell the organizer.")]],

  [/too many requests|\b429\b/i, ["S-429", tr("Demasiados intentos seguidos.", "Muitas tentativas seguidas.", "Too many tries in a row."), tr("Espera un minuto.", "Espere um minuto.", "Wait a minute.")]],
  [/above the relayer ceiling/i, ["S-FEE", tr("El costo de red supera el tope del servicio.", "O custo de rede passa do teto do serviço.", "The network cost is above the service's ceiling."), tr("Avisa al organizador: subir MAX_FEE_STROOPS en el relayer.", "Avise o organizador: aumentar MAX_FEE_STROOPS no relayer.", "Tell the organizer: raise MAX_FEE_STROOPS in the relayer.")]],
  [/not sponsored|only smart accounts|only contract calls|only approvals|only USDC to Base/i, ["S-403", tr("El servicio no cubre esta operación.", "O serviço não cobre esta operação.", "The service doesn't cover this operation."), tr("La web y el relayer pueden estar en versiones distintas. Avisa al organizador.", "O site e o relayer podem estar em versões diferentes. Avise o organizador.", "The site and the relayer may be on different versions. Tell the organizer.")]],
  [/timed out waiting/i, ["S-504", tr("La red demoró demasiado en confirmar.", "A rede demorou demais para confirmar.", "The network took too long to confirm."), tr("Puede haberse completado: actualiza antes de repetir.", "Pode ter sido concluído: atualize antes de repetir.", "It may have gone through: reload before repeating.")]],

  [/verification code|invalid.*(otp|code)|code.*(expired|invalid|incorrect)/i, ["E-01", tr("El código del correo no es correcto o venció.", "O código do e-mail está errado ou expirou.", "The email code is wrong or has expired."), tr("Pide un código nuevo y escríbelo completo.", "Peça um novo código e digite-o completo.", "Ask for a new code and type all of it.")]],
  [/invalid email|email.*invalid/i, ["E-02", tr("Ese correo no parece válido.", "Esse e-mail não parece válido.", "That email doesn't look valid."), tr("Revísalo e inténtalo otra vez.", "Confira e tente de novo.", "Check it and try again.")]],
  [/thirdweb.*(401|unauthorized)|\b401\b|domain.*not.*allow/i, ["E-03", tr("El acceso por correo no está autorizado en esta web.", "O acesso por e-mail não está autorizado neste site.", "Email sign-in isn't allowed on this site."), tr("Avisa al organizador: revisar el dominio y el plan en thirdweb.", "Avise o organizador: conferir o domínio e o plano na thirdweb.", "Tell the organizer: check the domain and plan in thirdweb.")]],

  // Token errors share numbers with the prize contract's: recognize them first.
  [/#10\b.*|balance is not sufficient|insufficient balance/i, ["W-10", tr("No alcanzan los USDC en la cuenta de Stellar.", "Não há USDC suficiente na conta Stellar.", "Not enough USDC in the Stellar account."), tr("Revisa el saldo y el total antes de crear.", "Confira o saldo e o total antes de criar.", "Check the balance and the total before creating.")], "billetera"],
  [/trustline|#13\b/i, ["W-13", tr("La cuenta de Stellar todavía no acepta USDC.", "A conta Stellar ainda não aceita USDC.", "The Stellar account doesn't accept USDC yet."), tr("En tu billetera, agrega el activo USDC (trustline) y vuelve a intentarlo.", "Na sua carteira, adicione o ativo USDC (trustline) e tente de novo.", "In your wallet, add the USDC asset (trustline) and try again.")]],
  [/tx_insufficient_balance|txInsufficientBalance|insufficient.*XLM/i, ["W-07", tr("La cuenta de Stellar no tiene XLM suficiente para la comisión.", "A conta Stellar não tem XLM suficiente para a taxa.", "The Stellar account lacks XLM for the fee."), tr("Envíale unos pocos XLM.", "Envie um pouco de XLM.", "Send it a few XLM.")], "billetera"],
  [/No pude leer la cuenta|account not found/i, ["W-05", tr("Esa cuenta de Stellar no existe todavía en mainnet.", "Essa conta Stellar ainda não existe na mainnet.", "That Stellar account doesn't exist on mainnet yet."), tr("Envíale al menos 1.5 XLM para activarla y agrega el activo USDC.", "Envie pelo menos 1.5 XLM para ativá-la e adicione o ativo USDC.", "Send it at least 1.5 XLM to activate it and add the USDC asset.")], "billetera"],
  [/user (rejected|declined|denied)|rejected by user|request was rejected/i, ["W-03", tr("La firma se canceló.", "A assinatura foi cancelada.", "The signature was cancelled."), tr("Vuelve a intentarlo y acepta en la billetera.", "Tente de novo e aceite na carteira.", "Try again and accept in the wallet.")]],
  [/aún no confirma/i, ["W-08", tr("Stellar todavía no confirma la transacción.", "A Stellar ainda não confirmou a transação.", "Stellar hasn't confirmed the transaction yet."), tr("Revísala en stellar.expert antes de repetir.", "Confira em stellar.expert antes de repetir.", "Check it on stellar.expert before repeating.")]],

  [/monto no alcanza para el envío/i, ["N-05", tr("El premio es menor que el costo de envío.", "O prêmio é menor que o custo de envio.", "The prize is smaller than the transfer cost."), tr("Habla con el organizador.", "Fale com o organizador.", "Talk to the organizer.")]],
  [/cuánto cuesta el envío/i, ["N-04", tr("No pudimos saber cuánto cuesta el envío.", "Não conseguimos saber quanto custa o envio.", "We couldn't find out the transfer cost."), tr("Inténtalo en unos minutos.", "Tente daqui a alguns minutos.", "Try again in a few minutes.")]],
  [/no se completó\. Guarda este código|envío no se completó/i, ["N-06", tr("El envío a Base no se completó.", "O envio para a Base não foi concluído.", "The transfer to Base didn't complete."), tr("No repitas. Guarda el detalle técnico y avisa al organizador.", "Não repita. Guarde o detalhe técnico e avise o organizador.", "Don't repeat it. Save the technical detail and tell the organizer.")]],
  [/Sigue en camino/i, ["N-07", tr("Tu premio sigue en camino.", "Seu prêmio ainda está a caminho.", "Your prize is still on its way."), tr("Vuelve en un rato y toca el botón de cambiar.", "Volte daqui a pouco e toque no botão de trocar.", "Come back shortly and tap the exchange button.")]],
];

export function explain(e: unknown): Problem {
  if (e instanceof Explained) return e.problem;
  const error = (e ?? {}) as {
    name?: string; message?: string; details?: string; shortMessage?: string; where?: Where;
    cause?: { message?: string }; data?: { errorName?: string };
    walk?: (test: (x: { name: string }) => boolean) => { data?: { errorName?: string } } | null;
  };
  const message = error.message ?? String(e);
  // viem hides the provider's reason in `details` or `cause`.
  const extra = [error.details, error.cause?.message].find((x) => x && !message.includes(x));
  const detail = [message, extra].filter(Boolean).join(" · ").slice(0, 700);
  const make = ([code, title, hint]: Entry): Problem => ({ code, title, hint, detail });

  const revert = error.walk?.((x) => x.name === "ContractFunctionRevertedError")?.data?.errorName;
  const sale = saleErrors();
  if (revert && sale[revert]) return make(sale[revert]);

  if (typeof navigator !== "undefined" && navigator.onLine === false) return make(["N-01", tr("No tienes internet.", "Você está sem internet.", "You're offline."), tr("Conéctate e inténtalo otra vez.", "Conecte-se e tente de novo.", "Connect and try again.")]);
  if (error.name === "NotAllowedError" || /timed out or was not allowed/i.test(message)) {
    // Signing in with no passkey saved for this site ends the same way as cancelling.
    if (error.where === "entrar") {
      return make(["H-03", tr("No entraste a ninguna cuenta.", "Você não entrou em nenhuma conta.", "You didn't sign in to an account."), tr("Si es tu primera vez aquí, todavía no tienes cuenta: abre el link de tu premio y toca «Reclamar mi premio». Si ya la creaste, inténtalo donde la guardaste.", "Se é a sua primeira vez aqui, você ainda não tem conta: abra o link do prêmio e toque em «Resgatar meu prêmio». Se já criou, tente onde salvou.", "If this is your first time here, you don't have an account yet: open your prize link and tap «Claim my prize». If you already made one, try where you saved it.")]);
    }
    return make(["H-01", tr("No se confirmó tu huella o rostro.", "Sua digital ou rosto não foi confirmado.", "Your fingerprint or face wasn't confirmed."), tr("Vuelve a intentarlo y acepta el aviso de tu equipo.", "Tente de novo e aceite o aviso do aparelho.", "Try again and accept your device's prompt.")]);
  }
  if (error.name === "SecurityError") {
    return make(["H-02", tr("Tu llave no sirve en esta dirección web.", "Sua chave não funciona neste endereço.", "Your passkey doesn't work on this web address."), tr("Abre Aterriza en la misma dirección donde creaste tu cuenta.", "Abra o Aterriza no mesmo endereço onde criou sua conta.", "Open Aterriza at the address where you made your account.")]);
  }

  const contract = Number(/Error\(Contract, #(\d+)\)/.exec(message)?.[1]);
  const prize = prizeErrors();
  if (error.where === "premio" && prize[contract]) return make(prize[contract]);

  const found = knownErrors().find(([pattern, , where]) => pattern.test(detail) && (!where || where === error.where));
  if (found) return make(found[1]);

  if (/failed to fetch|networkerror|load failed|fetch failed|HttpRequestError/i.test(detail)) {
    return error.where === "relayer"
      ? make(["S-000", tr("No pudimos conectar con el servicio de Aterriza.", "Não conseguimos conectar ao serviço do Aterriza.", "We couldn't reach the Aterriza service."), tr("Puede estar apagado. Espera un momento y avisa al organizador si sigue.", "Ele pode estar desligado. Espere um momento e avise o organizador se continuar.", "It may be off. Wait a moment and tell the organizer if it keeps happening.")])
      : make(["N-02", tr("La red no responde.", "A rede não responde.", "The network isn't answering."), tr("Revisa tu internet y espera unos segundos.", "Confira sua internet e espere alguns segundos.", "Check your connection and wait a few seconds.")]);
  }
  if (error.name === "TimeoutError" || error.name === "AbortError") {
    return make(["N-03", tr("La respuesta demoró demasiado.", "A resposta demorou demais.", "The answer took too long."), tr("Actualiza antes de repetir, por si ya se completó.", "Atualize antes de repetir, caso já tenha sido concluído.", "Reload before repeating, in case it already went through.")]);
  }
  if (/internal error|network rejected|transaction failed|transaction didn't|falló en/i.test(detail)) {
    return make(["S-502", tr("La red no aceptó la operación.", "A rede não aceitou a operação.", "The network didn't accept the operation."), tr("Actualiza la página e inténtalo otra vez.", "Atualize a página e tente de novo.", "Reload the page and try again.")]);
  }
  return make(["X-00", tr("Algo falló y no lo reconocimos.", "Algo falhou e não reconhecemos o motivo.", "Something failed and we don't recognize it."), tr("Actualiza e inténtalo otra vez. Si se repite, envía el detalle técnico al organizador.", "Atualize e tente de novo. Se repetir, envie o detalhe técnico ao organizador.", "Reload and try again. If it repeats, send the technical detail to the organizer.")]);
}
