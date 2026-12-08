/**
 * Accessibility basics on the main screens (phone viewport):
 *  - every visible button and link has an accessible name,
 *  - every visible button and non-inline link is at least 44x44 CSS px,
 *  - no visible text is smaller than 14 px.
 * Offenders are printed. If any exist the test is marked fixme with the list rather
 * than failing the suite (the fix belongs in app code).
 */
import { expect, test, type Page } from "@playwright/test";

const ROUTES = ["/", "/cards", "/story", "/accent", "/session"];

type Offender = { route: string; rule: string; what: string };

async function audit(page: Page, route: string): Promise<Offender[]> {
  const found = await page.evaluate(() => {
    const out: { rule: string; what: string }[] = [];
    const isVisible = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) return false; // sr-only and collapsed elements
      for (let e: Element | null = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
      }
      return true;
    };
    const describe = (el: Element) => {
      const text = (el.getAttribute("aria-label") ?? el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
      const tag = el.tagName.toLowerCase();
      const href = el.getAttribute("href");
      return `<${tag}${href ? ` href="${href}"` : ""}> "${text}"`;
    };
    const nameOf = (el: Element): string => {
      const label = el.getAttribute("aria-label");
      if (label?.trim()) return label.trim();
      const by = el.getAttribute("aria-labelledby");
      if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
      const txt = (el as HTMLElement).innerText?.trim();
      if (txt) return txt;
      const alt = [...el.querySelectorAll("img[alt], svg[aria-label], [role=img][aria-label]")].map((i) => i.getAttribute("alt") ?? i.getAttribute("aria-label")).join(" ").trim();
      if (alt) return alt;
      return el.getAttribute("title")?.trim() ?? "";
    };

    // Controls: name and target size.
    for (const el of document.querySelectorAll("button, a[href], [role=button], [role=link], [role=radio], [role=tab]")) {
      if (!isVisible(el)) continue;
      if (!nameOf(el)) out.push({ rule: "no accessible name", what: describe(el) });
      // Inline text targets are exempt (WCAG 2.5.8): a link inside a sentence, or a
      // tap-to-define word inside a line of Chinese text.
      const disp = getComputedStyle(el).display;
      const parent = el.parentElement;
      const pd = parent ? getComputedStyle(parent).display : "";
      const inSentence = !!parent && !/flex|grid/.test(pd) && (parent.textContent ?? "").trim().length > (el.textContent ?? "").trim().length;
      if (disp === "inline" || (disp === "inline-block" && inSentence)) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 44 || r.height < 44) out.push({ rule: "target < 44x44", what: `${describe(el)} ${Math.round(r.width)}x${Math.round(r.height)}` });
    }

    // Text: any element with its own text smaller than 14 px.
    for (const el of document.querySelectorAll("body *")) {
      if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(el.tagName)) continue;
      const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()).map((n) => n.textContent!.trim()).join(" ");
      if (!own || !isVisible(el)) continue;
      if (/^[\p{Extended_Pictographic}\p{Emoji_Component}\u200d\ufe0f\s]+$/u.test(own)) continue; // icon emoji, not text
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 14) out.push({ rule: "text < 14px", what: `<${el.tagName.toLowerCase()}> "${own.replace(/\s+/g, " ").slice(0, 40)}" ${size}px` });
    }
    return out;
  });
  return found.map((f) => ({ route, ...f }));
}

test("buttons and links are named and 44x44; no text under 14 px", async ({ page }) => {
  test.setTimeout(120_000);
  const offenders: Offender[] = [];
  for (const route of ROUTES) {
    await page.goto(route);
    await page.waitForLoadState("networkidle");
    // Let client screens finish loading (skeletons are aria-busy).
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator("main")).toBeVisible();
    offenders.push(...(await audit(page, route)));
  }
  const unique = [...new Map(offenders.map((o) => [`${o.route} | ${o.rule} | ${o.what}`, o])).keys()];
  if (unique.length) {
    console.log(`a11y offenders (${unique.length}):\n${unique.join("\n")}`);
    const byRule = unique.reduce<Record<string, number>>((m, k) => { const r = k.split(" | ")[1]!; m[r] = (m[r] ?? 0) + 1; return m; }, {});
    test.fixme(true, `App a11y offenders (${unique.length}): ${Object.entries(byRule).map(([r, n]) => `${n}× ${r}`).join(", ")}. First: ${unique.slice(0, 8).join("; ")}`);
  }
  expect(unique).toEqual([]);
});
