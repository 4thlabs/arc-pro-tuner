/** An error the server answered: its message is the problem's detail. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message?: string) {
    super(message ?? `le serveur a répondu ${status}`);
    this.name = "ApiError";
    this.status = status;
  }
}

/** The error type of orval's hooks. */
export type ErrorType<_Body> = ApiError;

type Problem = { title?: string; detail?: string };

/** A proxy that cannot reach the server answers with no problem: the status alone is the error. */
async function problemOf(response: Response): Promise<Problem | undefined> {
  if (!response.headers.get("Content-Type")?.startsWith("application/problem+json")) return undefined;
  try {
    return (await response.json()) as Problem;
  } catch {
    return undefined;
  }
}

/** The mutator of orval's hooks: the body of the answer, or an ApiError. */
export async function apiFetch<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const problem = await problemOf(response);
    throw new ApiError(response.status, problem?.detail ?? problem?.title);
  }
  // A 204 or a 205 has no body: `null`, the JSON of an `Option` that is `None`.
  const empty = response.status === 204 || response.status === 205;
  return (empty ? null : await response.json()) as T;
}
