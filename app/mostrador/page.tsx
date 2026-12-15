import type { Metadata } from "next";
import { CounterQueue } from "@/components/CounterQueue";

export const metadata: Metadata = {
  title: "Mostrador · PrintPass",
};

export default function MostradorPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:py-10">
      <CounterQueue />
    </div>
  );
}
