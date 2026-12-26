// Menyajikan folder dist/ dengan header yang sama seperti vercel.json, untuk memeriksa CSP di peramban
// sebelum deploy: `npm run build && npm run preview:headers`, lalu buka http://localhost:4173 dan
// perhatikan Console peramban. Setiap pesan "Refused to ..." adalah pelanggaran CSP yang harus diperbaiki.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const dist = join(root, 'dist')
const port = Number(process.argv[2] ?? 4173)
const config = JSON.parse(await readFile(join(root, 'vercel.json'), 'utf8'))
const rules = (config.headers ?? []).map((rule) => ({ pattern: new RegExp(`^${rule.source}$`), headers: rule.headers }))

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
}

createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost')
  let pathname = decodeURIComponent(url.pathname)
  const target = normalize(join(dist, pathname.endsWith('/') ? `${pathname}index.html` : pathname))
  // Cegah keluar dari folder dist (path traversal).
  if (!target.startsWith(dist)) {
    response.writeHead(403).end('Dilarang')
    return
  }
  try {
    if (!(await stat(target)).isFile()) throw new Error('bukan berkas')
    const body = await readFile(target)
    const headers = { 'Content-Type': TYPES[extname(target)] ?? 'application/octet-stream' }
    for (const rule of rules) {
      if (rule.pattern.test(pathname)) for (const { key, value } of rule.headers) headers[key] = value
    }
    response.writeHead(200, headers)
    response.end(request.method === 'HEAD' ? undefined : body)
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Tidak ditemukan')
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`dist/ disajikan dengan header vercel.json di http://localhost:${port}`)
})