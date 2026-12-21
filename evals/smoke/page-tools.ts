// Page helpers shared by the website and account specs.
import { type Locator, type Page } from "@playwright/test";
import { test } from "./fixtures";

/** Bookla's production API hosts. */
export const BOOKLA_HOST = /^(eu|us)\.bookla\.com$/;

/** Offline, the site's calls to eu.bookla.com or us.bookla.com go to the fake API, as in the booking test. */
export async function toFake(page: Page, env: { live: boolean; baseUrl?: string }): Promise<void> {
  if (env.live) return;
  const fakeBase = env.baseUrl?.replace(/\/api\/v1$/, "");
  await page.route(
    (url) => BOOKLA_HOST.test(url.hostname),
    async (route) => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: `${fakeBase}${url.pathname}${url.search}` });
      const headers = { ...response.headers() };
      const body = await response.body();
      for (const name of ["content-encoding", "content-length", "transfer-encoding"]) delete headers[name];
      await route.fulfill({ status: response.status(), headers, body });
    },
  );
}

/**
 * An element's words, one line per text node. textContent runs the text of neighbouring elements
 * together ("Smoke test massage" then "Mon, 21 Dec" reads "massageMon"), so a name could not be
 * found whole in a card that shows more than the name.
 */
function wordsIn(el: Element): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.textContent ?? "");
  return parts.join("\n");
}
export const textOf = (target: Locator): Promise<string> => target.evaluate(wordsIn);

/** A check that could not run: an annotation, and a line the list reporter prints. */
export function notChecked(note: string): void {
  test.info().annotations.push({ type: "not checked", description: note });
  console.warn(`SMOKE NOT CHECKED: ${note}`);
}
