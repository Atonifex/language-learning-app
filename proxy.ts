/**
 * Next 16 proxy (formerly middleware). Three jobs:
 * 1. Refresh the Supabase auth session cookie on each request.
 * 2. Owner gate for paid API routes (server/http/access.ts, security audit H1/H2):
 *    once deployed with real keys, only the owner (PRIMER_OWNER_EMAILS) can make the
 *    app spend money. Open in `next dev` and in keyless mock mode.
 * 3. Tell route handlers whether the caller is the owner via a header the proxy sets
 *    itself (any incoming copy is stripped first, so a client can't forge it).
 *
 * Primer is local-first: signed-out users are NOT redirected for pages. The app works
 * on the phone without an account; sign-in adds sync, Partner Mode and, in
 * production, the AI features. Partner pages require a session.
 */
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { decideApiAccess, isOwnerRequest, OWNER_HEADER, paidProvidersLive, parseOwnerEmails } from "@/server/http/access";

const MESSAGES = {
  sign_in: "Sign in to use the AI features.",
  forbidden: "This Primer belongs to someone else.",
  owner_not_configured: "Set PRIMER_OWNER_EMAILS on the server to enable AI features.",
} as const;

type CookieOptions = Parameters<NextResponse["cookies"]["set"]>[2];

export async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete(OWNER_HEADER);

  let email: string | null = null;
  let signedIn = false;
  // Session refresh may rotate cookies; collect them and copy onto whatever response we return.
  const cookieWrites: { name: string; value: string; options?: CookieOptions }[] = [];
  const headerWrites: Record<string, string> = {};

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list, extra) => {
          list.forEach(({ name, value, options }) => { request.cookies.set(name, value); cookieWrites.push({ name, value, options }); });
          Object.assign(headerWrites, extra ?? {});
        },
      },
    });
    // Must run right after createServerClient: it refreshes an expiring session.
    const { data } = await supabase.auth.getClaims();
    signedIn = !!data?.claims;
    email = typeof data?.claims?.email === "string" ? data.claims.email : null;
  }

  const { pathname } = request.nextUrl;
  const ctx = {
    dev: process.env.NODE_ENV === "development",
    paidLive: paidProvidersLive(process.env as Record<string, string | undefined>),
    email,
    owners: parseOwnerEmails(process.env.PRIMER_OWNER_EMAILS),
  };

  const finish = (res: NextResponse) => {
    cookieWrites.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
    Object.entries(headerWrites).forEach(([k, v]) => res.headers.set(k, v));
    return res;
  };

  const decision = decideApiAccess({ pathname, ...ctx });
  if (decision !== "allow") {
    const status = decision === "sign_in" ? 401 : 403;
    return finish(NextResponse.json({ error: decision, message: MESSAGES[decision] }, { status }));
  }

  if (!signedIn && url && key && pathname.startsWith("/partner")) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.searchParams.set("next", pathname + request.nextUrl.search);
    return finish(NextResponse.redirect(login));
  }

  if (isOwnerRequest(ctx)) headers.set(OWNER_HEADER, "1");
  // Passing the edited headers forwards them to the route handler (not to the browser).
  return finish(NextResponse.next({ request: { headers } }));
}

export const config = {
  // api/tts is NOT excluded: it spends Azure money, so the owner gate must see it.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|serwist/|manifest.webmanifest|icons/|es/assets/|api/cron/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp3|wav)$).*)"],
};
