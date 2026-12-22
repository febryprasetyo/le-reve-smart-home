/** Logo Le Rêve dalam medali bulat (latar asli logo putih, jadi diberi alas ivory). */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- logo statis kecil, tanpa optimasi gambar
    <img
      src="/le-reve-logo.webp"
      alt=""
      width={52}
      height={52}
      className={`size-13 shrink-0 rounded-full border border-amber-500/40 bg-[#fffdf8] object-contain p-0.5 shadow-sm ${className}`}
    />
  );
}
