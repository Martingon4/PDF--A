"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { AlertCircle, Check, Download, FileText, Loader2, RotateCcw } from "lucide-react";
import { CornerMarks, PrintTypeTag } from "@/components/Marks";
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

const pages = (n: number) => `${n} ${n === 1 ? "página" : "páginas"}`;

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
      setError("Ese archivo no es PDF. Elige un archivo que termine en .pdf.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("El PDF pesa más de 4 MB. Comprímelo e inténtalo de nuevo.");
      return;
    }
    setReading(true);
    try {
      const pageCount = await countPages(file);
      setSelected({ file, pageCount });
    } catch {
      setError("No se pudo leer el PDF. Puede estar dañado o protegido con contraseña.");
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
      setError(e instanceof Error ? e.message : "Sin conexión. Revisa tu internet e inténtalo de nuevo.");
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
      <div className="py-16 text-center">
        <p className="flex items-center justify-center gap-2 text-tinta-suave">
          <Loader2 className="size-5 animate-spin" aria-hidden />
          Cargando tu orden
        </p>
        <button onClick={reset} className="mt-4 text-sm font-semibold text-magenta underline">
          Empezar de nuevo
        </button>
      </div>
    );
  }

  const amount = selected ? computeAmount(selected.pageCount, printType, isDemoMode) : 0;
  const realAmount = selected ? computeAmount(selected.pageCount, printType, false) : 0;

  return (
    <div>
      <h1 className="angosta text-[2.75rem] font-extrabold leading-[0.95] tracking-tight">
        Imprime sin hacer fila
      </h1>
      <p className="mt-3 max-w-[34ch] text-[15px] leading-relaxed text-tinta-suave">
        Sube tu PDF, paga con CoDi desde la app de tu banco y recoge tus hojas en el mostrador
        con tu número de turno.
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
          className="mt-3 flex items-start gap-2 rounded-md border border-magenta/30 bg-magenta-claro px-3 py-2.5 text-sm text-magenta-oscuro"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      {selected && (
        <section className="mt-6" aria-label="Opciones de impresión">
          <fieldset>
            <legend className="text-sm font-semibold">Tipo de impresión</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(["bw", "color"] as const).map((t) => {
                const active = printType === t;
                return (
                  <label
                    key={t}
                    className={`flex cursor-pointer flex-col gap-2 rounded-md border-2 bg-hoja p-3 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-cian ${
                      active ? "border-tinta" : "border-transparent hover:border-linea"
                    }`}
                  >
                    <input
                      type="radio"
                      name="printType"
                      value={t}
                      checked={active}
                      onChange={() => setPrintType(t)}
                      className="sr-only"
                    />
                    <PrintTypeTag printType={t} />
                    <span className="text-sm text-tinta-suave">
                      <span className="font-bold text-tinta">{formatMXN(PRICE_PER_PAGE[t])}</span>{" "}
                      por página
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <label className="mt-3 flex cursor-pointer items-center justify-between gap-4 rounded-md bg-amarillo-claro px-3 py-3">
            <span>
              <span className="block text-sm font-bold text-amarillo-tinta">
                Modo Demo ($0.01 MXN)
              </span>
              <span className="mt-0.5 block text-[13px] leading-snug text-amarillo-tinta/90">
                Es un cobro real de un centavo para probar el flujo completo.
              </span>
            </span>
            <span className="relative inline-flex shrink-0">
              <input
                type="checkbox"
                role="switch"
                className="peer sr-only"
                checked={isDemoMode}
                onChange={(e) => setIsDemoMode(e.target.checked)}
              />
              <span className="h-7 w-12 rounded-full bg-tinta/25 transition-colors peer-checked:bg-tinta peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cian" />
              <span className="absolute left-1 top-1 size-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5 peer-checked:bg-amarillo" />
            </span>
          </label>

          <div className="hoja mt-5 px-4 py-4">
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-tinta-suave">
                  {pages(selected.pageCount)} × {formatMXN(PRICE_PER_PAGE[printType])}
                </dt>
                <dd className={isDemoMode ? "text-tinta-suave line-through" : ""}>
                  {formatMXN(realAmount)}
                </dd>
              </div>
              {isDemoMode && (
                <div className="flex justify-between gap-3">
                  <dt className="text-tinta-suave">Precio de demostración</dt>
                  <dd>{formatMXN(amount)}</dd>
                </div>
              )}
            </dl>
            <div className="mt-3 flex items-end justify-between border-t border-dashed border-linea pt-3">
              <span className="text-sm font-semibold">Total</span>
              <span className="angosta text-4xl font-extrabold leading-none">
                {formatMXN(amount)}
              </span>
            </div>
          </div>

          <button
            onClick={pay}
            disabled={creating}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-[10px] bg-magenta px-4 py-4 text-base font-bold text-white transition-colors hover:bg-magenta-oscuro disabled:opacity-60"
          >
            {creating ? (
              <>
                <Loader2 className="size-5 animate-spin" aria-hidden />
                Generando tu código QR
              </>
            ) : (
              `Pagar ${formatMXN(amount)} con CoDi`
            )}
          </button>
          <p className="mt-2 text-center text-[13px] text-tinta-suave">
            Sin comisión. El pago llega directo al negocio.
          </p>
        </section>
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
      <div className="hoja mt-6 flex items-center gap-3 p-3">
        <span className="grid h-12 w-10 shrink-0 place-items-center rounded-[3px] border border-linea bg-papel text-magenta">
          <FileText className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{selected.file.name}</p>
          <p className="text-[13px] text-tinta-suave">
            <span className="font-semibold text-tinta">{pages(selected.pageCount)}</span>, contadas
            automáticamente
          </p>
        </div>
        <button
          onClick={onClear}
          className="rounded-md px-2.5 py-1.5 text-sm font-semibold text-magenta hover:bg-magenta-claro"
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
      className={`group mt-6 flex w-full items-center gap-4 rounded-md border-2 border-dashed px-4 py-6 text-left transition-colors ${
        over ? "border-magenta bg-magenta-claro" : "border-tinta/25 bg-hoja hover:border-magenta"
      }`}
    >
      <span className="relative grid h-16 w-13 shrink-0 place-items-center rounded-[3px] border border-linea bg-papel">
        {busy ? (
          <Loader2 className="size-6 animate-spin text-magenta" aria-hidden />
        ) : (
          <span className="text-xs font-extrabold text-magenta">PDF</span>
        )}
      </span>
      <span>
        <span className="block text-base font-bold">
          {busy ? "Contando páginas" : "Elige tu PDF"}
        </span>
        <span className="mt-0.5 block text-[13px] text-tinta-suave">
          O arrástralo aquí. Máximo 4 MB.
        </span>
      </span>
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
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="angosta text-[2.25rem] font-extrabold leading-none tracking-tight">
            {expired ? "El código venció" : "Escanea con tu banco"}
          </h1>
          <p className="mt-2 text-sm text-tinta-suave">
            {pages(order.pageCount)} en {PRINT_TYPE_LABEL[order.printType].toLowerCase()}
          </p>
        </div>
        <p className="angosta shrink-0 text-right text-4xl font-extrabold leading-none">
          {formatMXN(order.amount)}
        </p>
      </div>

      <div className="mt-8 flex justify-center">
        <div
          ref={qrWrapper}
          className={`hoja relative p-5 transition-opacity ${expired ? "opacity-25" : ""}`}
        >
          <CornerMarks />
          {order.qrData && (
            <QRCodeCanvas
              value={order.qrData}
              size={232}
              level="M"
              marginSize={1}
              fgColor="#17202a"
              className="block h-auto max-w-full"
              aria-label={`Código QR CoDi para pagar ${formatMXN(order.amount)}`}
            />
          )}
        </div>
      </div>

      {expired ? (
        <div className="mt-8">
          <p className="text-center text-sm text-tinta-suave">
            Los códigos duran 10 minutos. Genera uno nuevo para pagar.
          </p>
          <button
            onClick={onCancel}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-[10px] bg-magenta px-4 py-4 font-bold text-white hover:bg-magenta-oscuro"
          >
            <RotateCcw className="size-4" aria-hidden />
            Generar un código nuevo
          </button>
        </div>
      ) : (
        <>
          <div
            className="mt-6 flex items-center justify-between gap-3 rounded-md bg-amarillo-claro px-3 py-2.5"
            role="status"
          >
            <span className="flex items-center gap-2 text-sm font-bold text-amarillo-tinta">
              <span className="latido size-2.5 rounded-full bg-amarillo" aria-hidden />
              Esperando tu pago
            </span>
            <span className="text-sm text-amarillo-tinta">
              Vence en {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
            </span>
          </div>

          <ol className="mt-5 space-y-2.5 text-sm">
            {[
              "Abre la app de tu banco y entra a CoDi.",
              "Escanea este código y autoriza el pago.",
              "Esta pantalla cambia sola cuando el pago llegue.",
            ].map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="angosta grid size-6 shrink-0 place-items-center rounded-full border border-tinta/30 text-xs font-bold">
                  {i + 1}
                </span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>

          <div className="mt-6 flex gap-2">
            <button
              onClick={downloadQr}
              className="inline-flex items-center gap-1.5 rounded-md border border-linea bg-hoja px-3 py-2 text-sm font-semibold hover:border-tinta/40"
            >
              <Download className="size-4" aria-hidden />
              Guardar código
            </button>
            <button
              onClick={onCancel}
              className="rounded-md px-3 py-2 text-sm font-semibold text-tinta-suave hover:text-tinta"
            >
              Cancelar
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function PaymentConfirmed({ order, onNew }: { order: Order; onNew: () => void }) {
  const paidAt = order.paidAt ? new Date(order.paidAt) : null;
  const delivered = order.status === "IMPRESA";
  return (
    <div>
      <h1 className="angosta text-[2.25rem] font-extrabold leading-none tracking-tight">
        {delivered ? "Impresión entregada" : "¡Pago confirmado!"}
      </h1>
      <p className="mt-2 text-sm text-tinta-suave">
        {delivered
          ? "Gracias por imprimir con PrintPass."
          : "Tu archivo ya está en la cola de impresión."}
      </p>

      {/* Ranura de la impresora de la que sale el boleto. */}
      <div className="mt-7 h-2.5 rounded-full bg-tinta" aria-hidden />
      <div className="px-3">
        <article className="boleto imprimir -mt-1 overflow-visible" aria-label={`Turno ${order.turno}`}>
          <div className="flex items-center gap-2 rounded-t-[10px] bg-verde px-4 py-2.5 text-sm font-bold text-white">
            <Check className="size-4" strokeWidth={3} aria-hidden />
            {delivered ? "Entregado" : "Pagado"}
          </div>
          <div className="px-5 pb-5 pt-4">
            <p className="text-sm font-semibold text-tinta-suave">Tu turno</p>
            <p className="angosta text-[5.5rem] font-black leading-[0.85] tracking-tight">
              {order.turno}
            </p>
            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div className="col-span-2 min-w-0">
                <dt className="text-tinta-suave">Archivo</dt>
                <dd className="truncate font-semibold" title={order.fileName}>
                  {order.fileName}
                </dd>
              </div>
              <div>
                <dt className="text-tinta-suave">Impresión</dt>
                <dd className="font-semibold">
                  {pages(order.pageCount)}, {PRINT_TYPE_LABEL[order.printType].toLowerCase()}
                </dd>
              </div>
              <div>
                <dt className="text-tinta-suave">Pagaste</dt>
                <dd className="font-semibold">{formatMXN(order.amountPaid ?? order.amount)}</dd>
              </div>
              {paidAt && (
                <div>
                  <dt className="text-tinta-suave">Hora</dt>
                  <dd className="font-semibold">
                    {paidAt.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}
                  </dd>
                </div>
              )}
              {order.peyTransactionId && (
                <div className="min-w-0">
                  <dt className="text-tinta-suave">Folio CoDi</dt>
                  <dd className="truncate font-semibold" title={order.peyTransactionId}>
                    {order.peyTransactionId}
                  </dd>
                </div>
              )}
            </dl>
          </div>
          <div className="boleto-perforacion px-5 py-4 text-sm">
            Muestra este número en el mostrador para recoger tus hojas.
          </div>
        </article>
      </div>

      <button
        onClick={onNew}
        className="mt-8 w-full rounded-[10px] border-2 border-tinta bg-hoja px-4 py-3.5 font-bold hover:bg-papel"
      >
        Imprimir otro PDF
      </button>
    </div>
  );
}
