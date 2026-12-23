import { createServer } from 'node:http';

const PATH = '/webhooks/openai/realtime';
export function createPhoneGateway({ backendOrigin = 'http://127.0.0.1:3001', fetchImpl = globalThis.fetch, officeStream } = {}) {
  const target = new URL(backendOrigin);
  if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1' || target.username || target.password || target.pathname !== '/' || target.search || target.hash) throw new Error('The phone gateway requires a loopback HTTP backend.');
  const server = createServer({ maxHeaderSize: 16384 }, async (request, response) => {
    if (officeStream && request.url === officeStream.route) return officeStream.handle(request, response);
    const reply = (status, body) => {
      if (response.destroyed || response.writableEnded) return;
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(body);
    };
    if (request.method !== 'POST' || request.url !== PATH) { reply(404, '{"error":{"code":"NOT_FOUND"}}'); request.resume(); return; }
    if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
        (request.headers['content-encoding'] && request.headers['content-encoding'] !== 'identity')) {
      reply(415, '{"error":{"code":"JSON_REQUIRED"}}'); request.resume(); return;
    }
    if (Number(request.headers['content-length'] ?? 0) > 32768) { reply(413, '{"error":{"code":"PAYLOAD_TOO_LARGE"}}'); request.resume(); return; }
    try {
      const body = await new Promise((resolve, reject) => {
        let bytes = 0;
        let done = false;
        const chunks = [];
        request.on('data', chunk => {
          if (done) return;
          bytes += chunk.length;
          if (bytes > 32768) { done = true; chunks.length = 0; reply(413, '{"error":{"code":"PAYLOAD_TOO_LARGE"}}'); resolve(null); }
          else chunks.push(chunk);
        });
        request.on('end', () => { if (!done) { done = true; resolve(Buffer.concat(chunks)); } });
        request.on('error', () => { if (!done) { done = true; reject(new Error('Request interrupted.')); } });
      });
      if (body === null || response.destroyed) return;
      const headers = { 'Content-Type': 'application/json' };
      for (const name of ['webhook-id', 'webhook-timestamp', 'webhook-signature']) {
        const value = request.headers[name];
        if (value !== undefined) headers[name] = Array.isArray(value) ? value.join(',') : value;
      }
      const upstream = await fetchImpl(target.origin + PATH, {
        method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(25000),
      });
      const text = await upstream.text();
      if (Buffer.byteLength(text) > 65536) throw new Error('Invalid backend response.');
      reply(upstream.status, text);
    } catch { reply(503, '{"error":{"code":"PHONE_UNAVAILABLE"}}'); }
  });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.maxRequestsPerSocket = 100;
  if (officeStream) server.on('upgrade', officeStream.upgrade);
  return server;
}
