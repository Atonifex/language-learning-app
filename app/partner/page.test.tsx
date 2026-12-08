/** Without Supabase, /partner must say plainly that Partner Mode needs cloud sign-in. */
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/server/db/supabase", () => ({ isSupabaseConfigured: () => false, getServerClient: async () => null, getAdminClient: () => null }));

describe("/partner without cloud", () => {
  it("shows the needs-cloud screen", async () => {
    const { default: PartnerPage } = await import("./page");
    const html = renderToStaticMarkup(await PartnerPage());
    expect(html).toContain("Partner Mode needs cloud sign-in");
    expect(html).toContain("works offline");
  });
});
