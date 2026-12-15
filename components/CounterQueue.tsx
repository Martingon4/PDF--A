"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ExternalLink,
  Loader2,
  Printer,
  QrCode,
  Smartphone,
} from "lucide-react";
import { PrintTypeTag } from "@/components/Marks";
import { formatMXN } from "@/lib/pricing";
import type { OrderSummary, PaymentMethod } from "@/lib/types";
import { usePolling } from "@/lib/usePolling";

type Row = OrderSummary & { expired?: boolean };

const time = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }) : "";

const pages = (n: number) => `${n} ${n === 1 ? "página" : "páginas"}`;

function MethodIcon({ method }: { method?: PaymentMethod }) {
  const Icon = method === "push" ? Smartphone : QrCode;
  return <Icon className="size-4 shrink-0" aria-hidden />;
}

export function CounterQueue() {
  const { data, error, refresh } = usePolling<{ orders: Row[] }>("/api/orders", 2000);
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
        const t = setTimeout(() => setFresh(new Set()), 6000);
        seen.current = ids;
        return () => clearTimeout(t);
      }
    }
    seen.current = ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="angosta text-[2.75rem] font-extrabold leading-[0.95] tracking-tight">
            Cola de impresión
          </h1>
          <p className="mt-2 text-sm text-tinta-suave">
            Cada orden aparece aquí en cuanto CoDi confirma el pago.
          </p>
        </div>
        <p
          className={`flex items-center gap-2 text-sm font-semibold ${
            error ? "text-magenta" : "text-verde-tinta"
          }`}
          role="status"
        >
          <span
            className={`size-2.5 rounded-full ${error ? "bg-magenta" : "latido bg-verde"}`}
            aria-hidden
          />
          {error ? "Sin conexión, reintentando" : "Actualizando en vivo"}
        </p>
      </div>

      <section className="mt-8" aria-labelledby="listas">
        <h2 id="listas" className="flex items-baseline gap-2 text-lg font-bold">
          Por imprimir
          <span className="text-tinta-suave">{paid.length}</span>
        </h2>
        {!data && !error ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-tinta-suave">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Cargando órdenes
          </p>
        ) : paid.length === 0 ? (
          <p className="mt-4 rounded-md border-2 border-dashed border-tinta/15 px-4 py-8 text-center text-sm text-tinta-suave">
            No hay impresiones pendientes. Las órdenes pagadas aparecerán aquí.
          </p>
        ) : (
          <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {paid.map((o) => (
              <PaidTicket key={o.id} order={o} isNew={fresh.has(o.id)} onDone={refresh} />
            ))}
          </ul>
        )}
      </section>

      <Collapsible title="Esperando pago" count={pending.length} defaultOpen>
        {pending.length === 0 ? (
          <p className="px-4 py-4 text-sm text-tinta-suave">No hay cobros esperando pago.</p>
        ) : (
          <ul className="divide-y divide-linea">
            {pending.map((o) => (
              <li
                key={o.id}
                className={`flex items-center gap-4 px-4 py-3 text-sm ${o.expired ? "text-tinta-suave" : ""}`}
              >
                <span className="angosta w-14 text-xl font-extrabold">{o.turno}</span>
                <span className="min-w-0 flex-1 truncate">{o.fileName}</span>
                <span className="hidden items-center gap-1.5 text-tinta-suave md:flex">
                  <MethodIcon method={o.paymentMethod} />
                  {o.paymentMethod === "push"
                    ? `Celular que termina en ${o.phoneLast4 ?? ""}`
                    : "Código QR"}
                </span>
                <span className="hidden sm:inline">{formatMXN(o.amount)}</span>
                {o.expired ? (
                  <span className="w-28 text-right">Código vencido</span>
                ) : (
                  <span className="flex w-28 items-center justify-end gap-1.5 font-semibold text-amarillo-tinta">
                    <span className="latido size-2 rounded-full bg-amarillo" aria-hidden />
                    Esperando
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Collapsible>

      <Collapsible title="Entregadas" count={printed.length}>
        {printed.length === 0 ? (
          <p className="px-4 py-4 text-sm text-tinta-suave">Todavía no se entrega ninguna orden.</p>
        ) : (
          <ul className="divide-y divide-linea">
            {printed.map((o) => (
              <li key={o.id} className="flex items-center gap-4 px-4 py-3 text-sm text-tinta-suave">
                <span className="angosta w-14 text-xl font-extrabold">{o.turno}</span>
                <span className="min-w-0 flex-1 truncate">{o.fileName}</span>
                <span className="flex items-center gap-1">
                  <Check className="size-4 text-verde" aria-hidden />
                  {time(o.printedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Collapsible>
    </div>
  );
}

function PaidTicket({
  order,
  isNew,
  onDone,
}: {
  order: Row;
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
      setError(e instanceof Error ? e.message : "No se pudo imprimir.");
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
        throw new Error(j.error ?? "No se pudo marcar como entregada.");
      }
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sin conexión. Inténtalo de nuevo.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className={isNew ? "imprimir" : ""} style={{ "--muesca": "var(--color-papel)" } as React.CSSProperties}>
      <article
        className={`boleto h-full ${isNew ? "outline-3 outline-offset-4 outline-verde/60" : ""}`}
        aria-label={`Turno ${order.turno}`}
      >
        <div className="flex items-center justify-between rounded-t-[10px] bg-verde px-4 py-2 text-sm font-bold text-white">
          <span className="flex items-center gap-1.5">
            <Check className="size-4" strokeWidth={3} aria-hidden />
            {isNew ? "Pago nuevo" : "Pagado"}
          </span>
          <span className="font-semibold">{time(order.paidAt)}</span>
        </div>

        <div className="px-4 pb-4 pt-3">
          <div className="flex items-start justify-between gap-3">
            <p className="angosta text-6xl font-black leading-[0.85] tracking-tight">{order.turno}</p>
            <PrintTypeTag printType={order.printType} />
          </div>
          <p className="mt-3 truncate text-sm font-semibold" title={order.fileName}>
            {order.fileName}
          </p>
          <p className="mt-0.5 text-sm text-tinta-suave">
            {pages(order.pageCount)}, {formatMXN(order.amountPaid ?? order.amount)}
            {order.isDemoMode && " en modo demo"}
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-[13px] text-tinta-suave">
            <MethodIcon method={order.paymentMethod} />
            {order.paymentMethod === "push" ? "Pagó desde su celular" : "Pagó con código QR"}
          </p>
          {error && <p className="mt-2 text-sm text-magenta">{error}</p>}
        </div>

        <div className="boleto-perforacion flex flex-wrap gap-2 px-4 py-4">
          <button
            onClick={print}
            disabled={busy !== null}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-magenta px-3 py-2.5 text-sm font-bold text-white hover:bg-magenta-oscuro disabled:opacity-60"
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
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-linea px-3 py-2.5 text-sm font-semibold hover:border-tinta/40"
          >
            <ExternalLink className="size-4" aria-hidden />
            Ver PDF
          </a>
          <button
            onClick={deliver}
            disabled={busy !== null}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border-2 border-verde px-3 py-2 text-sm font-bold text-verde-tinta hover:bg-verde-claro disabled:opacity-60"
          >
            {busy === "deliver" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Check className="size-4" aria-hidden />
            )}
            Marcar como entregada
          </button>
        </div>
      </article>
    </li>
  );
}

function Collapsible({
  title,
  count,
  defaultOpen = false,
  children,
}: {
  title: string;
  count: number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group hoja mt-8 overflow-hidden">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-base font-bold [&::-webkit-details-marker]:hidden">
        {title}
        <span className="font-semibold text-tinta-suave">{count}</span>
        <ChevronDown
          className="ml-auto size-5 text-tinta-suave transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="border-t border-linea">{children}</div>
    </details>
  );
}
