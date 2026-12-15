/** Piezas gráficas del mundo de la imprenta. */

/** Logotipo: tres franjas de tinta (cian, magenta, amarillo) sobre negro. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" fill="#17202a" />
      <rect x="8" y="8" width="16" height="4" rx="1" fill="#0089c7" />
      <rect x="8" y="14" width="16" height="4" rx="1" fill="#c2185b" />
      <rect x="8" y="20" width="10" height="4" rx="1" fill="#f6c70a" />
    </svg>
  );
}

/** Marca de registro (la cruz con círculo que usan las imprentas para alinear). */
export function RegistrationMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`size-5 text-cian ${className}`} aria-hidden>
      <circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" strokeWidth="1.25" />
      <path d="M12 1v22M1 12h22" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

/** Coloca marcas de registro en las cuatro esquinas de su contenedor (debe ser relative). */
export function CornerMarks() {
  return (
    <>
      <RegistrationMark className="absolute -left-2.5 -top-2.5" />
      <RegistrationMark className="absolute -right-2.5 -top-2.5" />
      <RegistrationMark className="absolute -bottom-2.5 -left-2.5" />
      <RegistrationMark className="absolute -bottom-2.5 -right-2.5" />
    </>
  );
}

/** Etiqueta del tipo de impresión. Color muestra las tres tintas. */
export function PrintTypeTag({ printType }: { printType: "bw" | "color" }) {
  if (printType === "bw") {
    return (
      <span className="inline-flex w-fit items-center gap-1.5 rounded-md bg-tinta px-2 py-1 text-xs font-semibold text-white">
        <span className="size-2 rounded-full bg-white/80" aria-hidden />
        Blanco y negro
      </span>
    );
  }
  return (
    <span className="inline-flex w-fit items-center gap-1.5 rounded-md border border-linea bg-hoja px-2 py-1 text-xs font-semibold text-tinta">
      <span className="flex" aria-hidden>
        <span className="size-2 rounded-full bg-cian" />
        <span className="-ml-0.5 size-2 rounded-full bg-magenta" />
        <span className="-ml-0.5 size-2 rounded-full bg-amarillo" />
      </span>
      Color
    </span>
  );
}
