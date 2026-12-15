"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Printer, Smartphone, Store } from "lucide-react";
import { usePolling } from "@/lib/usePolling";

export function NavBar() {
  const pathname = usePathname();
  const { data } = usePolling<{ ready: number }>("/api/orders?summary=1", 4000);
  const ready = data?.ready ?? 0;

  const tab = (active: boolean) =>
    `inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
      active
        ? "bg-indigo-50 text-indigo-700"
        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
    }`;

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/85 backdrop-blur">
      <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid size-8 place-items-center rounded-lg bg-indigo-600 text-white">
            <Printer className="size-4" aria-hidden />
          </span>
          PrintPass
        </Link>
        <div className="flex items-center gap-1">
          <Link href="/" className={tab(pathname === "/")}>
            <Smartphone className="size-4" aria-hidden />
            Cliente
          </Link>
          <Link href="/mostrador" className={tab(pathname.startsWith("/mostrador"))}>
            <Store className="size-4" aria-hidden />
            Mostrador
            {ready > 0 && (
              <span
                className="ml-0.5 min-w-5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-center text-xs font-semibold text-white"
                aria-label={`${ready} órdenes listas para imprimir`}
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
