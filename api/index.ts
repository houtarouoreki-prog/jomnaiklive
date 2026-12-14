/**
 * Vercel function hosting the planner API.
 *
 * The Vercel project only builds the Vite frontend, so without this function
 * `/api/*` on the deployed site returns 404 and every live-data panel reports
 * zero. `vercel.json` rewrites every `/api/*` path here, and the Express app
 * that `npm run planner` serves locally answers it unchanged, so both
 * environments return the same responses.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import app from "../server/src/app.js";

/**
 * Vercel parses JSON bodies before invoking the function and exposes them as
 * `req.body`. body-parser (used by express.json) skips parsing when `_body` is
 * already set, so mark it to stop Express waiting on a consumed stream.
 */
function adoptPreParsedBody(request: IncomingMessage): void {
  const fields = request as unknown as { body?: unknown; _body?: boolean };
  if (fields.body === undefined || fields._body) return;
  fields._body = true;
}

/**
 * Restore the browser's path. The rewrite captures everything after `/api/`
 * into `__path` and keeps the original query string, so Express routing and
 * `?area=` selection behave exactly as they do against the local planner.
 */
function restorePath(request: IncomingMessage): void {
  const url = new URL(request.url ?? "/", "http://function.local");
  const captured = url.searchParams.get("__path");
  if (captured === null) return;
  url.searchParams.delete("__path");
  const search = url.searchParams.toString();
  request.url = `/api/${captured}${search ? `?${search}` : ""}`;
}

export default function handler(request: IncomingMessage, response: ServerResponse) {
  adoptPreParsedBody(request);
  restorePath(request);
  app(request as never, response as never);
}
