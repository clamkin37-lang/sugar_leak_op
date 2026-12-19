import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { MAX_GUESSES } from "@/lib/engine/game";
import type { RunState } from "@/lib/engine/types";
import { sessionSecret } from "./env";

/**
 * Signed run tokens. The browser holds the run state but cannot change it:
 * token = base64url(JSON state) + "." + base64url(HMAC-SHA256 of the first part).
 */

/** Real tokens are a few hundred characters. Anything bigger is not ours. */
const MAX_TOKEN_LENGTH = 8000;

const TOKEN_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/** The largest time a JavaScript Date can hold, in ms. */
const MAX_TIME_MS = 8.64e15;

const timeMs = z.number().int().min(0).max(MAX_TIME_MS);
const idList = z.array(z.string().min(1).max(100)).max(200);

/** Strict on purpose: a token with a missing, extra or odd field is rejected whole. */
export const runStateSchema = z.strictObject({
  v: z.literal(1),
  caseId: z.string().min(1).max(100),
  tier: z.string().min(1).max(100),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startedAt: timeMs,
  penaltySec: z.number().int().min(0),
  unlocked: idList,
  redactions: idList,
  contradictions: idList,
  hints: z.number().int().min(0).max(3),
  // The engine stops adding letters at the same cap, so a long run never outgrows its token.
  guesses: z.string().max(MAX_GUESSES).regex(/^[RW]*$/),
  solvedAt: timeMs.nullable(),
});

function mac(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

export function signRun(state: RunState): string {
  const payload = Buffer.from(JSON.stringify(state), "utf8").toString("base64url");
  return `${payload}.${mac(payload)}`;
}

/** Returns the run state, or null for anything that is not a token we signed. Never throws. */
export function verifyRun(token: unknown): RunState | null {
  try {
    if (typeof token !== "string" || token.length > MAX_TOKEN_LENGTH || !TOKEN_SHAPE.test(token)) {
      return null;
    }
    const dot = token.indexOf(".");
    const payload = token.slice(0, dot);

    // Compare the signature as text, not decoded bytes: base64 decoding
    // forgives stray characters, and a token should have exactly one spelling.
    const given = Buffer.from(token.slice(dot + 1), "utf8");
    const expected = Buffer.from(mac(payload), "utf8");
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

    const json: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const parsed = runStateSchema.safeParse(json);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
