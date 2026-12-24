import { createServer } from 'node:http';
import { connect as connectNet } from 'node:net';
import { readFile } from 'node:fs/promises';
import { createReadStream, existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const port = Number(process.env.PORT || 5174);
const apiTarget = process.env.API_TARGET || 'http://127.0.0.1:8001';
const wsTarget = new URL(process.env.WS_TARGET || apiTarget);
const distDir = join(process.cwd(), 'dist');

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

async function proxyApi(req, res) {
  const targetUrl = new URL(req.url, apiTarget);
  const headers = new Headers(req.headers);
  // 以下头不能转发给后端：
  // 1) x-forwarded-proto：undici 会据此误判目标为 HTTPS，对纯 HTTP 的 8001 错误发起
  //    TLS 握手，报 ERR_SSL_WRONG_VERSION_NUMBER；
  // 2) host：后端只认自己的地址；
  // 3) connection/transfer-encoding 等“逐跳头”：只在相邻一段连接上有意义，代理必须摘除。
  for (const name of [
    'host',
    'x-forwarded-proto',
    'connection',
    'keep-alive',
    'proxy-connection',
    'transfer-encoding',
    'upgrade',
    'te',
    'trailer',
  ]) {
    headers.delete(name);
  }

  const response = await fetch(targetUrl, {
    method: req.method,
    headers,
    body: ['GET', 'HEAD'].includes(req.method) ? undefined : req,
    duplex: 'half',
  });

  res.writeHead(response.status, Object.fromEntries(response.headers));
  if (response.body) {
    for await (const chunk of response.body) {
      res.write(chunk);
    }
  }
  res.end();
}

function resolveStaticPath(urlPath) {
  const cleanPath = normalize(decodeURIComponent(urlPath.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
  const requested = join(distDir, cleanPath);
  if (existsSync(requested) && !requested.endsWith('/')) {
    return requested;
  }
  return join(distDir, 'index.html');
}

const server = createServer(async (req, res) => {
  try {
    if (req.url?.startsWith('/api/')) {
      await proxyApi(req, res);
      return;
    }

    const filePath = resolveStaticPath(req.url || '/');
    const ext = extname(filePath);
    const statHeaders = {
      'Content-Type': mimeTypes[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    };

    await readFile(filePath);
    res.writeHead(200, statHeaders);
    createReadStream(filePath).pipe(res);
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Server error');
  }
});

server.on('upgrade', (req, socket, head) => {
  if (!req.url?.startsWith('/ws')) {
    socket.destroy();
    return;
  }

  const targetSocket = connectNet(Number(wsTarget.port || 80), wsTarget.hostname, () => {
    targetSocket.write(
      `GET ${req.url} HTTP/1.1\r\n` +
      `Host: ${wsTarget.host}\r\n` +
      Object.entries(req.headers)
        .filter(([name]) => name.toLowerCase() !== 'host')
        .map(([name, value]) => `${name}: ${value}`)
        .join('\r\n') +
      '\r\n\r\n'
    );
    if (head.length) targetSocket.write(head);
    socket.pipe(targetSocket);
    targetSocket.pipe(socket);
  });

  targetSocket.on('error', () => socket.destroy());
  socket.on('error', () => targetSocket.destroy());
});

server.listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log(`Word PK production server running at http://127.0.0.1:${port}`);
});
