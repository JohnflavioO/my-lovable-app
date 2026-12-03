export class DataLoadTimeoutError extends Error {
  readonly code = 'DATA_LOAD_TIMEOUT';
  constructor(readonly route: string, readonly timeoutMs: number) {
    super(`A consulta demorou mais de ${Math.round(timeoutMs / 1000)} segundos.`);
    this.name = 'DataLoadTimeoutError';
  }
}

export async function withDataLoadTimeout<T>(
  promise: PromiseLike<T>,
  route: string,
  timeoutMs = 12000,
): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        timeoutId = setTimeout(() => reject(new DataLoadTimeoutError(route, timeoutMs)), timeoutMs);
      }),
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export function logDataLoadFailure(route: string, role: string, error: unknown) {
  const err = error instanceof Error ? error : new Error(String(error));
  console.error('[CRM_DATA_LOAD]', {
    route,
    role,
    occurred_at: new Date().toISOString(),
    error_name: err.name,
    error_code: (err as Error & { code?: string }).code || null,
    message: err.message,
  });
}
