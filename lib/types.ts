export type PrintType = "bw" | "color";

export type OrderStatus = "PENDIENTE" | "PAGADO" | "IMPRESA";

/** qr = el cliente escanea un código; push = el cobro llega a la app de su banco. */
export type PaymentMethod = "qr" | "push";

export interface Order {
  id: string;
  turno: string;
  numRef: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  printType: PrintType;
  isDemoMode: boolean;
  amount: number;
  status: OrderStatus;
  /** Las órdenes creadas antes de existir este campo son de QR. */
  paymentMethod?: PaymentMethod;
  /** Solo los últimos 4 dígitos del celular; el número completo no se guarda. */
  phoneLast4?: string | null;
  /** Id del QR en Pey, o id de transacción de la notificación. */
  peyPaymentId: string;
  /** Contenido del QR. Vacío en cobros por notificación. */
  qrData: string;
  expiresAt: string;
  createdAt: string;
  paidAt: string | null;
  printedAt: string | null;
  peyTransactionId: string | null;
  amountPaid: number | null;
}

/** Forma de la orden que se envía a la lista del mostrador (sin el contenido del QR). */
export type OrderSummary = Omit<Order, "qrData">;
