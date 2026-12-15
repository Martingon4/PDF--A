import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { NavBar } from "@/components/NavBar";
import "./globals.css";

// Archivo variable con eje de ancho: angosta para números de turno, normal para texto.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

export const metadata: Metadata = {
  title: "PrintPass · Imprime y paga con CoDi",
  description:
    "Sube tu PDF, paga con un QR CoDi sin comisión y recoge tus impresiones con tu número de turno.",
};

export const viewport: Viewport = {
  themeColor: "#17202a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className={`${archivo.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <NavBar />
        <main className="flex-1">{children}</main>
        <footer className="px-4 py-8 text-center text-xs text-tinta-suave">
          Cobros con CoDi® sin comisión, directo a la cuenta del negocio.
        </footer>
      </body>
    </html>
  );
}
