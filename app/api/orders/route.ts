import { connection } from "next/server";
import { PDFDocument } from "pdf-lib";
import { createCodiQr, PeyError } from "@/lib/pey";
import {
  isExpired,
  listOrders,
  newOrderId,
  nextTurno,
  saveOrder,
  toSummary,
} from "@/lib/orders";
import {
  computeAmount,
  MAX_FILE_BYTES,
  QR_EXPIRATION_SECONDS,
} from "@/lib/pricing";
import type { Order, PrintType } from "@/lib/types";

export async function GET(request: Request) {
  await connection();
  try {
    const orders = await listOrders();
    const url = new URL(request.url);
    if (url.searchParams.get("summary") === "1") {
      return Response.json({
        ready: orders.filter((o) => o.status === "PAGADO").length,
      });
    }
    return Response.json({
      orders: orders.map((o) => ({ ...o, expired: isExpired(o) })),
    });
  } catch (err) {
    console.error("[ordenes:listar]", err);
    const sinRedis = err instanceof Error && err.message.startsWith("Faltan");
    return Response.json(
      {
        error: sinRedis
          ? "Redis no está configurado en el servidor."
          : "No se pudieron cargar las órdenes.",
      },
      { status: 500 },
    );
  }
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, "_")
    .trim()
    .slice(0, 120);
  return cleaned || "documento.pdf";
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const file = form.get("file");
  const printTypeRaw = form.get("printType");
  const isDemoMode = form.get("isDemoMode") === "true";

  if (!(file instanceof File)) {
    return Response.json({ error: "Falta el archivo PDF." }, { status: 400 });
  }
  if (file.size === 0 || file.size > MAX_FILE_BYTES) {
    return Response.json(
      { error: "El PDF debe pesar menos de 4 MB." },
      { status: 413 },
    );
  }
  if (printTypeRaw !== "bw" && printTypeRaw !== "color") {
    return Response.json(
      { error: "Tipo de impresión inválido." },
      { status: 400 },
    );
  }
  const printType: PrintType = printTypeRaw;

  // Se recuentan las páginas en el servidor: el precio no debe depender de datos del cliente.
  const bytes = new Uint8Array(await file.arrayBuffer());
  const header = new TextDecoder().decode(bytes.slice(0, 5));
  if (header !== "%PDF-") {
    return Response.json(
      { error: "El archivo no es un PDF válido." },
      { status: 400 },
    );
  }
  let pageCount: number;
  try {
    const pdf = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    pageCount = pdf.getPageCount();
  } catch {
    return Response.json(
      { error: "No pudimos leer el PDF. Intenta con otro archivo." },
      { status: 400 },
    );
  }
  if (pageCount < 1 || pageCount > 500) {
    return Response.json(
      { error: "El PDF debe tener entre 1 y 500 páginas." },
      { status: 400 },
    );
  }

  const amount = computeAmount(pageCount, printType, isDemoMode);
  const fileName = sanitizeFileName(file.name);

  try {
    const { turno, numRef } = await nextTurno();
    const qr = await createCodiQr({
      amount,
      concept: `PrintPass ${turno} ${pageCount}p ${printType === "bw" ? "BN" : "Color"}`,
      expiration: QR_EXPIRATION_SECONDS,
      numRef,
    });

    const now = new Date();
    const order: Order = {
      id: newOrderId(),
      turno,
      numRef,
      fileName,
      fileSize: file.size,
      pageCount,
      printType,
      isDemoMode,
      amount,
      status: "PENDIENTE",
      peyPaymentId: qr.id,
      qrData: qr.qrString,
      expiresAt: new Date(
        now.getTime() + QR_EXPIRATION_SECONDS * 1000,
      ).toISOString(),
      createdAt: now.toISOString(),
      paidAt: null,
      printedAt: null,
      peyTransactionId: null,
      amountPaid: null,
    };

    await saveOrder(order, Buffer.from(bytes).toString("base64"));

    return Response.json(
      { order: { ...toSummary(order), qrData: order.qrData } },
      { status: 201 },
    );
  } catch (err) {
    if (err instanceof PeyError) {
      console.error("[ordenes:crear] error de Pey", err.status, err.body);
      return Response.json(
        { error: `No se pudo generar el cobro CoDi: ${err.message}` },
        { status: err.status === 503 ? 503 : 502 },
      );
    }
    console.error("[ordenes:crear]", err);
    return Response.json(
      { error: "Error interno al crear la orden." },
      { status: 500 },
    );
  }
}
