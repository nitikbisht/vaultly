export const API_VERSION = "v1" as const;

export type HealthStatus = {
  status: "ok" | "ready" | "not_ready";
  service?: string;
  version?: string;
};
