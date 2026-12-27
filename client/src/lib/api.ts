export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export class ApiError extends Error {
  readonly status: number;
  readonly data: unknown;

  constructor(status: number, message: string, data: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

interface ApiRequestOptions extends RequestInit {
  token?: string | null;
}

export async function apiFetch<T>(
  path: string,
  { token, headers, ...options }: ApiRequestOptions = {}
): Promise<T> {
  const requestHeaders = new Headers(headers);
  if (options.body && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }
  if (token) {
    requestHeaders.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: requestHeaders
  });
  const contentType = response.headers.get("content-type") ?? "";
  let data: unknown = null;

  if (contentType.includes("application/json")) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  } else if (!response.ok) {
    data = await response.text();
  }

  if (!response.ok) {
    const errorData =
      typeof data === "object" && data !== null
        ? (data as { error?: unknown; message?: unknown })
        : null;
    const message =
      (typeof errorData?.error === "string" && errorData.error) ||
      (typeof errorData?.message === "string" && errorData.message) ||
      (typeof data === "string" && data) ||
      response.statusText ||
      "Request failed";
    throw new ApiError(response.status, message, data);
  }

  return data as T;
}
