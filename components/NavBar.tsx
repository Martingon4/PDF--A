"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoMark } from "@/components/Marks";
import { usePolling } from "@/lib/usePolling";

export function NavBar() {
  const pathname = usePathname();
  const { data } = usePolling<{ ready: number }>("/api/orders?summary=1", 4000);
  const ready = data?.ready ?? 0;

  const tab = (active: boolean) =>
    `relative inline-flex h-14 items-center gap-2 px-3 text-sm font-semibold transition-colors ${
      active
        ? "text-tinta after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:rounded-t after:bg-magenta"
        : "text-tinta-suave hover:text-tinta"
    }`;

  return (
    <header className="sticky top-0 z-20 border-b border-linea bg-hoja">
      <nav className="mx-auto flex max-w-5xl items-center justify-between pl-4 pr-2">
        <Link href="/" className="flex items-center gap-2.5" aria-label="PrintPass, inicio">
          <LogoMark />
          <span className="ancha text-lg font-extrabold tracking-tight">PrintPass</span>
        </Link>
        <div className="flex items-center">
          <Link href="/" className={tab(pathname === "/")}>
            Cliente
          </Link>
          <Link href="/mostrador" className={tab(pathname.startsWith("/mostrador"))}>
            Mostrador
            {ready > 0 && (
              <span
                className="min-w-5 rounded-full bg-verde px-1.5 py-0.5 text-center text-xs font-bold text-white"
                aria-label={`${ready} por imprimir`}
              >
                {ready}
              </span>
            )}
          </Link>
        </div>
      </nav>
    </header>
  );
}
