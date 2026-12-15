import "server-only";

/**
 * Cliente ligero para el API CoDi de Pey (https://docs.pey.mx).
 * Implementa los dos cobros que usa PrintPass: QR (POST /codi/qr) y
 * notificación al celular (POST /codi/pn).
 */

export class PeyError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = "PeyError";
  }
}

export interface CreateQrInput {
  /** Monto en MXN, máximo 2 decimales. */
  amount: number;
  /** Concepto corto que ve el pagador en la app de su banco. */
  concept: string;
  /** Segundos hasta que expira el QR. 0 = nunca; si no, al menos 360. */
  expiration: number;
  /** Referencia numérica de 1 a 7 dígitos. */
  numRef: string;
}

export interface CreateQrResult {
  id: string;
  qrString: string;
}

function config() {
  const apiKey = process.env.PEY_API_KEY;
  const baseUrl = (process.env.PEY_API_URL || "https://api.pey.mx").replace(
    /\/+$/,
    "",
  );
  if (!apiKey) {
    throw new PeyError("Falta configurar PEY_API_KEY en el servidor.", 503);
  }
  return { apiKey, baseUrl };
}

/** POST autenticado al API de Pey. Regresa el cuerpo JSON o lanza PeyError. */
async function post(path: string, payload: Record<string, unknown>): Promise<unknown> {
  const { apiKey, baseUrl } = config();
  const numRef = payload.numRef;
  if (typeof numRef !== "string" || !/^\d{1,7}$/.test(numRef)) {
    throw new PeyError("numRef debe tener de 1 a 7 dígitos.", 400);
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
    // Nunca seguir redirecciones con el token Bearer adjunto.
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });

  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  if (!res.ok) {
    const msg =
      (body && typeof body === "object" && "message" in body
        ? String((body as { message: unknown }).message)
        : null) ?? `Pey respondió ${res.status}`;
    throw new PeyError(msg, res.status, body);
  }
  return body;
}

export async function createCodiQr(input: CreateQrInput): Promise<CreateQrResult> {
  if (input.expiration !== 0 && input.expiration < 360) {
    throw new PeyError("expiration debe ser 0 o al menos 360 segundos.", 400);
  }
  const body = await post("/codi/qr", {
    amount: Math.round(input.amount * 100) / 100,
    concept: input.concept,
    expiration: input.expiration,
    numRef: input.numRef,
  });
  const data = body as Partial<CreateQrResult> | null;
  if (!data || typeof data.id !== "string" || typeof data.qrString !== "string") {
    throw new PeyError("Respuesta inesperada de Pey al crear el QR.", 502, body);
  }
  return { id: data.id, qrString: data.qrString };
}

export interface CreatePushInput extends CreateQrInput {
  /** Celular de 10 dígitos con CoDi activado en la app de su banco. */
  phoneNumber: string;
}

export interface CreatePushResult {
  transactionId: string;
  codiId: string;
}

/** Envía un cobro CoDi como notificación a la app bancaria del cliente (POST /codi/pn). */
export async function createCodiPush(input: CreatePushInput): Promise<CreatePushResult> {
  if (!/^\d{10}$/.test(input.phoneNumber)) {
    throw new PeyError("El celular debe tener 10 dígitos.", 400);
  }
  if (input.expiration < 360) {
    throw new PeyError("expiration debe ser de al menos 360 segundos.", 400);
  }
  const data = await post("/codi/pn", {
    amount: Math.round(input.amount * 100) / 100,
    phoneNumber: input.phoneNumber,
    concept: input.concept,
    expiration: input.expiration,
    numRef: input.numRef,
  });
  const body = (data ?? {}) as Partial<CreatePushResult>;
  return {
    transactionId: typeof body.transactionId === "string" ? body.transactionId : "",
    codiId: typeof body.codiId === "string" ? body.codiId : "",
  };
}

/** Contenido de los webhooks de pago recibido (QR y notificación). */
export interface PeyPaymentEvent {
  type: "codi.qr.payment_received" | "codi.pn.payment_received";
  amount: number;
  apiKeyId: string;
  bankAccountId?: string;
  /** Solo viene en pagos de QR. */
  codiQrId?: string;
  concept?: string;
  datePaid: number;
  numRef?: string;
  transactionId: string;
  metadata?: Record<string, unknown>;
}
