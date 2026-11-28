/** Error with an HTTP status and a stable machine-readable code. */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function isTimeoutError(err: unknown): boolean {
  return err instanceof Error && (err.name === "TimeoutError" || err.message === "timeout");
}

export function isClientDisconnect(signal: AbortSignal | undefined): boolean {
  return signal?.reason instanceof Error && signal.reason.message === "client_disconnected";
}
