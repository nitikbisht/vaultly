import type { DevicePlatform } from "./generated/prisma/client.js";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        userId: string;
        sessionId: string;
        platform: DevicePlatform;
      };
    }
  }
}

export {};
