import * as live from "./live";
import * as mock from "./mock";

export { ApiError, ERROR_CODES, errorMessage, type Api } from "./api";
export * from "./error";
export * from "./types";

const isLive = process.env.NEXT_PUBLIC_API_MODE === "live";

export const api = isLive ? live : mock;
