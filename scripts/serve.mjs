// Serves the static export the way a plain file host does. Used by the browser tests.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
const root = new URL('../out/', import.meta.url).pathname, port = Number(process.env.PORT ?? 4310)
const headers = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8')).headers[0].headers
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' }
createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
  const file = join(root, path.endsWith('/') ? path + 'index.html' : path)
  try {
    if (!file.startsWith(root)) throw new Error('outside')
    const body = await readFile(file)
    for (const h of headers) res.setHeader(h.key, h.value)
    res.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream')
    res.end(body)
  } catch { res.statusCode = 404; res.end('Not found') }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`))
