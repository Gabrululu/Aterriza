// Contract error codes (see the `Error` enum of each contract) in plain Spanish.
import { config } from "./config";
import { UserError, t } from "./i18n";

const market: Record<number, [string, string]> = {
  1: ["El servicio todavía no está listo.", "The service is not ready yet."],
  3: ["Revisa el monto.", "Check the amount."],
  4: ["Esa bodega no paga de esa forma.", "That shop does not pay that way."],
  6: ["Esa bodega no está inscrita.", "That shop is not registered."],
  7: ["Esta cuenta ya está inscrita como bodega.", "This account is already registered as a shop."],
  8: ["La bodega no está activa.", "The shop is not active."],
  9: ["No puedes venderte a ti misma.", "You cannot sell to yourself."],
  10: ["La bodega cambió su precio. Revisa cuánto vas a recibir.", "The shop changed its price. Check how much you will get."],
  11: ["Supera el máximo por venta. Verifícate para subir tu límite.", "Above the maximum per sale. Verify to raise your limit."],
  12: ["Supera tu máximo del día.", "Above your daily maximum."],
  14: ["Esta venta ya cambió. Actualiza la página.", "This sale already changed. Refresh the page."],
  15: ["Se venció el plazo.", "The time limit has passed."],
  16: ["Todavía no se vence el plazo.", "The time limit has not passed yet."],
  17: ["A la bodega no le alcanza su depósito de respaldo para esta venta.", "The shop's security deposit is not enough for this sale."],
  18: ["Solo la bodega o el organizador pueden poner ese depósito.", "Only the shop or the organizer can add that deposit."],
  19: ["Ya no hay cupo para más bodegas.", "There is no room for more shops."],
};
const credential: Record<number, [string, string]> = {
  1: ["El organizador todavía no publica la lista con tu código.", "The organizer has not published the list with your code yet."],
  2: ["Esta persona ya verificó una cuenta.", "This person already verified an account."],
  4: ["No pudimos confirmar tu inscripción con esta cuenta.", "We could not confirm your registration with this account."],
  5: ["La lista de inscritos está llena.", "The registration list is full."],
};
const prize: Record<number, [string, string]> = {
  1: ["Revisa el monto.", "Check the amount."],
  2: ["La fecha de vencimiento ya pasó.", "The expiry date has already passed."],
  4: ["Ese premio ya no está disponible.", "That prize is no longer available."],
  7: ["Crea entre 1 y 20 premios a la vez.", "Create between 1 and 20 prizes at a time."],
};

export function describeContractError(e: unknown, contractId: string): Error {
  const text = e instanceof Error ? e.message : String(e);
  // The token contract's errors share numbers with ours: recognize them first.
  if (/balance is not sufficient/i.test(text)) return new UserError(t("No tienes saldo suficiente.", "Your balance is not enough."));
  if (/trustline/i.test(text)) return new UserError(t("Falta activar los dólares digitales en la billetera.", "Digital dollars need to be enabled in the wallet."));
  const code = /Error\(Contract, #(\d+)\)/.exec(text)?.[1];
  const table =
    contractId === config.deployment.market
      ? market
      : contractId === config.deployment.credential
        ? credential
        : prize;
  const known = code ? table[Number(code)] : undefined;
  if (known) return Object.assign(new UserError(t(...known)), { code: Number(code) });
  return e instanceof Error ? e : new Error(text);
}

/** What to show: our own messages as they are, anything technical as a plain sentence. */
export function friendly(e: unknown): { message: string; detail?: string } {
  if (e instanceof UserError) return { message: e.message };
  const text = e instanceof Error ? e.message : String(e);
  if ((e instanceof Error && e.name === "NotAllowedError") || /timed out or was not allowed/i.test(text)) {
    return {
      message: t(
        "Cancelaste la huella o el rostro. Puedes intentarlo otra vez.",
        "Fingerprint or face was cancelled. You can try again.",
      ),
    };
  }
  return {
    message: t(
      "No se pudo completar. Espera unos segundos e inténtalo otra vez.",
      "That did not work. Wait a few seconds and try again.",
    ),
    detail: text.slice(0, 600),
  };
}
