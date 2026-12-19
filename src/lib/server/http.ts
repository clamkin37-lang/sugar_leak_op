import "server-only";
import { viewRun, type EngineError } from "@/lib/engine/game";
import type { CaseData } from "@/lib/engine/schema";
import type { ApiError, RunEnvelope, RunState } from "@/lib/engine/types";
import { getCase, getConfig } from "./content";
import { signRun, verifyRun } from "./token";

/**
 * Small helpers shared by every API route: JSON responses, safe body reading,
 * run loading and the catch-all error wrapper.
 */

// Run state changes on every call, so nothing here may be cached.
const NO_STORE = { "Cache-Control": "no-store" };

/** Real bodies are a token plus a few short fields. Anything bigger is not ours. */
const MAX_BODY_CHARS = 20_000;
/** One character is at most three bytes of UTF-8, so a bigger upload is never read at all. */
const MAX_BODY_BYTES = MAX_BODY_CHARS * 3;

const MAX_LOG_CHARS = 200;

export function ok<T>(data: T, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

export function fail(status: number, code: string, message: string): Response {
  const body: ApiError = { error: { code, message } };
  return Response.json(body, { status, headers: NO_STORE });
}

export function badRequest(message = "That request is missing something."): Response {
  return fail(400, "bad_request", message);
}

/** A JSON object, as opposed to a list, a string or null. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Ids and other short fields: a non-empty string of at most 100 characters. */
export function isShortText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 100;
}

/** The JSON object in a request body, or null when it is missing, broken, not an object or too big. */
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return null;
    const raw = await request.text();
    if (raw.length > MAX_BODY_CHARS) return null;
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export type LoadedRun = { c: CaseData; state: RunState };

/** Checks a run token against the case in the route. Returns the run, or the error response to send. */
export function loadRun(caseId: string, token: unknown): LoadedRun | Response {
  const state = verifyRun(token);
  if (!state) return fail(401, "bad_token", "That run ticket is no good. Start the case again.");
  if (state.caseId !== caseId) return fail(400, "wrong_case", "That run belongs to a different case.");
  const c = getCase(caseId);
  if (!c) return fail(404, "unknown_case", "No case by that name in the archive.");
  return { c, state };
}

/** For the POST routes under /api/case/[id]: reads the body, then loads the run from its token. */
export async function openRun(
  request: Request,
  params: Promise<{ id: string }>,
): Promise<(LoadedRun & { body: Record<string, unknown> }) | Response> {
  const { id } = await params;
  const body = await readBody(request);
  if (!body) return badRequest();
  const loaded = loadRun(id, body.token);
  return loaded instanceof Response ? loaded : { ...loaded, body };
}

/** A rule the player ran into. Conflicts with the state of the run are 409, bad input is 400. */
export function engineFail(error: EngineError): Response {
  const conflict = error.code === "solved" || error.code === "locked" || error.code === "no_hints";
  return fail(conflict ? 409 : 400, error.code, error.message);
}

/** The three fields every run endpoint returns: a fresh token, the server time and the run view. */
export function envelope(c: CaseData, state: RunState, now: number): RunEnvelope {
  return { token: signRun(state), now, run: viewRun(c, getConfig(), state, now) };
}

/** Logs the error message only, cut short. Request bodies, tokens and keys never go to the log. */
export function logError(route: string, error: unknown): void {
  const message = error instanceof Error ? error.message : "unknown error";
  console.error(`[api] ${route}: ${message.slice(0, MAX_LOG_CHARS)}`);
}

/** Wraps a route handler so an unexpected error becomes a plain 500 and never a stack trace. */
export function guarded<Args extends unknown[]>(
  route: string,
  handler: (...args: Args) => Response | Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      logError(route, error);
      return fail(500, "server_error", "Something went wrong.");
    }
  };
}
