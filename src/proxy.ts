import { type NextRequest, NextResponse } from "next/server";

/** Gives every page its own one-time script key, so injected scripts cannot run. */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' ${dev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "style-src-attr 'unsafe-inline'",
    `img-src 'self' data: blob: https://*.public.blob.vercel-storage.com https://tiles.openfreemap.org https://upload.wikimedia.org https://thumb.wikimedia.org${process.env.NEXT_PUBLIC_MAPTILER_KEY ? " https://api.maptiler.com" : ""}`,
    "font-src 'self'",
    `connect-src 'self' https://tiles.openfreemap.org${process.env.NEXT_PUBLIC_MAPTILER_KEY ? " https://api.maptiler.com" : ""}${dev ? " ws:" : ""}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(process.env.VERCEL === "1" ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("x-path", request.nextUrl.pathname + request.nextUrl.search); // where to return after signing in
  headers.set("Content-Security-Policy", csp);
  // Links from inside hangnear lead to a public page for anyone without an account. Whether a session is real is checked by the pages, never here.
  const shared = /^\/(e|p)\/([\w-]{1,80})$/.exec(request.nextUrl.pathname);
  const member = request.cookies.has("hangnear.session_token") || request.cookies.has("__Secure-hangnear.session_token");
  const response = shared && !member ? NextResponse.rewrite(new URL(`/open/${shared[1]}/${shared[2]}`, request.url), { request: { headers } }) : NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|places/[\\w-]+\\.webp$|vendor/[\\w-]+\\.mjs$|sw\\.js$|icon-\\d+\\.png$|icon\\.svg$|apple-icon\\.png$).*)"] };
