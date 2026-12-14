import dotenv from 'dotenv';

dotenv.config();

const requiredEnv = ['DATABASE_URL', 'SESSION_SECRET', 'API_URL', 'WEB_URL', 'CORS_ORIGINS'];

for (const key of requiredEnv) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

export const config = {
  port: parseInt(process.env.PORT ?? '3000', 10),
  databaseUrl: process.env.DATABASE_URL!,
  sessionSecret: process.env.SESSION_SECRET!,
  apiUrl: process.env.API_URL!,
  webUrl: process.env.WEB_URL!,
  corsOrigins: process.env.CORS_ORIGINS!.split(',').map((s) => s.trim()).filter(Boolean),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  bcryptRounds: parseInt(process.env.ARGON2ID_MEMORY_COST ?? '65536', 10),
} as const;

export const isSecureContext = config.nodeEnv === 'production';
