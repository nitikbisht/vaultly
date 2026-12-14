import { API_BASE_URL } from "../config";
import type { AuthResponse, AuthTokens, VaultlyUser } from "./types";

type ApiErrorBody = { error?: { code?: string; message?: string } };

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { Accept: "application/json", "Content-Type": "application/json", ...init.headers }
    });
  } catch {
    throw new Error("Unable to reach Vaultly. Check your connection and API address.");
  }

  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => ({})) as ApiErrorBody & T;
  if (!response.ok) {
    throw new Error(payload.error?.message ?? `Request failed (${response.status}).`);
  }
  return payload as T;
}

export const authApi = {
  register(input: { email: string; password: string; displayName: string }) {
    return request<{ message: string }>("/auth/register", { method: "POST", body: JSON.stringify(input) });
  },
  verifyEmail(token: string) {
    return request<{ message: string }>("/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) });
  },
  resendVerification(email: string) {
    return request<{ message: string }>("/auth/resend-verification", { method: "POST", body: JSON.stringify({ email }) });
  },
  requestPasswordReset(email: string) {
    return request<{ message: string }>("/auth/forgot-password", { method: "POST", body: JSON.stringify({ email }) });
  },
  resetPassword(token: string, newPassword: string) {
    return request<{ message: string }>("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ token, newPassword })
    });
  },
  changePassword(accessToken: string, currentPassword: string, newPassword: string) {
    return request<{ message: string }>("/auth/change-password", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ currentPassword, newPassword })
    });
  },
  login(input: { email: string; password: string; deviceName: string; platform: "ANDROID" | "IOS" | "UNKNOWN" }) {
    return request<AuthTokens>("/auth/login", { method: "POST", body: JSON.stringify(input) });
  },
  refresh(refreshToken: string) {
    return request<AuthTokens>("/auth/refresh", { method: "POST", body: JSON.stringify({ refreshToken }) });
  },
  me(accessToken: string) {
    return request<AuthResponse>("/auth/me", { headers: { Authorization: `Bearer ${accessToken}` } });
  },
  logout(accessToken: string) {
    return request<void>("/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${accessToken}` } });
  },
  updateProfile(accessToken: string, input: { displayName?: string; timezone?: string }) {
    return request<{ user: VaultlyUser }>("/users/me", { method: "PATCH", headers: { Authorization: `Bearer ${accessToken}` }, body: JSON.stringify(input) });
  }
};
