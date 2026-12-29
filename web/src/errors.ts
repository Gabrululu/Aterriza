// Every failure as: what happened, what to do, and a short code to report it.
// Codes: B shop market · C credential · P prize · S our fee service ·
// N network · H passkey · W wallet · X anything else. Numbers in B, C and P
// are the contract's own `Error` values.
import { config } from "./config";
import { UserError, tt } from "./i18n";

type Pair = [es: string, en: string];
type Entry = [message: Pair, hint: Pair];

export interface Problem {
  message: string;
  hint?: string;
  code?: string;
  detail?: string;
}

const RELOAD: Pair = ["Actualiza la página y revisa el estado.", "Reload the page and check the status."];
const AMOUNT: Entry = [["El monto no es válido.", "The amount is not valid."], ["Escribe un número mayor que cero.", "Type a number above zero."]];

const market: Record<number, Entry> = {
  1: [["El servicio todavía no está configurado.", "The service is not set up yet."], ["Avisa al organizador.", "Tell the organizer."]],
  2: [["El servicio ya estaba configurado.", "The service was already set up."], RELOAD],
  3: AMOUNT,
  4: [["Esa bodega no paga de esa forma.", "That shop does not pay that way."], ["Elige otra forma de cobro u otra bodega.", "Pick another way to get paid or another shop."]],
  5: [["Tus datos de cobro son demasiado largos.", "Your payment details are too long."], ["Escríbelos más cortos.", "Write them shorter."]],
  6: [["Esa bodega no está inscrita.", "That shop is not registered."], ["Elige otra bodega.", "Pick another shop."]],
  7: [["Esta cuenta ya está inscrita como bodega.", "This account is already registered as a shop."], RELOAD],
  8: [["La bodega no está activa.", "The shop is not active."], ["Elige otra o pide al organizador que la apruebe.", "Pick another, or ask the organizer to approve it."]],
  9: [["No puedes venderte a tu propia bodega.", "You cannot sell to your own shop."], ["Elige otra bodega.", "Pick another shop."]],
  10: [["La bodega cambió su precio.", "The shop changed its price."], ["Revisa cuánto vas a recibir y vuelve a pedir.", "Check how much you will get and order again."]],
  11: [["Supera el máximo por venta.", "Above the maximum per sale."], ["Baja el monto o confirma tu inscripción para subir el límite.", "Lower the amount, or confirm your registration to raise the limit."]],
  12: [["Supera tu máximo del día.", "Above your daily maximum."], ["Baja el monto o vuelve mañana.", "Lower the amount or come back tomorrow."]],
  13: [["No encontramos ese pedido.", "We could not find that order."], RELOAD],
  14: [["Este pedido ya cambió de estado.", "This order already changed."], RELOAD],
  15: [["Se venció el plazo de este paso.", "The time limit for this step has passed."], RELOAD],
  16: [["Todavía no vence el plazo.", "The time limit has not passed yet."], ["Espera a que venza e inténtalo de nuevo.", "Wait until it passes and try again."]],
  17: [["A la bodega no le alcanza su depósito de respaldo.", "The shop's security deposit is not enough."], ["Vende un monto menor o elige otra bodega.", "Sell less or pick another shop."]],
  18: [["No tienes permiso para poner ese depósito.", "You are not allowed to add that deposit."], ["Solo la bodega o el organizador pueden.", "Only the shop or the organizer can."]],
  19: [["Ya no hay cupo para más bodegas.", "There is no room for more shops."], ["Avisa al organizador.", "Tell the organizer."]],
  20: [["Este link de activación ya se usó.", "This activation link was already used."], ["Entra con la cuenta que lo activó.", "Sign in with the account that activated it."]],
  21: [["Los árbitros ya fueron nombrados.", "The arbiters were already named."], RELOAD],
  22: [["Esas cuentas no sirven como árbitros.", "Those accounts cannot be the arbiters."], ["Usa tres cuentas distintas, ninguna la del organizador.", "Use three different accounts, none of them the organizer's."]],
  23: [["Esta cuenta no es árbitro de este evento.", "This account is not an arbiter of this event."], ["Entra con la cuenta que fue nombrada.", "Sign in with the account that was named."]],
  24: [["No puedes decidir un reclamo en el que participas.", "You cannot decide a complaint you are part of."], ["Lo deciden los otros dos árbitros.", "The other two arbiters decide it."]],
  25: [["Este reclamo lo deciden los árbitros.", "The arbiters decide this complaint."], RELOAD],
};
const credential: Record<number, Entry> = {
  1: [["La lista de inscritos todavía no incluye tu código.", "The registration list does not include your code yet."], ["Pide al organizador que guarde la lista y vuelve a intentarlo.", "Ask the organizer to save the list, then try again."]],
  2: [["Este código ya confirmó una cuenta.", "This code already confirmed an account."], ["Entra con esa cuenta. Cada persona confirma una sola vez.", "Sign in to that account. Each person confirms only once."]],
  3: [["La prueba salió mal formada.", "The proof came out malformed."], ["Actualiza la página e inténtalo otra vez.", "Reload the page and try again."]],
  4: [["No pudimos confirmar tu inscripción.", "We could not confirm your registration."], ["Usa el mismo navegador donde copiaste tu código.", "Use the same browser where you copied your code."]],
  5: [["La lista de inscritos está llena.", "The registration list is full."], ["El máximo es 500 personas.", "The maximum is 500 people."]],
};
const prize: Record<number, Entry> = {
  1: AMOUNT,
  2: [["La fecha de vencimiento ya pasó.", "The expiry date has already passed."], ["Pon más días de plazo.", "Give more days to claim."]],
  3: [["Este premio no existe.", "This prize does not exist."], ["Pide el link otra vez al organizador.", "Ask the organizer for the link again."]],
  4: [["Este premio ya fue cobrado o retirado.", "This prize was already claimed or taken back."], ["Si fuiste tú, entra a tu cuenta.", "If that was you, sign in to your account."]],
  5: [["Este premio venció.", "This prize expired."], ["Habla con el organizador.", "Talk to the organizer."]],
  6: [["Este premio todavía no vence.", "This prize has not expired yet."], ["Solo se puede recuperar después del plazo.", "It can only be recovered after the deadline."]],
  7: [["No se pueden crear tantos premios juntos.", "Too many prizes at once."], ["Crea entre 1 y 20.", "Create between 1 and 20."]],
};

const problem = (code: string, [message, hint]: Entry, detail?: string): Problem => ({
  code,
  message: tt(message),
  hint: tt(hint),
  detail,
});

/** An error we raise ourselves that should carry a code. */
export const coded = (code: string, message: Pair, hint: Pair, detail?: string) => {
  const found = problem(code, [message, hint], detail);
  return Object.assign(new UserError(found.message), { problem: found });
};

/** Failures recognized by their text, checked in order. */
const KNOWN: [RegExp, string, Entry][] = [
  [/balance is not sufficient|insufficient balance/i, "X-01", [["No alcanzan los dólares en la cuenta.", "Not enough dollars in the account."], ["Baja el monto o recarga la cuenta.", "Lower the amount or add funds."]]],
  [/trustline/i, "W-03", [["La billetera todavía no acepta dólares digitales.", "The wallet does not accept digital dollars yet."], ["Toca «Activar dólares digitales».", "Tap \"Enable digital dollars\"."]]],
  [/tx_insufficient_balance|account not found/i, "W-04", [["La billetera no tiene XLM de prueba.", "The wallet has no test XLM."], ["Cárgala con el faucet de testnet.", "Fund it from the testnet faucet."]]],
  [/too many requests|\b429\b/i, "S-429", [["Demasiados intentos seguidos.", "Too many attempts in a row."], ["Espera un minuto.", "Wait a minute."]]],
  [/above the relayer ceiling/i, "S-FEE", [["El costo de red supera el tope del servicio.", "The network fee is above the service's limit."], ["Avisa a quien instaló Aterriza: subir MAX_FEE_STROOPS.", "Tell whoever installed Aterriza to raise MAX_FEE_STROOPS."]]],
  [/not sponsored|only smart accounts|only contract calls/i, "S-403", [["El servicio no cubre esta operación.", "The service does not cover this operation."], ["Puede que la web y el servicio usen versiones distintas. Avisa a quien instaló Aterriza.", "The site and the service may be on different versions. Tell whoever installed Aterriza."]]],
  [/timed out waiting/i, "S-504", [["La red demoró demasiado en confirmar.", "The network took too long to confirm."], ["Puede haberse completado: actualiza antes de repetir.", "It may have gone through: reload before repeating."]]],
  [/network rejected|transaction failed|internal error/i, "S-502", [["La red no aceptó la operación.", "The network did not accept the operation."], ["Actualiza e inténtalo otra vez.", "Reload and try again."]]],
  [/user (rejected|declined|denied)|rejected by user|request was rejected|window.*closed|popup/i, "W-01", [["Cancelaste en la billetera.", "You cancelled in the wallet."], ["Vuelve a intentarlo y acepta.", "Try again and approve."]]],
];

function describe(text: string, table: Record<number, Entry>, prefix: string): Problem | null {
  const number = Number(/Error\(Contract, #(\d+)\)/.exec(text)?.[1]);
  const detail = text.slice(0, 600);
  // The token contract's errors share numbers with ours: recognize them first.
  const known = KNOWN.find(([pattern]) => pattern.test(text));
  if (known) return problem(known[1], known[2], detail);
  return table[number] ? problem(`${prefix}-${String(number).padStart(2, "0")}`, table[number], detail) : null;
}

export function describeContractError(e: unknown, contractId: string): Error {
  if (e instanceof UserError) return e;
  const text = e instanceof Error ? e.message : String(e);
  const [table, prefix] =
    contractId === config.deployment.market
      ? [market, "B"]
      : contractId === config.deployment.credential
        ? [credential, "C"]
        : contractId === config.deployment.prize
          ? [prize, "P"]
          : [{}, "X"]; // contracts that are not ours
  const found = describe(text, table, prefix);
  if (!found) return e instanceof Error ? e : new Error(text);
  const number = Number(/-(\d+)$/.exec(found.code!)?.[1]);
  return Object.assign(new UserError(found.message), { problem: found, code: found.code!.startsWith(prefix) ? number : undefined });
}

/** Anything thrown, ready to show. The technical text only goes to the console. */
export function friendly(e: unknown): Problem {
  const found = explain(e);
  console.warn(`[aterriza] ${found.code ?? "-"}`, found.detail ?? found.message, e);
  return found;
}

function explain(e: unknown): Problem {
  if (e instanceof UserError) return (e as UserError & { problem?: Problem }).problem ?? { message: e.message };
  const text = e instanceof Error ? e.message : String(e);
  const name = e instanceof Error ? e.name : "";
  const detail = text.slice(0, 600);
  if (!navigator.onLine) {
    return problem("N-01", [["No tienes internet.", "You are offline."], ["Conéctate e inténtalo otra vez.", "Connect and try again."]], detail);
  }
  if (name === "NotAllowedError" || /timed out or was not allowed/i.test(text)) {
    return problem("H-01", [["No se confirmó la huella o el rostro.", "Fingerprint or face was not confirmed."], ["Vuelve a intentarlo y acepta el aviso de tu equipo.", "Try again and accept your device's prompt."]]);
  }
  if (name === "SecurityError") {
    return problem("H-02", [["Tu llave no sirve en esta dirección web.", "Your passkey does not work on this web address."], ["Abre Aterriza en la misma dirección donde creaste la cuenta.", "Open Aterriza at the address where you created the account."]], detail);
  }
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(text)) {
    return problem("N-02", [["No pudimos conectar con el servicio.", "We could not reach the service."], ["Revisa tu internet y espera unos segundos.", "Check your connection and wait a few seconds."]], detail);
  }
  if (name === "TimeoutError" || name === "AbortError") {
    return problem("N-03", [["La respuesta demoró demasiado.", "The answer took too long."], ["Actualiza antes de repetir, por si ya se completó.", "Reload before repeating, in case it went through."]], detail);
  }
  return (
    describe(text, {}, "X") ??
    problem("X-00", [["Algo falló y no sabemos qué fue.", "Something failed and we do not know what."], ["Inténtalo otra vez. Si se repite, dile este código al organizador.", "Try again. If it repeats, tell the organizer this code."]], detail)
  );
}
