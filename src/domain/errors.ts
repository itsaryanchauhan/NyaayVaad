export type AppErrorCode =
  | "UNAUTHENTICATED"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "CASE_NOT_READY"
  | "CASE_PROFILE_CONFLICT"
  | "PROFILE_REVIEW_STALE"
  | "RESEARCH_CONFLICT"
  | "RESEARCH_LEASE_LOST"
  | "REPORT_CONFLICT"
  | "REPORT_LEASE_LOST"
  | "VERIFICATION_FAILED"
  | "EMBEDDING_INVALID"
  | "CORPUS_MANIFEST_INVALID"
  | "CORPUS_FILE_INVALID"
  | "DOCUMENT_UNSUPPORTED"
  | "DOCUMENT_TYPE_MISMATCH"
  | "DOCUMENT_TOO_LARGE"
  | "DOCUMENT_MALFORMED"
  | "DOCUMENT_ENCRYPTED"
  | "DOCUMENT_OCR_REQUIRED"
  | "PROVIDER_RATE_LIMITED"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_CONFIGURATION"
  | "PROVIDER_UNAVAILABLE"
  | "PROVIDER_AUTHENTICATION"
  | "PROVIDER_MALFORMED_RESPONSE"
  | "PROVIDER_MALFORMED_REQUEST"
  | "PROVIDER_FAILURE"
  | "DATABASE_FAILURE"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  constructor(
    public readonly code: AppErrorCode,
    message: string,
    public readonly status: number,
    public readonly retryable = false,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "AppError";
  }
}

export interface SafeError {
  code: AppErrorCode;
  message: string;
  retryable: boolean;
  status: number;
}

export function toSafeError(error: unknown): SafeError {
  if (error instanceof AppError) {
    return {
      code: error.code,
      message: error.message,
      retryable: error.retryable,
      status: error.status,
    };
  }

  return {
    code: "INTERNAL_ERROR",
    message: "Something went wrong. Please try again.",
    retryable: true,
    status: 500,
  };
}
