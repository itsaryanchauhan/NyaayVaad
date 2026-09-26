import type { ZodType } from "zod";

export interface StructuredInput<T> {
  system: string;
  prompt: string;
  schemaName: string;
  schema: ZodType<T>;
}

export interface StructuredProvider {
  generateStructured<T>(input: StructuredInput<T>): Promise<T>;
}
