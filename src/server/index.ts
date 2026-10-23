import { createServer, type Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApiRequest } from './api/scenarios.ts';

const staticFiles: Record<string, { file: string; contentType: string }> = {
  '/': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/index.html': { file: 'index.html', contentType: 'text/html; charset=utf-8' },
  '/app.js': { file: 'app.js', contentType: 'text/javascript; charset=utf-8' },
  '/styles.css': { file: 'styles.css', contentType: 'text/css; charset=utf-8' },
};

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

export function createApplicationServer(publicDirectory: string): Server {
  return createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const apiResponse = handleApiRequest(new Request(url, { method: request.method }));
      if (apiResponse) {
        response.writeHead(apiResponse.status, { ...securityHeaders, ...Object.fromEntries(apiResponse.headers) });
        response.end(Buffer.from(await apiResponse.arrayBuffer()));
        return;
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.writeHead(405, { ...securityHeaders, Allow: 'GET, HEAD' });
        response.end();
        return;
      }
      const asset = staticFiles[url.pathname];
      if (!asset) {
        response.writeHead(404, securityHeaders);
        response.end();
        return;
      }
      const contents = await readFile(join(publicDirectory, asset.file));
      response.writeHead(200, { ...securityHeaders, 'Content-Type': asset.contentType, 'Cache-Control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : contents);
    } catch (error) {
      console.error('Request failed:', error);
      response.writeHead(500, securityHeaders);
      response.end('Internal server error');
    }
  });
}

const executedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executedDirectly) {
  const publicDirectory = join(dirname(fileURLToPath(import.meta.url)), 'public');
  const port = Number(process.env.PORT ?? 8000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535');
  createApplicationServer(publicDirectory).listen(port, '127.0.0.1', () => {
    console.log(`AI 可视化交易已启动：http://127.0.0.1:${port}`);
  });
}
