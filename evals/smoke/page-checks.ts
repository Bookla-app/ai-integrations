// Checks of a page as it is on screen, shared by the booking and the website tests: no sideways
// scrolling, axe-core's WCAG 2.1 A and AA rules, and a visible focus on the first Tab stops. They
// can run at any moment: on a page as it loads, on the booking form, on a signed-in view.

import { expect, type Page } from "@playwright/test";
import { AXE_PATH } from "./site-tools.mjs";

/** How far the page scrolls sideways, in CSS pixels (1 is rounding). */
export function sidewaysScroll(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** axe-core's WCAG 2.1 A and AA problems on the page as it is now, one line each. */
export async function accessibilityProblems(page: Page): Promise<string[]> {
  if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ path: AXE_PATH });
  return page.evaluate(async () => {
    // @ts-expect-error axe is the script added above.
    const result = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } });
    return (result.violations as Array<{ id: string; help: string; nodes: Array<{ target: string[] }> }>).map(
      (v) => `${v.id} (${v.help}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`,
    );
  });
}

/** No sideways scrolling and no accessibility problem on the page as it is now. */
export async function expectAccessible(page: Page, where: string): Promise<void> {
  expect(await sidewaysScroll(page), `${where} scrolls sideways`).toBeLessThanOrEqual(1);
  expect(await accessibilityProblems(page), `accessibility problems on ${where}`).toEqual([]);
}

/**
 * The first Tab stops that show no visible change when focused, as one line each. Each stop's look
 * focused is compared with its look once the next Tab has moved on. A change of outline (not a
 * transparent one), shadow, border, background, text colour or decoration, place, size or visibility
 * counts. Its parent, grandparent and labels are compared too, since a field may be hidden behind its
 * label. Transitions are finished before each look.
 */
export async function focusProblems(page: Page, stops = 6): Promise<string[]> {
  const problems: string[] = [];
  for (let i = 0; i <= stops; i++) {
    await page.keyboard.press("Tab");
    const result = await page.evaluate((last) => {
      type Store = { el: Element; focused: string[] } | undefined;
      const w = window as unknown as { __smokeFocus?: Store };
      for (const animation of document.getAnimations()) {
        try {
          animation.finish();
        } catch {
          // An endless animation cannot finish: it is read as it is.
        }
      }
      // Transparent: an alpha of 0, as in rgba(0, 0, 0, 0) or oklch(… / 0). Not rgb(199, 107, 0).
      const transparent = (color: string) => {
        if (color === "transparent") return true;
        const rgb = /^rgba?\(([^)]*)\)$/.exec(color);
        if (rgb) {
          const parts = rgb[1].split(/[\s,/]+/).filter(Boolean);
          return parts.length === 4 && parseFloat(parts[3]) === 0;
        }
        return /\/\s*0(\.0+)?%?\)$/.test(color);
      };
      const look = (el: Element): string => {
        const s = getComputedStyle(el);
        const outline = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 && !transparent(s.outlineColor) ? `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor} ${s.outlineOffset}` : "";
        const borders = ["Top", "Right", "Bottom", "Left"].map((side) => {
          const get = (p: string) => s.getPropertyValue(`border-${side.toLowerCase()}-${p}`);
          return `${get("style")} ${get("width")} ${get("color")}`;
        });
        // A skip link that slides in, a hidden field's label that shows: position and size count too.
        const place = [s.opacity, s.visibility, s.transform, s.clip, s.clipPath, s.top, s.left, s.width, s.height];
        return [outline, s.boxShadow, ...borders, s.backgroundColor, s.color, s.textDecorationLine, ...place].join("|");
      };
      const around = (el: Element): Element[] => {
        const list: Element[] = [el];
        if (el.parentElement) list.push(el.parentElement);
        if (el.parentElement?.parentElement) list.push(el.parentElement.parentElement);
        for (const label of (el as HTMLInputElement).labels ?? []) list.push(label);
        return list;
      };
      let verdict: { ok: boolean; what: string } | null = null;
      const before = w.__smokeFocus;
      if (before) {
        const after = around(before.el).map(look);
        verdict = { ok: after.some((value, j) => value !== before.focused[j]), what: before.el.outerHTML.slice(0, 80) };
      }
      const active = document.activeElement;
      w.__smokeFocus = !last && active && active !== document.body ? { el: active, focused: around(active).map(look) } : undefined;
      return { verdict, more: Boolean(w.__smokeFocus) };
    }, i === stops);
    if (result.verdict && !result.verdict.ok) problems.push(`no visible focus on ${result.verdict.what}`);
    if (!result.more) break;
  }
  return problems;
}
