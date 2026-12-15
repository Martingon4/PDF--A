import "server-only";
import { createCodiPush, createCodiQr, PeyError } from "./pey";
import { allowPushTo } from "./orders";
import { QR_EXPIRATION_SECONDS } from "./pricing";
import type { PaymentMethod, PrintType } from "./types";

export interface ChargeInput {
  method: PaymentMethod;
  phone: string | null;
  amount: number;
  turno: string;
  numRef: string;
  pageCount: number;
  printType: PrintType;
}

export interface ChargeResult {
  paymentMethod: PaymentMethod;
  peyPaymentId: string;
  qrData: string;
  phoneLast4: string | null;
  expiresAt: string;
}

/**
 * Acepta "55 1234 5678", "+52 55 1234 5678" o "5512345678" y regresa los 10 dígitos,
 * o null si no es un celular válido de México.
 */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("52")) digits = digits.slice(2);
  if (digits.length === 13 && digits.startsWith("521")) digits = digits.slice(3);
  return /^\d{10}$/.test(digits) ? digits : null;
}

/** Genera el cobro en Pey con el método elegido. */
export async function createCharge(input: ChargeInput): Promise<ChargeResult> {
  const concept = `PrintPass ${input.turno} ${input.pageCount}p ${
    input.printType === "bw" ? "BN" : "Color"
  }`;
  const expiresAt = new Date(Date.now() + QR_EXPIRATION_SECONDS * 1000).toISOString();

  if (input.method === "push") {
    if (!input.phone) throw new PeyError("Escribe un celular de 10 dígitos.", 400);
    if (!(await allowPushTo(input.phone))) {
      throw new PeyError(
        "Ya enviamos varios cobros a ese celular. Espera 15 minutos o paga con QR.",
        429,
      );
    }
    const push = await createCodiPush({
      amount: input.amount,
      concept,
      expiration: QR_EXPIRATION_SECONDS,
      numRef: input.numRef,
      phoneNumber: input.phone,
    });
    return {
      paymentMethod: "push",
      peyPaymentId: push.transactionId,
      qrData: "",
      phoneLast4: input.phone.slice(-4),
      expiresAt,
    };
  }

  const qr = await createCodiQr({
    amount: input.amount,
    concept,
    expiration: QR_EXPIRATION_SECONDS,
    numRef: input.numRef,
  });
  return {
    paymentMethod: "qr",
    peyPaymentId: qr.id,
    qrData: qr.qrString,
    phoneLast4: null,
    expiresAt,
  };
}

/** Respuesta HTTP para un error al generar el cobro. */
export function chargeErrorResponse(err: unknown, logTag: string): Response {
  if (err instanceof PeyError) {
    console.error(`[${logTag}] error de Pey`, err.status, err.body);
    if (err.status === 400 || err.status === 429) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    return Response.json(
      { error: `No se pudo generar el cobro CoDi: ${err.message}` },
      { status: err.status === 503 ? 503 : 502 },
    );
  }
  console.error(`[${logTag}]`, err);
  return Response.json({ error: "Error interno al generar el cobro." }, { status: 500 });
}
