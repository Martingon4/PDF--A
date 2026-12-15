import type { NextRequest } from "next/server";
import { getOrder, toSummary, updateOrder } from "@/lib/orders";

export async function GET(
  _request: NextRequest,
  ctx: RouteContext<"/api/orders/[id]">,
) {
  const { id } = await ctx.params;
  const order = await getOrder(id);
  if (!order) {
    return Response.json({ error: "Orden no encontrada." }, { status: 404 });
  }
  // El contenido del QR solo sirve mientras la orden espera el pago.
  return Response.json(
    {
      order:
        order.status === "PENDIENTE" ? order : { ...toSummary(order), qrData: "" },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function PATCH(
  request: NextRequest,
  ctx: RouteContext<"/api/orders/[id]">,
) {
  const { id } = await ctx.params;
  let body: { status?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (body.status !== "IMPRESA") {
    return Response.json(
      { error: "Solo se puede marcar la orden como IMPRESA." },
      { status: 400 },
    );
  }

  const order = await getOrder(id);
  if (!order) {
    return Response.json({ error: "Orden no encontrada." }, { status: 404 });
  }
  if (order.status !== "PAGADO") {
    return Response.json(
      { error: "Solo las órdenes pagadas pueden marcarse como entregadas." },
      { status: 409 },
    );
  }

  order.status = "IMPRESA";
  order.printedAt = new Date().toISOString();
  await updateOrder(order);
  return Response.json({ order: toSummary(order) });
}
