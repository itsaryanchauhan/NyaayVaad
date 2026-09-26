import { NextResponse } from "next/server";
import type { ZodType } from "zod";

import { AppError, toSafeError } from "@/domain/errors";

export function dataResponse<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status });
}

export function errorResponse(error: unknown) {
  const safe = toSafeError(error);
  return NextResponse.json(
    {
      error: {
        code: safe.code,
        message: safe.message,
        retryable: safe.retryable,
      },
    },
    { status: safe.status },
  );
}

export async function parseJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  try {
    return schema.parse(await request.json());
  } catch (error) {
    throw new AppError("INVALID_INPUT", "The request contains invalid input.", 400, false, {
      cause: error,
    });
  }
}

export function parseCaseId(value: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new AppError("INVALID_INPUT", "The case ID is invalid.", 400);
  }
  return value;
}

export function parseReportId(value: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new AppError("INVALID_INPUT", "The report ID is invalid.", 400);
  }
  return value;
}
