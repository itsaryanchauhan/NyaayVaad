export interface RetryOptions {
  maxRetries: number;
  delayMs(attempt: number, error: unknown): number;
  shouldRetry(error: unknown): boolean;
  sleep(milliseconds: number): Promise<void>;
}

export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions,
): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await operation(attempt);
    } catch (error) {
      if (attempt >= options.maxRetries || !options.shouldRetry(error)) throw error;
      await options.sleep(options.delayMs(attempt, error));
    }
  }
}

