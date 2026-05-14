export type ApiResponse<T> = {
  data: T | null;
  error: { code: string; details?: unknown } | null;
  message: string;
};

export const ok = <T>(data: T, message = "ok"): ApiResponse<T> => ({
  data,
  error: null,
  message,
});

export const fail = (
  code: string,
  message: string,
  details?: unknown,
): ApiResponse<null> => ({
  data: null,
  error: details !== undefined ? { code, details } : { code },
  message,
});
