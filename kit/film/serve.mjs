import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
const [root, port] = process.argv.slice(2), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.woff2': 'font/woff2' };
createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)).replace(/^([.][.][\\/])+/, ''), file = join(root, path.endsWith('/') || path.endsWith('\\') ? 'index.html' : path);
  if (!existsSync(file) || !statSync(file).isFile()) { response.statusCode = 404; response.end(); return; }
  response.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream'); createReadStream(file).pipe(response);
}).listen(Number(port), () => console.log('serving', root));
