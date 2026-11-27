import './env.js';
import app from './app.js';
import { prisma } from './db/prisma.js';

const port = Number(process.env.PORT) || 3001;

const server = app.listen(port, () => {
  console.log(`EcoLoop API is running at http://localhost:${port}`);
});

function shutdown() {
  const deadline = setTimeout(() => server.closeAllConnections(), 10_000).unref();
  server.close(async error => {
    clearTimeout(deadline);
    try {
      await prisma.$disconnect();
      if (error) process.exitCode = 1;
    } catch {
      console.error('Database shutdown failed.');
      process.exitCode = 1;
    }
  });
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
