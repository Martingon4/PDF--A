"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  AlertCircle,
  Check,
  Download,
  FileText,
  Loader2,
  QrCode,
  RotateCcw,
  Smartphone,
} from "lucide-react";
import { CornerMarks, LogoMark, PrintTypeTag } from "@/components/Marks";
import {
  computeAmount,
  formatMXN,
  MAX_FILE_BYTES,
  PRICE_PER_PAGE,
  PRINT_TYPE_LABEL,
} from "@/lib/pricing";
import type { Order, PaymentMethod, PrintType } from "@/lib/types";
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

/** Quita espacios, guiones y la lada +52 para quedarse con los 10 dígitos. */
function phoneDigits(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("52")) d = d.slice(2);
  return d;
}

function MethodPicker({
  method,
  onMethod,
  phone,
  onPhone,
}: {
  method: PaymentMethod;
  onMethod: (m: PaymentMethod) => void;
  phone: string;
  onPhone: (p: string) => void;
}) {
  const options: { id: PaymentMethod; title: string; hint: string; Icon: typeof QrCode }[] = [
    {
      id: "push",
      title: "Cobro a mi celular",
      hint: "Te llega a la app de tu banco",
      Icon: Smartphone,
    },
    { id: "qr", title: "Código QR", hint: "Lo escaneas con tu banco", Icon: QrCode },
  ];
  return (
    <fieldset className="mt-5">
      <legend className="text-sm font-semibold">¿Cómo quieres pagar?</legend>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {options.map(({ id, title, hint, Icon }) => {
          const active = method === id;
          return (
            <label
              key={id}
              className={`flex cursor-pointer flex-col gap-1 rounded-md border-2 bg-hoja p-3 transition-colors has-focus-visible:outline-3 has-focus-visible:outline-cian ${
                active ? "border-tinta" : "border-transparent hover:border-linea"
              }`}
            >
              <input
                type="radio"
                name="method"
                value={id}
                checked={active}
                onChange={() => onMethod(id)}
                className="sr-only"
              />
              <Icon className="size-5" aria-hidden />
              <span className="mt-1 text-sm font-bold">{title}</span>
              <span className="text-[13px] leading-snug text-tinta-suave">{hint}</span>
            </label>
          );
        })}
      </div>
      {method === "push" && <PhoneField value={phone} onChange={onPhone} />}
    </fieldset>
  );
}

function PhoneField({
  value,
  onChange,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <label className="mt-3 block">
      <span className="text-sm font-semibold">Tu celular con CoDi</span>
      <input
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        placeholder="55 1234 5678"
        maxLength={16}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1.5 block w-full rounded-md border-2 border-linea bg-hoja px-3 py-3 text-lg font-semibold tracking-wide placeholder:font-normal placeholder:text-tinta-suave/60 focus:border-tinta focus:outline-none"
      />
      <span className="mt-1.5 block text-[13px] text-tinta-suave">
        Debe ser el número registrado en la app de tu banco.
      </span>
    </label>
  );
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
  const [method, setMethod] = useState<PaymentMethod>("qr");
  const [phone, setPhone] = useState("");

  // Retoma una orden en curso (por ejemplo, al volver de la app del banco).
  // En celular, el cobro a la app del banco es más cómodo que escanear la propia pantalla.
  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setOrderId(saved);
    if (window.matchMedia("(pointer: coarse)").matches) setMethod("push");
  }, []);

  const { data, error: pollError, refresh } = usePolling<{ order: Order }>(
    orderId ? `/api/orders/${orderId}` : null,
    2000,
  );
  const polled = data?.order?.id === orderId ? data.order : null;
  // Tras cambiar de método, la respuesta local es más nueva que la última consulta.
  const order =
    polled &&
    !(
      initialOrder?.id === polled.id &&
      polled.status === "PENDIENTE" &&
      initialOrder.expiresAt > polled.expiresAt
    )
      ? polled
      : initialOrder;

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
    if (method === "push" && phoneDigits(phone).length !== 10) {
      setError("Escribe tu celular de 10 dígitos para mandarte el cobro.");
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", selected.file);
      form.append("printType", printType);
      form.append("isDemoMode", String(isDemoMode));
      form.append("method", method);
      if (method === "push") form.append("phone", phoneDigits(phone));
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
      return (
        <WaitingForPayment
          order={order}
          onCancel={reset}
          onRecharged={(updated) => {
            setInitialOrder(updated);
            void refresh();
          }}
        />
      );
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

          <MethodPicker
            method={method}
            onMethod={setMethod}
            phone={phone}
            onPhone={setPhone}
          />

          <button
            onClick={pay}
            disabled={creating}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-[10px] bg-magenta px-4 py-4 text-base font-bold text-white transition-colors hover:bg-magenta-oscuro disabled:opacity-60"
          >
            {creating ? (
              <>
                <Loader2 className="size-5 animate-spin" aria-hidden />
                {method === "push" ? "Enviando el cobro a tu banco" : "Generando tu código QR"}
              </>
            ) : method === "push" ? (
              `Enviar cobro de ${formatMXN(amount)} a mi celular`
            ) : (
              `Pagar ${formatMXN(amount)} con código QR`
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

function WaitingForPayment({
  order,
  onCancel,
  onRecharged,
}: {
  order: Order;
  onCancel: () => void;
  onRecharged: (order: Order) => void;
}) {
  const remaining = useCountdown(order.expiresAt);
  const expired = remaining === 0;
  const isPush = order.paymentMethod === "push";
  const [switching, setSwitching] = useState<null | "form" | "sending">(null);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  /** Pide un cobro nuevo para la misma orden (mismo turno, mismo PDF). */
  const recharge = async (method: PaymentMethod, phoneNumber?: string) => {
    setSwitching("sending");
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/cobro`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method, phone: phoneNumber }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "No se pudo generar el cobro.");
      onRecharged(json.order);
      setSwitching(null);
      setPhone("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sin conexión. Inténtalo de nuevo.");
      setSwitching(phoneNumber ? "form" : null);
    }
  };

  const sendToPhone = () => {
    const digits = phoneDigits(phone);
    if (digits.length !== 10) {
      setError("Escribe un celular de 10 dígitos.");
      return;
    }
    void recharge("push", digits);
  };

  // El formulario sigue visible mientras se envía un cobro a un número nuevo.
  const showPhoneForm = switching === "form" || (switching === "sending" && phone !== "");

  const title = expired
    ? isPush
      ? "El cobro venció"
      : "El código venció"
    : isPush
      ? "Revisa tu celular"
      : "Escanea con tu banco";

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="angosta text-[2.25rem] font-extrabold leading-none tracking-tight">
            {title}
          </h1>
          <p className="mt-2 text-sm text-tinta-suave">
            Turno {order.turno}, {pages(order.pageCount)} en{" "}
            {PRINT_TYPE_LABEL[order.printType].toLowerCase()}
          </p>
        </div>
        <p className="angosta shrink-0 text-right text-4xl font-extrabold leading-none">
          {formatMXN(order.amount)}
        </p>
      </div>

      {isPush ? (
        <PushPreview order={order} expired={expired} />
      ) : (
        <QrPanel order={order} expired={expired} />
      )}

      {expired ? (
        <div className="mt-8">
          <p className="text-center text-sm text-tinta-suave">
            Los cobros duran 10 minutos. Genera uno nuevo para pagar; tu turno se conserva.
          </p>
          <button
            onClick={() => recharge("qr")}
            disabled={switching === "sending"}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-[10px] bg-magenta px-4 py-4 font-bold text-white hover:bg-magenta-oscuro disabled:opacity-60"
          >
            {switching === "sending" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <RotateCcw className="size-4" aria-hidden />
            )}
            Generar un código QR nuevo
          </button>
          {switching !== "form" && (
            <button
              onClick={() => setSwitching("form")}
              className="mt-2 w-full rounded-[10px] border-2 border-tinta bg-hoja px-4 py-3 font-bold hover:bg-papel"
            >
              Mandar el cobro a mi celular
            </button>
          )}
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
            {(isPush
              ? [
                  "Abre la notificación de tu banco. Si no aparece, entra a CoDi en la app y busca tus cobros pendientes.",
                  "Revisa que diga PrintPass y el monto, y autoriza con tu NIP o huella.",
                  "Esta pantalla cambia sola cuando el pago llegue.",
                ]
              : [
                  "Abre la app de tu banco y entra a CoDi.",
                  "Escanea este código y autoriza el pago.",
                  "Esta pantalla cambia sola cuando el pago llegue.",
                ]
            ).map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="angosta grid size-6 shrink-0 place-items-center rounded-full border border-tinta/30 text-xs font-bold">
                  {i + 1}
                </span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
        </>
      )}

      {showPhoneForm ? (
        <div className="hoja mt-6 p-4">
          <PhoneField value={phone} onChange={setPhone} autoFocus />
          <div className="mt-3 flex gap-2">
            <button
              onClick={sendToPhone}
              disabled={switching === "sending"}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-magenta px-3 py-2.5 text-sm font-bold text-white hover:bg-magenta-oscuro disabled:opacity-60"
            >
              {switching === "sending" && <Loader2 className="size-4 animate-spin" aria-hidden />}
              Enviar cobro
            </button>
            <button
              onClick={() => {
                setSwitching(null);
                setError(null);
              }}
              className="rounded-md px-3 py-2.5 text-sm font-semibold text-tinta-suave hover:text-tinta"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        !expired &&
        switching === null && (
          <div className="mt-6 flex flex-wrap gap-2">
            {isPush ? (
              <>
                <SecondaryButton onClick={() => recharge("qr")} Icon={QrCode}>
                  Pagar con código QR
                </SecondaryButton>
                <SecondaryButton onClick={() => setSwitching("form")} Icon={Smartphone}>
                  Usar otro número
                </SecondaryButton>
              </>
            ) : (
              <>
                <SecondaryButton onClick={() => setSwitching("form")} Icon={Smartphone}>
                  Mandar a mi celular
                </SecondaryButton>
                <SaveQrButton order={order} />
              </>
            )}
            <button
              onClick={onCancel}
              className="rounded-md px-3 py-2 text-sm font-semibold text-tinta-suave hover:text-tinta"
            >
              Cancelar
            </button>
          </div>
        )
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-md border border-magenta/30 bg-magenta-claro px-3 py-2.5 text-sm text-magenta-oscuro"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}

function SecondaryButton({
  onClick,
  Icon,
  children,
}: {
  onClick: () => void;
  Icon: typeof QrCode;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-md border border-linea bg-hoja px-3 py-2 text-sm font-semibold hover:border-tinta/40"
    >
      <Icon className="size-4" aria-hidden />
      {children}
    </button>
  );
}

function SaveQrButton({ order }: { order: Order }) {
  const download = () => {
    const canvas = document.querySelector<HTMLCanvasElement>("#printpass-qr canvas");
    if (!canvas) return;
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `printpass-${order.turno}-codi.png`;
    a.click();
  };
  return (
    <SecondaryButton onClick={download} Icon={Download}>
      Guardar código
    </SecondaryButton>
  );
}

function QrPanel({ order, expired }: { order: Order; expired: boolean }) {
  return (
    <div className="mt-8 flex justify-center">
      <div
        id="printpass-qr"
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
  );
}

/** Vista previa de la notificación que el cliente recibe en la app de su banco. */
function PushPreview({ order, expired }: { order: Order; expired: boolean }) {
  return (
    <div className={`mt-8 transition-opacity ${expired ? "opacity-40" : ""}`}>
      <p className="text-sm text-tinta-suave">
        Enviamos el cobro al celular terminación{" "}
        <span className="font-bold text-tinta">{order.phoneLast4}</span>.
      </p>
      <div className="mx-auto mt-4 max-w-[19rem] rounded-[28px] bg-tinta p-2.5 shadow-lg">
        <div className="rounded-[20px] bg-papel px-3 pb-6 pt-3">
          <div className="mx-auto h-1.5 w-16 rounded-full bg-tinta/20" aria-hidden />
          <div className="mt-5 rounded-xl bg-hoja p-3 shadow-sm">
            <div className="flex items-center gap-2 text-[12px] text-tinta-suave">
              <LogoMark className="size-5" />
              <span className="font-semibold text-tinta">Tu banco</span>
              <span className="ml-auto">ahora</span>
            </div>
            <p className="mt-2 text-sm font-bold">Cobro CoDi de PrintPass</p>
            <p className="text-sm text-tinta-suave">
              {formatMXN(order.amount)} por la impresión del turno {order.turno}
            </p>
          </div>
        </div>
      </div>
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
