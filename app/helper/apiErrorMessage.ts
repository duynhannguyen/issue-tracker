import { isAxiosError } from "axios";

/** Our API answers failures with `{ error }`. Anything else is unexpected. */
export function apiErrorMessage(error: unknown): string {
  const message = isAxiosError(error) && error.response?.data?.error;
  return typeof message === "string" ? message : "Something went wrong";
}
