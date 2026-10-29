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

export async function stopWorkers(workers:{stop():Promise<void>}[]):Promise<void> {
 const results=await Promise.allSettled(workers.map(worker=>Promise.resolve().then(()=>worker.stop())));
 const failure=results.find(result=>result.status==='rejected');
 if(failure?.status==='rejected')throw failure.reason;
}
