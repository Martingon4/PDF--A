"use client";

import { useEffect, useRef, useState } from "react";
import {
  CheckCheck,
  ChevronDown,
  Clock,
  ExternalLink,
  FileText,
  Inbox,
  Loader2,
  Printer,
  Wifi,
  WifiOff,
} from "lucide-react";
import { formatMXN, PRINT_TYPE_LABEL } from "@/lib/pricing";
import type { OrderSummary } from "@/lib/types";
import { usePolling } from "@/lib/usePolling";

const time = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })
    : "—";

export function CounterQueue() {
  const { data, error, refresh } = usePolling<{
    orders: (OrderSummary & { expired?: boolean })[];
  }>(
    "/api/orders",
    2000,
  );
  const orders = data?.orders ?? [];
  const paid = orders
    .filter((o) => o.status === "PAGADO")
    .sort((a, b) => (a.paidAt ?? "").localeCompare(b.paidAt ?? ""));
  const pending = orders.filter((o) => o.status === "PENDIENTE");
  const printed = orders.filter((o) => o.status === "IMPRESA");

  // Resalta las órdenes pagadas que llegaron desde la última consulta.
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!data) return;
    const ids = new Set(paid.map((o) => o.id));
    if (seen.current) {
      const incoming = [...ids].filter((id) => !seen.current!.has(id));
      if (incoming.length) {
        setFresh(new Set(incoming));
        const t = setTimeout(() => setFresh(new Set()), 4000);
        seen.current = ids;
        return () => clearTimeout(t);
      }
    }
    seen.current = ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Cola de impresión</h1>
          <p className="text-sm text-slate-500">
            Las órdenes aparecen aquí en cuanto CoDi confirma el pago.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
            error ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {error ? (
            <WifiOff className="size-3.5" aria-hidden />
          ) : (
            <Wifi className="size-3.5" aria-hidden />
          )}
          {error ? "Sin conexión" : "En vivo"}
        </span>
      </div>

      <section>
        <SectionTitle color="emerald" count={paid.length}>
          Listas para imprimir
        </SectionTitle>
        {!data && !error ? (
          <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Cargando…
          </div>
        ) : paid.length === 0 ? (
          <Empty>Sin órdenes pagadas por ahora.</Empty>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {paid.map((o) => (
              <PaidCard key={o.id} order={o} isNew={fresh.has(o.id)} onDone={refresh} />
            ))}
          </ul>
        )}
      </section>

      <Collapsible
        title="Pendientes de pago"
        count={pending.length}
        color="amber"
        defaultOpen
      >
        {pending.length === 0 ? (
          <Empty>No hay cobros pendientes.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {pending.map((o) => {
              const expired = o.expired;
              return (
                <li key={o.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                  <span className="font-mono font-semibold text-slate-700">#{o.turno}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-600">{o.fileName}</span>
                  <span className="tabular-nums text-slate-500">{formatMXN(o.amount)}</span>
                  {expired ? (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                      QR expirado
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                      <span className="size-1.5 animate-pulse rounded-full bg-amber-500" />
                      Esperando pago
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Collapsible>

      <Collapsible title="Entregadas" count={printed.length} color="slate">
        {printed.length === 0 ? (
          <Empty>Aún no se ha entregado ninguna orden.</Empty>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
            {printed.map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-4 py-3 text-sm text-slate-500">
                <CheckCheck className="size-4 text-slate-400" aria-hidden />
                <span className="font-mono font-semibold">#{o.turno}</span>
                <span className="min-w-0 flex-1 truncate">{o.fileName}</span>
                <span className="tabular-nums">{time(o.printedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Collapsible>
    </div>
  );
}

function PaidCard({
  order,
  isNew,
  onDone,
}: {
  order: OrderSummary;
  isNew: boolean;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState<"print" | "deliver" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileUrl = `/api/orders/${order.id}/file`;

  const print = async () => {
    setBusy("print");
    setError(null);
    try {
      const res = await fetch(fileUrl);
      if (!res.ok) throw new Error("No se pudo descargar el PDF.");
      const blobUrl = URL.createObjectURL(await res.blob());
      const frame = document.createElement("iframe");
      frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
      frame.src = blobUrl;
      frame.onload = () => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
        } catch {
          window.open(blobUrl, "_blank", "noopener");
        }
        setTimeout(() => {
          frame.remove();
          URL.revokeObjectURL(blobUrl);
        }, 60_000);
      };
      document.body.appendChild(frame);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al imprimir.");
    } finally {
      setBusy(null);
    }
  };

  const deliver = async () => {
    setBusy("deliver");
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "IMPRESA" }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? "No se pudo actualizar.");
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de red.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <li
      className={`pp-pop rounded-2xl border bg-white p-4 shadow-sm transition ${
        isNew ? "border-emerald-400 ring-4 ring-emerald-100" : "border-emerald-200"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-mono text-3xl font-bold tracking-tight text-emerald-700">
            #{order.turno}
          </p>
          {isNew && (
            <span className="mt-1 inline-block rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">
              Nuevo pago
            </span>
          )}
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
            order.printType === "color"
              ? "bg-fuchsia-50 text-fuchsia-700"
              : "bg-slate-100 text-slate-700"
          }`}
        >
          {order.printType === "color" ? "Color" : "B/N"}
        </span>
      </div>

      <p className="mt-3 flex items-center gap-2 text-sm font-medium">
        <FileText className="size-4 shrink-0 text-red-500" aria-hidden />
        <span className="truncate" title={order.fileName}>
          {order.fileName}
        </span>
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        <span>
          {order.pageCount} {order.pageCount === 1 ? "página" : "páginas"} ·{" "}
          {PRINT_TYPE_LABEL[order.printType]}
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3" aria-hidden /> Pagado {time(order.paidAt)}
        </span>
        <span className="tabular-nums">
          {formatMXN(order.amountPaid ?? order.amount)}
          {order.isDemoMode && " (demo)"}
        </span>
      </p>

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={print}
          disabled={busy !== null}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          {busy === "print" ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Printer className="size-4" aria-hidden />
          )}
          Imprimir
        </button>
        <a
          href={fileUrl}
          target="_blank"
          rel="noopener"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <ExternalLink className="size-4" aria-hidden />
          Ver PDF
        </a>
        <button
          onClick={deliver}
          disabled={busy !== null}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {busy === "deliver" ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <CheckCheck className="size-4" aria-hidden />
          )}
          Marcar como entregada
        </button>
      </div>
    </li>
  );
}

const DOT: Record<string, string> = {
  emerald: "bg-emerald-500",
  amber: "bg-amber-500",
  slate: "bg-slate-400",
};

function SectionTitle({
  children,
  count,
  color,
}: {
  children: React.ReactNode;
  count: number;
  color: keyof typeof DOT;
}) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
      <span className={`size-2 rounded-full ${DOT[color]}`} />
      {children}
      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
        {count}
      </span>
    </h2>
  );
}

function Collapsible({
  title,
  count,
  color,
  defaultOpen = false,
  children,
}: {
  title: string;
  count: number;
  color: keyof typeof DOT;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group">
      <summary className="mb-3 flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-slate-700">
        <span className={`size-2 rounded-full ${DOT[color]}`} />
        {title}
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
          {count}
        </span>
        <ChevronDown
          className="size-4 text-slate-400 transition group-open:rotate-180"
          aria-hidden
        />
      </summary>
      {children}
    </details>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-6 text-sm text-slate-500">
      <Inbox className="size-4" aria-hidden />
      {children}
    </div>
  );
}
