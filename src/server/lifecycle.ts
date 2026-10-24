import type { Server } from 'node:http';

export async function shutdownObservation(server: Server, runner: { stop(): Promise<void> }, store: { close(): void }): Promise<void> {
  try {
    await runner.stop();
  } finally {
    try {
      if (server.listening) await new Promise<void>((done) => server.close(() => done()));
    } finally {
      store.close();
    }
  }
}
