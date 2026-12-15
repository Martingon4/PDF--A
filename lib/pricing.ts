import type { PrintType } from "./types";

export const PRICE_PER_PAGE: Record<PrintType, number> = {
  bw: 1,
  color: 3,
};

export const DEMO_AMOUNT = 0.01;

/** Tamaño máximo de PDF aceptado. Las funciones de Vercel limitan el cuerpo de la petición a 4.5 MB. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;

export const QR_EXPIRATION_SECONDS = 600;

export function computeAmount(
  pageCount: number,
  printType: PrintType,
  isDemoMode: boolean,
): number {
  if (isDemoMode) return DEMO_AMOUNT;
  return Math.round(pageCount * PRICE_PER_PAGE[printType] * 100) / 100;
}

export function formatMXN(amount: number): string {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
  }).format(amount);
}

export const PRINT_TYPE_LABEL: Record<PrintType, string> = {
  bw: "Blanco y negro",
  color: "Color",
};
