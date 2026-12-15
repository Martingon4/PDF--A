import "server-only";
import { getStore } from "./store";
import type { Order, OrderStatus, OrderSummary } from "./types";

// Las órdenes y los archivos duran 3 días: suficiente para la evaluación del jurado
// y lo bastante corto para que los documentos subidos no se acumulen.
export const ORDER_TTL_SECONDS = 60 * 60 * 24 * 3;
const LIST_KEY = "orders:list";
const LIST_MAX = 200;

const orderKey = (id: string) => `order:${id}`;
const fileKey = (id: string) => `order:${id}:file`;
const qrIndexKey = (qrId: string) => `codiqr:${qrId}`;
const pushIndexKey = (transactionId: string) => `codipn:${transactionId}`;
const numRefIndexKey = (numRef: string) => `numref:${numRef}`;
const eventKey = (eventId: string) => `webhook:event:${eventId}`;

export function newOrderId(): string {
  const rand = crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
  return `ord_${Date.now().toString(36)}${rand}`;
}

const counterToNumRef = (n: number) => String(n % 10_000_000 || 1);

/** Número de turno consecutivo que ve el cliente, por ejemplo "A-104". */
export async function nextTurno(): Promise<{ turno: string; numRef: string }> {
  const n = await getStore().incr("turno:counter");
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const letter = letters[Math.floor((n - 1) / 900) % letters.length];
  const num = 100 + ((n - 1) % 900);
  // Para CoDi, numRef debe tener de 1 a 7 dígitos.
  return { turno: `${letter}-${num}`, numRef: counterToNumRef(n) };
}

/** Referencia nueva para un segundo cobro de la misma orden (el turno no cambia). */
export async function nextNumRef(): Promise<string> {
  return counterToNumRef(await getStore().incr("turno:counter"));
}

/** Guarda los índices que usa el webhook para encontrar la orden de un pago. */
export async function indexCharge(order: Order): Promise<void> {
  const store = getStore();
  const key =
    order.paymentMethod === "push" ? pushIndexKey(order.peyPaymentId) : qrIndexKey(order.peyPaymentId);
  if (order.peyPaymentId) await store.set(key, order.id, ORDER_TTL_SECONDS);
  await store.set(numRefIndexKey(order.numRef), order.id, ORDER_TTL_SECONDS);
}

export async function saveOrder(order: Order, fileBase64: string): Promise<void> {
  const store = getStore();
  await store.set(fileKey(order.id), fileBase64, ORDER_TTL_SECONDS);
  await store.set(orderKey(order.id), order, ORDER_TTL_SECONDS);
  await indexCharge(order);
  await store.lpush(LIST_KEY, order.id);
  await store.ltrim(LIST_KEY, 0, LIST_MAX - 1);
}

export async function getOrder(id: string): Promise<Order | null> {
  if (!/^ord_[a-z0-9]+$/.test(id)) return null;
  return getStore().get<Order>(orderKey(id));
}

export async function getOrderFile(id: string): Promise<string | null> {
  if (!/^ord_[a-z0-9]+$/.test(id)) return null;
  return getStore().get<string>(fileKey(id));
}

export async function updateOrder(order: Order): Promise<void> {
  await getStore().set(orderKey(order.id), order, ORDER_TTL_SECONDS);
}

export async function findOrderIdByQr(qrId: string): Promise<string | null> {
  return getStore().get<string>(qrIndexKey(qrId));
}

export async function findOrderIdByPush(transactionId: string): Promise<string | null> {
  return getStore().get<string>(pushIndexKey(transactionId));
}

export async function findOrderIdByNumRef(numRef: string): Promise<string | null> {
  return getStore().get<string>(numRefIndexKey(numRef));
}

/**
 * Limita cuántas notificaciones de cobro puede recibir un mismo celular, para que el
 * formulario público no sirva para mandar cobros repetidos a números ajenos.
 */
export async function allowPushTo(phone: string): Promise<boolean> {
  const digest = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`printpass:${phone}`)),
  ).toString("hex");
  const count = await getStore().incrWithTtl(`pnlimit:${digest}`, 15 * 60);
  return count <= 4;
}

/** Regresa true la primera vez que se ve un id de evento (evita procesar un webhook dos veces). */
export async function claimWebhookEvent(eventId: string): Promise<boolean> {
  return getStore().setNx(eventKey(eventId), 1, ORDER_TTL_SECONDS);
}

export async function releaseWebhookEvent(eventId: string): Promise<void> {
  await getStore().del(eventKey(eventId));
}

export async function listOrders(): Promise<OrderSummary[]> {
  const store = getStore();
  const ids = await store.lrange(LIST_KEY, 0, LIST_MAX - 1);
  const unique = [...new Set(ids)];
  const orders = await store.mget<Order>(unique.map(orderKey));
  return orders
    .filter((o): o is Order => o !== null)
    .map(toSummary)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function toSummary(order: Order): OrderSummary {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { qrData, ...rest } = order;
  return rest;
}

export function isExpired(order: Order | OrderSummary): boolean {
  return order.status === "PENDIENTE" && Date.parse(order.expiresAt) < Date.now();
}

export const VALID_STATUSES: OrderStatus[] = ["PENDIENTE", "PAGADO", "IMPRESA"];
