import type { NextRequest } from "next/server";
import { chargeErrorResponse, createCharge, normalizePhone } from "@/lib/charges";
import { getOrder, indexCharge, nextNumRef, toSummary, updateOrder } from "@/lib/orders";
import type { PaymentMethod } from "@/lib/types";

/**
 * Genera un cobro nuevo para una orden que sigue pendiente: cambia de QR a notificación
 * (o al revés), reenvía a otro celular o renueva un código vencido. El turno no cambia.
 */
export async function POST(request: NextRequest, ctx: RouteContext<"/api/orders/[id]/cobro">) {
  const { id } = await ctx.params;
  let body: { method?: unknown; phone?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const method: PaymentMethod = body.method === "push" ? "push" : "qr";
  const phone = method === "push" ? normalizePhone(body.phone) : null;
  if (method === "push" && !phone) {
    return Response.json(
      { error: "Escribe un celular de 10 dígitos, por ejemplo 55 1234 5678." },
      { status: 400 },
    );
  }

  const order = await getOrder(id);
  if (!order) {
    return Response.json({ error: "Orden no encontrada." }, { status: 404 });
  }
  if (order.status !== "PENDIENTE") {
    return Response.json({ error: "Esta orden ya está pagada." }, { status: 409 });
  }

  try {
    // Referencia nueva para que el pago de este cobro no se confunda con el anterior.
    const numRef = await nextNumRef();
    const charge = await createCharge({
      method,
      phone,
      amount: order.amount,
      turno: order.turno,
      numRef,
      pageCount: order.pageCount,
      printType: order.printType,
    });
    // Los índices del cobro anterior se conservan: si el cliente ya lo había pagado,
    // el webhook igual encuentra la orden.
    Object.assign(order, charge, { numRef });
    await updateOrder(order);
    await indexCharge(order);
    return Response.json({ order: { ...toSummary(order), qrData: order.qrData } });
  } catch (err) {
    return chargeErrorResponse(err, "ordenes:cobro");
  }
}
