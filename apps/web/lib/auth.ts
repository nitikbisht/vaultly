export type AuthUser = {
  id: string;
  name: string;
  email: string;
  emailVerifiedAt: string | null;
  createdAt?: string;
};

type ApiResult<T = unknown> = { data?: T; error?: string; message?: string };

async function request<T>(path: string, body?: unknown): Promise<ApiResult<T>> {
  try {
    const response = await fetch(`/api/v1/auth/${path}`, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined
        ? { "Accept": "application/json" }
        : { "Content-Type": "application/json", "X-Vaultly-Request": "1", "Accept": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return { error: payload.error || "Something went wrong. Please try again." };
    return { data: payload, message: payload.message };
  } catch {
    return { error: "Unable to reach Vaultly. Check your connection and try again." };
  }
}

export const authApi = {
  register: (input: { name: string; email: string; password: string }) => request("register", input),
  login: (input: { email: string; password: string }) => request("login", input),
  logout: () => request("logout", {}),
  me: () => request<{ user: AuthUser }>("me"),
  verifyEmail: (token: string) => request("verify-email", { token }),
  resendVerification: (email: string) => request("email-verification/resend", { email }),
  requestPasswordReset: (email: string) => request("password-reset/request", { email }),
  resetPassword: (token: string, password: string) => request("password-reset/complete", { token, password })
};
