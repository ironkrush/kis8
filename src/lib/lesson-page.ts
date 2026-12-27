import "server-only";

type Saved = { spot: string | null; seen: string[]; state: Record<string, unknown> };

/**
 * Sends a lesson to be shown inside a Kizbo page.
 * It runs in a sandbox: it cannot read cookies, call Kizbo or load anything from other websites.
 */
export function lessonPage(html: string, saved: Saved | null) {
  // "<" is escaped so that saved text can never close the script tag.
  const start = JSON.stringify(saved ?? { spot: null, seen: [], state: {} }).replace(/</g, "\\u003c");
  const head = `<script>window.__kizbo=${start}</script><script src="/lesson-files/bridge.js"></script>`;
  const looks = '<link rel="stylesheet" href="/lesson-files/bridge.css">';
  const page = html.replace(/<head[^>]*>/i, (tag) => tag + head).replace(/<\/head>/i, (tag) => looks + tag);
  return new Response(page, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Frame-Options": "SAMEORIGIN",
      "Content-Security-Policy": [
        "sandbox allow-scripts allow-popups allow-forms allow-modals",
        "default-src 'none'",
        // The lessons use inline scripts, and the Python lesson turns Python into JavaScript while it runs.
        "script-src 'unsafe-inline' 'unsafe-eval' 'self'",
        "style-src 'unsafe-inline' 'self'",
        "font-src data: 'self'",
        "img-src data: blob: 'self'",
        "media-src data: blob:",
        "frame-src data: blob:",
        "connect-src 'none'",
        "form-action 'none'",
        "base-uri 'none'",
        "frame-ancestors 'self'",
      ].join("; "),
    },
  });
}

/** The page shown in place of a lesson that may not be opened now. */
export const noLesson = (status: number) =>
  new Response("This lesson cannot be opened now.", { status, headers: { "Cache-Control": "no-store" } });
