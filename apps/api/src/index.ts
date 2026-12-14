import { createApp } from './app';
import { config } from './config';
import { prisma } from './lib/prisma';

const app = createApp();

async function start(): Promise<void> {
  try {
    await app.listen(config.port, '0.0.0.0', () => {
      // eslint-disable-next-line no-console
      console.log(
        `Vaultly API listening on port ${config.port} (${config.nodeEnv})`
      );
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Failed to start server:', err);
    await prisma.$disconnect();
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  // eslint-disable-next-line no-console
  console.log('SIGTERM received, shutting down gracefully');
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  // eslint-disable-next-line no-console
  console.log('SIGINT received, shutting down gracefully');
  await prisma.$disconnect();
  process.exit(0);
});

start();
