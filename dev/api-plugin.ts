/**
 * Development only: serves api/* (Vercel Web-signature handlers) inside the Vite dev
 * server, so `npm run dev` needs no Vercel login. Production uses Vercel's own routing.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { loadEnv, type Plugin, type ViteDevServer } from "vite";

const ROUTES: [RegExp, string][] = [
  [/^\/api\/session$/, "api/session.ts"],
  [/^\/api\/chats$/, "api/chats/index.ts"],
  [/^\/api\/chats\/[^/]+$/, "api/chats/[id].ts"],
  [/^\/api\/chats\/[^/]+\/messages$/, "api/chats/[id]/messages.ts"],
  [/^\/api\/responses\/[^/]+\/stream$/, "api/responses/[id]/stream.ts"],
  [/^\/api\/responses\/[^/]+\/answer$/, "api/responses/[id]/answer.ts"],
  [/^\/api\/responses\/[^/]+\/cancel$/, "api/responses/[id]/cancel.ts"],
  [/^\/api\/uploads$/, "api/uploads.ts"],
  [/^\/api\/pollo\/runs$/, "api/pollo/runs.ts"],
  [/^\/api\/pollo\/tasks\/[^/]+$/, "api/pollo/tasks/[id].ts"],
  [/^\/api\/uploads\/mock-put$/, "api/uploads/mock-put.ts"],
];

export function apiPlugin(): Plugin {
  return {
    name: "dev-api",
    apply: "serve",
    config(_, { mode }) {
      Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        const route = ROUTES.find(([re]) => re.test(path));
        if (!route) return next();
        handle(server, route[1], req, res).catch((e) => {
          console.error(e);
          if (!res.headersSent) res.statusCode = 500;
          res.end();
        });
      });
    },
  };
}

async function handle(server: ViteDevServer, file: string, req: IncomingMessage, res: ServerResponse) {
  const mod = (await server.ssrLoadModule(`/${file}`)) as Record<string, (r: Request) => Promise<Response>>;
  const fn = mod[req.method ?? "GET"];
  if (!fn) {
    res.statusCode = 405;
    return res.end();
  }
  const ac = new AbortController();
  res.on("close", () => ac.abort());
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const request = new Request(`http://${req.headers.host}${req.url}`, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: hasBody ? (Readable.toWeb(req) as ReadableStream) : undefined,
    signal: ac.signal,
    // @ts-expect-error Node needs duplex for a streamed body
    duplex: hasBody ? "half" : undefined,
  });
  const out = await fn(request);
  res.statusCode = out.status;
  out.headers.forEach((v, k) => res.setHeader(k, v));
  if (!out.body) return res.end();
  const reader = out.body.getReader();
  ac.signal.addEventListener("abort", () => reader.cancel().catch(() => {}));
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(value);
  }
  res.end();
}
