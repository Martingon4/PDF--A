"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Loader2,
  Palette,
  QrCode,
  RotateCcw,
  Upload,
  Zap,
} from "lucide-react";
import {
  computeAmount,
  formatMXN,
  MAX_FILE_BYTES,
  PRICE_PER_PAGE,
  PRINT_TYPE_LABEL,
} from "@/lib/pricing";
import type { Order, PrintType } from "@/lib/types";
import { usePolling } from "@/lib/usePolling";

const STORAGE_KEY = "printpass:currentOrder";

interface SelectedFile {
  file: File;
  pageCount: number;
}

async function countPages(file: File): Promise<number> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.load(await file.arrayBuffer(), {
    ignoreEncryption: true,
    updateMetadata: false,
  });
  return pdf.getPageCount();
}

export function ClientFlow() {
  const [selected, setSelected] = useState<SelectedFile | null>(null);
  const [printType, setPrintType] = useState<PrintType>("bw");
  const [isDemoMode, setIsDemoMode] = useState(true);
  const [reading, setReading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [initialOrder, setInitialOrder] = useState<Order | null>(null);

  // Retoma una orden en curso (por ejemplo, al volver de la app del banco).
  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setOrderId(saved);
  }, []);

  const { data, error: pollError } = usePolling<{ order: Order }>(
    orderId ? `/api/orders/${orderId}` : null,
    2000,
  );
  const order = data?.order?.id === orderId ? data.order : initialOrder;

  // Olvida una orden guardada que el servidor ya no reconoce.
  useEffect(() => {
    if (pollError === "Orden no encontrada.") {
      window.localStorage.removeItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOrderId(null);
      setInitialOrder(null);
    }
  }, [pollError]);

  const handleFile = useCallback(async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("Solo aceptamos archivos PDF.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("El PDF pesa más de 4 MB. Comprímelo e intenta de nuevo.");
      return;
    }
    setReading(true);
    try {
      const pageCount = await countPages(file);
      setSelected({ file, pageCount });
    } catch {
      setError("No pudimos leer ese PDF. ¿Está dañado o protegido?");
    } finally {
      setReading(false);
    }
  }, []);

  const pay = async () => {
    if (!selected) return;
    setCreating(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", selected.file);
      form.append("printType", printType);
      form.append("isDemoMode", String(isDemoMode));
      const res = await fetch("/api/orders", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "No se pudo crear el cobro.");
      setInitialOrder(json.order);
      setOrderId(json.order.id);
      window.localStorage.setItem(STORAGE_KEY, json.order.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error de red.");
    } finally {
      setCreating(false);
    }
  };

  const reset = () => {
    window.localStorage.removeItem(STORAGE_KEY);
    setOrderId(null);
    setInitialOrder(null);
    setSelected(null);
    setError(null);
  };

  if (orderId && order) {
    if (order.status === "PENDIENTE") {
      return <WaitingForPayment order={order} onCancel={reset} />;
    }
    return <PaymentConfirmed order={order} onNew={reset} />;
  }
  if (orderId && !order) {
    return (
      <Card>
        <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
          <Loader2 className="size-5 animate-spin" aria-hidden />
          Cargando tu orden…
        </div>
        <button onClick={reset} className="mx-auto block text-sm text-slate-500 underline">
          Empezar de nuevo
        </button>
      </Card>
    );
  }

  const amount = selected
    ? computeAmount(selected.pageCount, printType, isDemoMode)
    : 0;
  const realAmount = selected
    ? computeAmount(selected.pageCount, printType, false)
    : 0;

  return (
    <div className="space-y-4">
      <Card>
        <h1 className="text-xl font-semibold tracking-tight">Imprime tu PDF</h1>
        <p className="mt-1 text-sm text-slate-500">
          Súbelo, paga con CoDi desde tu app del banco y recógelo en el mostrador. Sin
          cuenta, sin efectivo.
        </p>

        <DropZone
          onFile={handleFile}
          busy={reading}
          selected={selected}
          onClear={() => setSelected(null)}
        />

        {error && (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {error}
          </p>
        )}
      </Card>

      {selected && (
        <Card className="pp-pop">
          <h2 className="text-sm font-semibold text-slate-700">Tipo de impresión</h2>
          <div className="mt-3 grid grid-cols-2 gap-3" role="radiogroup">
            {(["bw", "color"] as const).map((t) => {
              const active = printType === t;
              return (
                <button
                  key={t}
                  role="radio"
                  aria-checked={active}
                  onClick={() => setPrintType(t)}
                  className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                    active
                      ? "border-indigo-600 bg-indigo-50 ring-1 ring-indigo-600"
                      : "border-slate-200 hover:border-slate-300"
                  }`}
                >
                  <span className="flex items-center gap-2 text-sm font-medium">
                    {t === "bw" ? (
                      <span className="size-4 rounded-full bg-gradient-to-br from-slate-900 to-slate-400" />
                    ) : (
                      <Palette className="size-4 text-fuchsia-600" aria-hidden />
                    )}
                    {PRINT_TYPE_LABEL[t]}
                  </span>
                  <span className="mt-1 text-xs text-slate-500">
                    {formatMXN(PRICE_PER_PAGE[t])} por página
                  </span>
                </button>
              );
            })}
          </div>

          <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <span>
              <span className="flex items-center gap-1.5 text-sm font-semibold text-amber-900">
                <Zap className="size-4" aria-hidden />
                Modo Demo ($0.01 MXN)
              </span>
              <span className="mt-0.5 block text-xs text-amber-800">
                Cobro real de un centavo, para probar sin gastar.
              </span>
            </span>
            <span className="relative inline-flex shrink-0">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={isDemoMode}
                onChange={(e) => setIsDemoMode(e.target.checked)}
              />
              <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-amber-500 peer-focus-visible:ring-2 peer-focus-visible:ring-amber-600 peer-focus-visible:ring-offset-2" />
              <span className="absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
            </span>
          </label>

          <dl className="mt-4 space-y-1.5 border-t border-slate-100 pt-4 text-sm">
            <Row label="Páginas" value={String(selected.pageCount)} />
            <Row
              label={`${selected.pageCount} × ${formatMXN(PRICE_PER_PAGE[printType])}`}
              value={formatMXN(realAmount)}
              strike={isDemoMode}
            />
            <div className="flex items-baseline justify-between pt-1">
              <dt className="font-medium">Total a pagar</dt>
              <dd className="text-2xl font-semibold tabular-nums">{formatMXN(amount)}</dd>
            </div>
          </dl>

          <button
            onClick={pay}
            disabled={creating}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
          >
            {creating ? (
              <>
                <Loader2 className="size-5 animate-spin" aria-hidden />
                Generando cobro…
              </>
            ) : (
              <>
                <QrCode className="size-5" aria-hidden />
                Pagar con CoDi
              </>
            )}
          </button>
          <p className="mt-2 text-center text-xs text-slate-400">
            0% de comisión · El dinero llega directo a la cuenta del negocio
          </p>
        </Card>
      )}
    </div>
  );
}

function DropZone({
  onFile,
  busy,
  selected,
  onClear,
}: {
  onFile: (f: File | undefined) => void;
  busy: boolean;
  selected: SelectedFile | null;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  if (selected) {
    return (
      <div className="mt-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-red-100 text-red-600">
          <FileText className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{selected.file.name}</p>
          <p className="text-xs text-slate-500">
            {selected.pageCount} {selected.pageCount === 1 ? "página" : "páginas"} ·{" "}
            {(selected.file.size / 1024).toFixed(0)} KB
          </p>
        </div>
        <button
          onClick={onClear}
          className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-200"
        >
          Cambiar
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFile(e.dataTransfer.files?.[0]);
      }}
      className={`mt-4 flex w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-10 transition ${
        over
          ? "border-indigo-500 bg-indigo-50"
          : "border-slate-300 hover:border-indigo-400 hover:bg-slate-50"
      }`}
    >
      {busy ? (
        <Loader2 className="size-8 animate-spin text-indigo-600" aria-hidden />
      ) : (
        <Upload className="size-8 text-indigo-600" aria-hidden />
      )}
      <span className="mt-3 text-sm font-medium">
        {busy ? "Contando páginas…" : "Arrastra tu PDF o toca para elegirlo"}
      </span>
      <span className="mt-1 text-xs text-slate-500">Máximo 4 MB</span>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </button>
  );
}

function useCountdown(target: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return Math.max(0, Math.floor((Date.parse(target) - now) / 1000));
}

function WaitingForPayment({ order, onCancel }: { order: Order; onCancel: () => void }) {
  const remaining = useCountdown(order.expiresAt);
  const expired = remaining === 0;
  const qrWrapper = useRef<HTMLDivElement>(null);

  const downloadQr = () => {
    const canvas = qrWrapper.current?.querySelector("canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `printpass-${order.turno}-codi.png`;
    a.click();
  };

  return (
    <Card className="pp-pop text-center">
      <p className="text-sm text-slate-500">Turno {order.turno}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{formatMXN(order.amount)}</p>
      <p className="mt-1 text-xs text-slate-500">
        {order.pageCount} {order.pageCount === 1 ? "página" : "páginas"} ·{" "}
        {PRINT_TYPE_LABEL[order.printType]}
        {order.isDemoMode && " · Modo Demo"}
      </p>

      <div
        ref={qrWrapper}
        className={`relative mx-auto mt-5 w-fit rounded-2xl border border-slate-200 bg-white p-4 ${
          expired ? "opacity-30" : ""
        }`}
      >
        {order.qrData && (
          <QRCodeCanvas
            value={order.qrData}
            size={240}
            level="M"
            marginSize={2}
            className="block h-auto max-w-full"
            aria-label="Código QR CoDi para pagar"
          />
        )}
      </div>

      {expired ? (
        <div className="mt-5 space-y-3">
          <p className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700">
            <Clock className="size-4" aria-hidden />
            Este QR expiró
          </p>
          <button
            onClick={onCancel}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white hover:bg-indigo-700"
          >
            <RotateCcw className="size-4" aria-hidden />
            Generar un nuevo cobro
          </button>
        </div>
      ) : (
        <>
          <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-700">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-75" />
              <span className="relative inline-flex size-2.5 rounded-full bg-amber-500" />
            </span>
            Esperando pago…
          </p>
          <ol className="mx-auto mt-5 max-w-xs space-y-1.5 text-left text-sm text-slate-600">
            <li>1. Abre la app de tu banco y entra a CoDi®.</li>
            <li>2. Escanea este código y autoriza el pago.</li>
            <li>3. Esta pantalla se actualiza sola en cuanto pagues.</li>
          </ol>
          <p className="mt-4 text-xs text-slate-400 tabular-nums">
            El QR vence en {Math.floor(remaining / 60)}:
            {String(remaining % 60).padStart(2, "0")}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              onClick={downloadQr}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <Download className="size-3.5" aria-hidden />
              Guardar QR
            </button>
            <button
              onClick={onCancel}
              className="rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100"
            >
              Cancelar
            </button>
          </div>
        </>
      )}
    </Card>
  );
}

function PaymentConfirmed({ order, onNew }: { order: Order; onNew: () => void }) {
  const paidAt = order.paidAt ? new Date(order.paidAt) : null;
  const delivered = order.status === "IMPRESA";
  return (
    <Card className="pp-pop border-emerald-200 bg-emerald-50 text-center">
      <CheckCircle2 className="mx-auto size-14 text-emerald-600" aria-hidden />
      <h1 className="mt-3 text-xl font-semibold text-emerald-900">
        {delivered ? "¡Listo! Tu impresión fue entregada." : "¡Pago confirmado!"}
      </h1>
      {!delivered && (
        <p className="mt-1 text-sm text-emerald-800">
          Tu archivo ya está en la cola de impresión.
        </p>
      )}

      <div className="mx-auto mt-5 w-fit rounded-2xl bg-white px-8 py-4 shadow-sm ring-1 ring-emerald-200">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Tu turno</p>
        <p className="font-mono text-5xl font-bold tracking-tight text-emerald-700">
          #{order.turno}
        </p>
      </div>

      <dl className="mx-auto mt-5 max-w-xs space-y-1.5 rounded-xl bg-white p-4 text-left text-sm ring-1 ring-emerald-100">
        <Row label="Archivo" value={order.fileName} truncate />
        <Row
          label="Impresión"
          value={`${order.pageCount} p · ${PRINT_TYPE_LABEL[order.printType]}`}
        />
        <Row label="Pagado" value={formatMXN(order.amountPaid ?? order.amount)} />
        {paidAt && (
          <Row
            label="Hora"
            value={paidAt.toLocaleTimeString("es-MX", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          />
        )}
        {order.peyTransactionId && (
          <Row label="Folio CoDi" value={order.peyTransactionId} truncate mono />
        )}
      </dl>

      <p className="mt-4 text-sm text-emerald-800">
        Muestra tu número de turno en el mostrador para recoger tus hojas.
      </p>
      <button
        onClick={onNew}
        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
      >
        <Upload className="size-4" aria-hidden />
        Imprimir otro archivo
      </button>
    </Card>
  );
}

function Row({
  label,
  value,
  strike,
  truncate,
  mono,
}: {
  label: string;
  value: string;
  strike?: boolean;
  truncate?: boolean;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd
        className={`min-w-0 tabular-nums ${strike ? "text-slate-400 line-through" : ""} ${
          truncate ? "truncate" : ""
        } ${mono ? "font-mono text-xs" : ""}`}
        title={truncate ? value : undefined}
      >
        {value}
      </dd>
    </div>
  );
}

function Card({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 ${className}`}
    >
      {children}
    </section>
  );
}
