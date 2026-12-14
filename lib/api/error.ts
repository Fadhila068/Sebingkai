import type { ApiErrorBody } from "./types";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }

  /** The session can't be used any more: start over from Step 01. */
  get sessionGone() {
    return (
      this.status === 404 ||
      this.status === 410 ||
      this.status === 401 ||
      this.code === "SESSION_NOT_FOUND" ||
      this.code === "SESSION_EXPIRED"
    );
  }
}

export { ApiClientError as ApiError };

export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (!value || typeof value !== "object") return false;
  const err = (value as Partial<ApiErrorBody>).error;
  return Boolean(err && typeof err.code === "string" && typeof err.message === "string");
}
