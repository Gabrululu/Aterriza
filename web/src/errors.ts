// Contract error codes (see the `Error` enum of each contract) in plain Spanish.
import { config } from "./config";

const market: Record<number, string> = {
  1: "El mercado todavía no está configurado.",
  3: "Revisa el monto.",
  4: "Esa bodega no atiende con ese método.",
  6: "Esa bodega no está inscrita.",
  7: "Esta cuenta ya está inscrita como bodega.",
  8: "La bodega no está activa.",
  9: "No puedes venderte a ti misma.",
  10: "La bodega cambió su tipo de cambio. Revisa el nuevo monto.",
  11: "Supera el máximo por venta. Verifícate para subir tu límite.",
  12: "Supera tu máximo del día.",
  14: "El pedido ya cambió de estado. Actualiza la página.",
  15: "Se venció el plazo.",
  16: "Todavía no se vence el plazo.",
  17: "La garantía no alcanza.",
  18: "Solo la bodega o el organizador pueden poner esa garantía.",
  19: "El círculo está lleno.",
};
const credential: Record<number, string> = {
  1: "El organizador todavía no publica la lista con tu código.",
  2: "Esta persona ya verificó una cuenta.",
  4: "La prueba no es válida para esta cuenta.",
  5: "La lista de inscritos está llena.",
};
const prize: Record<number, string> = {
  1: "Revisa el monto.",
  2: "La fecha de vencimiento ya pasó.",
  4: "Ese premio ya no está disponible.",
  7: "Crea entre 1 y 20 premios a la vez.",
};

export function describeContractError(e: unknown, contractId: string): Error {
  const text = e instanceof Error ? e.message : String(e);
  // The token contract's errors share numbers with ours: recognize them first.
  if (/balance is not sufficient/i.test(text)) return new Error("No tienes saldo suficiente.");
  if (/trustline/i.test(text)) return new Error("Falta activar USDC en la wallet que recibe o paga.");
  const code = /Error\(Contract, #(\d+)\)/.exec(text)?.[1];
  const table =
    contractId === config.deployment.market
      ? market
      : contractId === config.deployment.credential
        ? credential
        : prize;
  const known = code ? table[Number(code)] : undefined;
  if (known) return Object.assign(new Error(known), { code: Number(code) });
  if (e instanceof Error && e.name === "NotAllowedError") {
    return new Error("Cancelaste la huella o el rostro. Puedes intentarlo otra vez.");
  }
  return e instanceof Error ? e : new Error(text);
}
