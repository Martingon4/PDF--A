export type PrintType = "bw" | "color";

export type OrderStatus = "PENDIENTE" | "PAGADO" | "IMPRESA";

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
  peyPaymentId: string;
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
