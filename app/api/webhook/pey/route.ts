import { Webhook, WebhookVerificationError } from "standardwebhooks";
import {
  claimWebhookEvent,
  findOrderIdByQr,
  getOrder,
  releaseWebhookEvent,
  updateOrder,
} from "@/lib/orders";
import type { PeyQrPaymentEvent } from "@/lib/pey";

/**
 * Recibe los webhooks de Pey (firmados con Standard Webhooks). Con
 * `codi.qr.payment_received` la orden correspondiente pasa a PAGADO.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  const headers = {
    "webhook-id": request.headers.get("webhook-id") ?? "",
    "webhook-timestamp": request.headers.get("webhook-timestamp") ?? "",
    "webhook-signature": request.headers.get("webhook-signature") ?? "",
  };

  const secret = process.env.PEY_WEBHOOK_SECRET;
  let event: Partial<PeyQrPaymentEvent>;
  if (secret) {
    try {
      event = new Webhook(secret).verify(raw, headers) as Partial<PeyQrPaymentEvent>;
    } catch (err) {
      const reason = err instanceof WebhookVerificationError ? err.message : "desconocido";
      console.warn("[webhook] firma inválida:", reason);
      return Response.json({ error: "Firma inválida." }, { status: 401 });
    }
  } else {
    if (process.env.VERCEL_ENV === "production") {
      console.error("[webhook] PEY_WEBHOOK_SECRET no configurado; se rechaza.");
      return Response.json({ error: "Webhook no configurado." }, { status: 500 });
    }
    console.warn("[webhook] PEY_WEBHOOK_SECRET no configurado: sin verificar firma.");
    try {
      event = JSON.parse(raw);
    } catch {
      return Response.json({ error: "JSON inválido." }, { status: 400 });
    }
  }

  if (event.type !== "codi.qr.payment_received") {
    // Se confirman los eventos que no manejamos para que Pey no los reintente.
    return Response.json({ recibido: true, ignorado: event.type ?? null });
  }
  if (!event.codiQrId || !event.transactionId) {
    return Response.json({ error: "Evento incompleto." }, { status: 400 });
  }

  const eventId = headers["webhook-id"] || event.transactionId;
  if (!(await claimWebhookEvent(eventId))) {
    return Response.json({ recibido: true, duplicado: true });
  }

  try {
    const orderId = await findOrderIdByQr(event.codiQrId);
    const order = orderId ? await getOrder(orderId) : null;
    if (!order) {
      console.warn("[webhook] QR sin orden asociada:", event.codiQrId);
      return Response.json({ recibido: true, encontrada: false });
    }

    const paid = Number(event.amount ?? 0);
    if (paid + 1e-9 < order.amount) {
      console.warn(
        `[webhook] pago incompleto para ${order.id}: ${paid} < ${order.amount}`,
      );
      return Response.json({ recibido: true, encontrada: true, pagoIncompleto: true });
    }

    if (order.status === "PENDIENTE") {
      order.status = "PAGADO";
      order.paidAt = event.datePaid
        ? new Date(event.datePaid * 1000).toISOString()
        : new Date().toISOString();
      order.peyTransactionId = event.transactionId;
      order.amountPaid = paid;
      await updateOrder(order);
      console.info(`[webhook] orden ${order.id} (${order.turno}) PAGADA`);
    }
    return Response.json({ recibido: true, encontrada: true });
  } catch (err) {
    // Si no se pudo guardar el cambio, se libera el evento para que Pey lo reintente.
    await releaseWebhookEvent(eventId).catch(() => {});
    console.error("[webhook] error procesando evento", err);
    return Response.json({ error: "Error interno." }, { status: 500 });
  }
}
