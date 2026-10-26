import { resolve } from 'node:path';

export function readRuntimeConfig(environment: NodeJS.ProcessEnv, projectDirectory: string) {
  const port = Number(environment.PORT ?? 8000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
  const seconds = Number(environment.SCAN_INTERVAL_SECONDS ?? 900);
  if (!Number.isInteger(seconds) || seconds < 60 || seconds > 86400) throw new Error('SCAN_INTERVAL_SECONDS must be between 60 and 86400');
  return { port, intervalMs: seconds * 1000,
    databasePath: resolve(projectDirectory, environment.DATA_DIRECTORY ?? 'data', 'office.sqlite'),
    typesafeKey: environment.TYPESAFE_API_KEY ?? '', gmgnKey: environment.GMGN_API_KEY ?? '',
    okx: { apiKey: environment.OKX_API_KEY ?? '', secret: environment.OKX_SECRET_KEY ?? '', passphrase: environment.OKX_PASSPHRASE ?? '' } };
}
