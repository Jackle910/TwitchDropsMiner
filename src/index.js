import WebServer from './server.js';
import { config } from './config.js';

async function main() {
  console.log('Twitch Drops Miner - Web Edition');
  console.log('================================\n');

  const port = process.env.PORT || 3000;

  try {
    const server = new WebServer(port);
    await server.start();

    // Handle graceful shutdown
    const shutdown = async (signal) => {
      console.log(`\n${signal} received. Shutting down gracefully...`);
      await server.stop();
      process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    console.log('Press Ctrl+C to stop the server');
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

main();
