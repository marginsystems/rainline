import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { createGzip } from 'node:zlib';
const [root, port] = process.argv.slice(2), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)).replace(/^([.][.][\\/])+/, ''), file = join(root, path.endsWith('/') || path.endsWith('\\') ? 'index.html' : path);
  if (!existsSync(file) || !statSync(file).isFile()) { response.statusCode = 404; response.end(); return; }
  const type = types[extname(file)] ?? 'application/octet-stream', packed = /javascript|css|json|html|svg/.test(type) && /gzip/.test(request.headers['accept-encoding'] ?? '');
  response.setHeader('content-type', type);
  if (packed) { response.setHeader('content-encoding', 'gzip'); createReadStream(file).pipe(createGzip({ level: 6 })).pipe(response); } else createReadStream(file).pipe(response);
}).listen(Number(port), () => console.log('serving', root));
