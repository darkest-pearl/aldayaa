import { NextResponse } from "next/server";

/**
 * Create a standardized success response payload.
 * @template T
 * @param {T} [data={}] - Data payload to return to the client.
 * @param {ResponseInit} [init={}] - Optional NextResponse init options.
 * @returns {NextResponse} JSON response with success flag.
 */
export function success(data = {}, init = {}) {
  return NextResponse.json({ success: true, data, error: null }, init);
}

/**
 * Create a standardized failure response payload.
 * @param {string} [error="Request failed"] - Human-readable error message.
 * @param {number} [status=400] - HTTP status code to return.
 * @param {Record<string, unknown>} [extras={}] - Additional metadata to include.
 * @returns {NextResponse} JSON response with failure flag.
 */
export function failure(error = "Request failed", status = 400, extras = {}) {
  const safeStatus = Number.isInteger(status) ? status : 400;
  const safeExtras = extras && typeof extras === "object" ? extras : {};
  return NextResponse.json({ success: false, data: null, error, ...safeExtras }, { status: safeStatus });
}

/**
 * Normalize unexpected errors into a consistent API failure response.
 * @param {unknown} error - Error thrown during request handling.
 * @returns {NextResponse} JSON error response with inferred status code.
 */
export function handleApiError(error) {
  if (error?.code === 'UNAUTHORIZED') return failure('Unauthorized', 401);
  if (error?.code === 'FORBIDDEN') return failure('Forbidden', 403);
  if (error?.code === 'P2034') return failure('Concurrent change, retry the request', 409);
  if (error?.code === 'P2003') return failure('Related record unavailable or still in use', 409);
  if (error?.code === 'P2002') return failure('Conflicting record', 409);
  if (error?.code === 'P2025') return failure('Record not found', 404);
  if (Number.isInteger(error?.status) && error.status >= 400 && error.status < 500) {
    return failure(error.message, error.status);
  }
  return failure('Unexpected server error', 500);
}
