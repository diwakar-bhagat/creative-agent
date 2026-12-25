/**
 * The one server function. Vercel's Hobby plan allows 12 functions a deployment, so every
 * /api/* request is rewritten here (vercel.json) and handed to its route in api/_routes,
 * which Vercel leaves alone because of the underscore. The dev server routes through here too.
 */
import * as account from "./_routes/account.js";
import * as chat from "./_routes/chats/[id].js";
import * as google from "./_routes/google.js";
import * as googleBack from "./_routes/google/callback.js";
import * as messages from "./_routes/chats/[id]/messages.js";
import * as chats from "./_routes/chats/index.js";
import * as polloRuns from "./_routes/pollo/runs.js";
import * as polloTask from "./_routes/pollo/tasks/[id].js";
import * as reset from "./_routes/reset.js";
import * as answer from "./_routes/responses/[id]/answer.js";
import * as cancel from "./_routes/responses/[id]/cancel.js";
import * as stream from "./_routes/responses/[id]/stream.js";
import * as session from "./_routes/session.js";
import * as free from "./_routes/try.js";
import * as freeChange from "./_routes/try/change.js";
import * as freeOpen from "./_routes/try/open.js";
import * as freePlan from "./_routes/try/plan.js";
import * as uploads from "./_routes/uploads.js";
import * as mockPut from "./_routes/uploads/mock-put.js";

type Handler = (req: Request) => Promise<Response>;
type Route = Partial<Record<"GET" | "POST" | "PUT" | "DELETE", Handler>>;

// The longest run (a message, a re-attach) streams for up to five minutes.
export const maxDuration = 300;

const ROUTES: [RegExp, Route][] = [
  [/^\/api\/session$/, session],
  [/^\/api\/chats$/, chats],
  [/^\/api\/chats\/[^/]+$/, chat],
  [/^\/api\/chats\/[^/]+\/messages$/, messages],
  [/^\/api\/responses\/[^/]+\/stream$/, stream],
  [/^\/api\/responses\/[^/]+\/answer$/, answer],
  [/^\/api\/responses\/[^/]+\/cancel$/, cancel],
  [/^\/api\/account$/, account],
  [/^\/api\/reset$/, reset],
  [/^\/api\/google$/, google],
  [/^\/api\/google\/callback$/, googleBack],
  [/^\/api\/try$/, free],
  [/^\/api\/try\/plan$/, freePlan],
  [/^\/api\/try\/open$/, freeOpen],
  [/^\/api\/try\/change$/, freeChange],
  [/^\/api\/uploads$/, uploads],
  [/^\/api\/uploads\/mock-put$/, mockPut],
  [/^\/api\/pollo\/runs$/, polloRuns],
  [/^\/api\/pollo\/tasks\/[^/]+$/, polloTask],
];

/** The request as the route expects it: the path the browser asked for, without __path. */
function original(req: Request): Request {
  const url = new URL(req.url);
  const rewritten = url.searchParams.get("__path");
  if (rewritten === null) return req;
  url.searchParams.delete("__path");
  url.pathname = `/api/${rewritten}`;
  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  return new Request(url, {
    method: req.method,
    headers: req.headers,
    body: hasBody ? req.body : undefined,
    signal: req.signal,
    // @ts-expect-error Node needs duplex for a streamed body
    duplex: hasBody ? "half" : undefined,
  });
}

async function dispatch(incoming: Request): Promise<Response> {
  const req = original(incoming);
  const path = new URL(req.url).pathname;
  const route = ROUTES.find(([re]) => re.test(path))?.[1];
  if (!route) return Response.json({ code: "not-found" }, { status: 404 });
  const fn = route[req.method as keyof Route];
  if (!fn) return new Response(null, { status: 405 });
  try {
    return await fn(req);
  } catch (e) {
    // "%E0" in an address can't be decoded. That's the caller's mistake, not a fault here.
    if (e instanceof URIError) return Response.json({ code: "bad-request" }, { status: 400 });
    console.error(`${req.method} ${path} failed`, e);
    return Response.json({ code: "server" }, { status: 500 });
  }
}

export const GET = dispatch;
export const POST = dispatch;
export const PUT = dispatch;
export const DELETE = dispatch;
