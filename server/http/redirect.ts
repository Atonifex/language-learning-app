/**
 * Same-origin redirect targets (security audit L1). Resolving against a placeholder
 * origin catches the tricks a prefix check misses: "/\evil.example" and
 * "//evil.example" both resolve to another host, and URL parsing drops the control
 * characters some browsers ignore.
 */
export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/")) return "/";
  try {
    const base = "https://primer.invalid";
    const u = new URL(raw, base);
    // A resolved path starting with "//" ("/x/..//evil.example") is protocol-relative
    // once sent to the browser, so it is rejected too (security audit N2).
    if (u.origin !== base || u.pathname.startsWith("//")) return "/";
    return u.pathname + u.search + u.hash;
  } catch {
    return "/";
  }
}
