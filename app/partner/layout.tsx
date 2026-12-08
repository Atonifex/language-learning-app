/**
 * Partner Mode layout. Lives outside the (app) group on purpose: the partner never
 * sees Ivan's tabs, only her own simple column. Ivan reaches the same page from More.
 */
import Link from "next/link";

export default function PartnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-10 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-2">
          <Link href="/partner" className="inline-flex min-h-11 items-center text-lg font-extrabold text-ink">Primer <span className="zh ml-1 text-ink-soft">伙伴</span></Link>
          <Link href="/" className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-accent-ink">Home</Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-lg px-4 pb-16 pt-4">{children}</main>
    </div>
  );
}
