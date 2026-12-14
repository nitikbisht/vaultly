import type { HealthStatus } from "@vaultly/shared";

export type ApiClientOptions = { baseUrl: string; fetcher?: typeof fetch };

export function createApiClient({ baseUrl, fetcher = fetch }: ApiClientOptions) {
  const normalizedBaseUrl = baseUrl.replace(/\/$/, "");
  return {
    async getLiveness(): Promise<HealthStatus> {
      const response = await fetcher(`${normalizedBaseUrl}/health/live`);
      if (!response.ok) throw new Error(`API liveness check failed (${response.status})`);
      return response.json() as Promise<HealthStatus>;
    },
    async getReadiness(): Promise<HealthStatus> {
      const response = await fetcher(`${normalizedBaseUrl}/health/ready`);
      if (!response.ok) throw new Error(`API readiness check failed (${response.status})`);
      return response.json() as Promise<HealthStatus>;
    }
  };
}
