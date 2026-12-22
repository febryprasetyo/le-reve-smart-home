import type { Metadata } from "next";
import { BrandMark } from "@/components/BrandMark";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Masuk · Le Rêve" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <section className="glass w-full max-w-sm rounded-[32px] px-7 pb-7 pt-8 text-center sm:px-9">
        <BrandMark className="mx-auto size-16" />
        <h1 lang="fr" className="mt-4 font-display text-[2.4rem] font-bold italic leading-none tracking-[0.01em] text-ink">
          Le&nbsp;<span className="text-amber-700 dark:text-amber-500">Rêve</span>
        </h1>
        <p className="mt-2 text-sm text-ink-soft">Masuk untuk mengakses rumah dari luar.</p>
        <LoginForm />
      </section>
    </main>
  );
}
