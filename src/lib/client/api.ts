import type {
  AccuseResponse,
  ApiError,
  CaseBriefing,
  CaseResponse,
  ContradictionResponse,
  HintResponse,
  LeaderboardResponse,
  RedactionResponse,
  RevealResponse,
  ScoreResponse,
  SearchResponse,
  StartResponse,
  TodayResponse,
} from "@/lib/engine/types";

/**
 * Typed browser client for the game API. Every call either returns the
 * response type from src/lib/engine/types.ts or throws an ApiFailure.
 */

export class ApiFailure extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiFailure";
    this.status = status;
    this.code = code;
  }
}

function isApiError(value: unknown): value is ApiError {
  if (typeof value !== "object" || value === null) return false;
  const error = (value as { error?: unknown }).error;
  return typeof error === "object" && error !== null && typeof (error as { code?: unknown }).code === "string";
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, cache: "no-store" });
  } catch {
    throw new ApiFailure(0, "offline", "The line went dead. Check your connection and try again.");
  }
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Fall through to the generic failure below.
  }
  if (!response.ok || data === null) {
    if (isApiError(data)) throw new ApiFailure(response.status, data.error.code, data.error.message);
    throw new ApiFailure(response.status, "server_error", "Something went wrong. Try again.");
  }
  return data as T;
}

function post<T>(path: string, body: Record<string, unknown>): Promise<T> {
  return call<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const casePath = (caseId: string) => `/api/case/${encodeURIComponent(caseId)}`;

export const api = {
  today: () => call<TodayResponse>("/api/today"),
  /** The public briefing. No evidence. */
  briefing: (caseId: string) => call<CaseBriefing>(casePath(caseId)),
  /** Picks a run back up after a reload. */
  resume: (caseId: string, token: string) =>
    call<CaseResponse>(casePath(caseId), { headers: { "x-run-token": token } }),
  /** Starts the clock on today's case for a tier. */
  start: (tier: string) => post<StartResponse>("/api/run/start", { tier }),
  search: (caseId: string, token: string, query: string) =>
    post<SearchResponse>(`${casePath(caseId)}/search`, { token, query }),
  redaction: (caseId: string, token: string, redactionId: string, guess: string) =>
    post<RedactionResponse>(`${casePath(caseId)}/redaction`, { token, redactionId, guess }),
  contradiction: (caseId: string, token: string, a: string, b: string) =>
    post<ContradictionResponse>(`${casePath(caseId)}/contradiction`, { token, a, b }),
  accuse: (caseId: string, token: string, answers: Record<string, string>) =>
    post<AccuseResponse>(`${casePath(caseId)}/accuse`, { token, answers }),
  hint: (caseId: string, token: string) => post<HintResponse>(`${casePath(caseId)}/hint`, { token }),
  reveal: (caseId: string, token: string) => post<RevealResponse>(`${casePath(caseId)}/reveal`, { token }),
  score: (token: string, nickname: string, deviceId: string) =>
    post<ScoreResponse>("/api/score", { token, nickname, deviceId }),
  leaderboard: (tier: string, options: { date?: string; deviceId?: string } = {}) => {
    const params = new URLSearchParams({ tier });
    if (options.date) params.set("date", options.date);
    if (options.deviceId) params.set("deviceId", options.deviceId);
    return call<LeaderboardResponse>(`/api/leaderboard?${params.toString()}`);
  },
};
