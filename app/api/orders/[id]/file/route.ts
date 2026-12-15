import type { NextRequest } from "next/server";
import { getOrder, getOrderFile } from "@/lib/orders";

export async function GET(
  _request: NextRequest,
  ctx: RouteContext<"/api/orders/[id]/file">,
) {
  const { id } = await ctx.params;
  const order = await getOrder(id);
  if (!order) {
    return Response.json({ error: "Orden no encontrada." }, { status: 404 });
  }
  // El documento solo se entrega al mostrador cuando la orden ya está pagada.
  if (order.status === "PENDIENTE") {
    return Response.json(
      { error: "La orden aún no está pagada." },
      { status: 402 },
    );
  }
  const base64 = await getOrderFile(id);
  if (!base64) {
    return Response.json({ error: "El archivo ya expiró." }, { status: 410 });
  }
  const bytes = Buffer.from(base64, "base64");
  const asciiName = order.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "");
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(bytes.length),
      "Content-Disposition": `inline; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(order.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
