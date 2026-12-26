import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * Penjaga konfigurasi penutup (Fase 7): header keamanan dan CSP pada vercel.json, versi Node pada
 * package.json, serta pola kode yang akan melanggar CSP. Dijalankan dari akar proyek. Tes ini gagal bila
 * seseorang melonggarkan CSP atau memasukkan pola berbahaya tanpa sengaja, bukan membuktikan bahwa
 * peramban tidak mengeluh: pemeriksaan di peramban (npm run preview:headers) tetap diperlukan.
 */
const root = process.cwd()
const read = (path: string) => readFileSync(join(root, path), 'utf8')

interface HeaderRule {
  source: string
  headers: { key: string; value: string }[]
}
const rules = (JSON.parse(read('vercel.json')) as { headers: HeaderRule[] }).headers
const allRoutes = rules.find((rule) => rule.source === '/(.*)')
const headerValue = (key: string) => allRoutes?.headers.find((header) => header.key.toLowerCase() === key.toLowerCase())?.value

function parseCsp(policy: string): Map<string, string[]> {
  const directives = new Map<string, string[]>()
  for (const part of policy.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/)
    if (name) directives.set(name, sources)
  }
  return directives
}

function walk(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) return entry === '__tests__' || entry === 'node_modules' ? [] : walk(path)
    return /\.(vue|ts)$/.test(entry) ? [path] : []
  })
}

describe('vercel.json: Content-Security-Policy', () => {
  const csp = parseCsp(headerValue('Content-Security-Policy') ?? '')

  it('ada pada seluruh rute', () => {
    expect(headerValue('Content-Security-Policy')).toBeTruthy()
  })

  it.each([
    ['default-src', ["'self'"]],
    ['script-src', ["'self'"]],
    ['style-src', ["'self'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', ["'none'"]],
    ['connect-src', ["'self'"]],
  ])('direktif %s tepat', (directive, expected) => {
    expect(csp.get(directive)).toEqual(expected)
  })

  it('tidak ada unsafe-eval, unsafe-inline, atau sumber wildcard pada direktif mana pun', () => {
    for (const [directive, sources] of csp) {
      expect(sources, directive).not.toContain("'unsafe-eval'")
      expect(sources, directive).not.toContain("'unsafe-inline'")
      expect(sources, directive).not.toContain('*')
      expect(sources, directive).not.toContain('http:')
    }
  })

  it('gambar dan font hanya dari origin sendiri (gambar boleh data:)', () => {
    expect(csp.get('img-src')).toEqual(["'self'", 'data:'])
    expect(csp.get('font-src')).toEqual(["'self'"])
  })
})

describe('vercel.json: header lain', () => {
  it('nosniff, anti-framing, referrer, dan izin perangkat', () => {
    expect(headerValue('X-Content-Type-Options')).toBe('nosniff')
    expect(headerValue('X-Frame-Options')).toBe('DENY')
    expect(headerValue('Referrer-Policy')).toBe('no-referrer')
    expect(headerValue('Permissions-Policy')).toContain('camera=()')
    expect(headerValue('Permissions-Policy')).toContain('microphone=()')
    expect(headerValue('Permissions-Policy')).toContain('geolocation=()')
    expect(headerValue('Cross-Origin-Opener-Policy')).toBe('same-origin')
  })

  it('aset ber-hash di-cache selamanya (immutable)', () => {
    const assets = rules.find((rule) => rule.source === '/assets/(.*)')
    expect(assets?.headers).toEqual([{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }])
  })
})

describe('package.json dan index.html', () => {
  it('build Vercel dikunci ke Node 24 (CP-14)', () => {
    const pkg = JSON.parse(read('package.json')) as { engines?: { node?: string }; scripts?: Record<string, string> }
    expect(pkg.engines?.node).toBe('24.x')
    expect(pkg.scripts?.build).toBeTruthy()
  })

  it('index.html tanpa skrip atau gaya inline, dengan satu skrip modul', () => {
    const html = read('index.html')
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    expect(scripts).toHaveLength(1)
    expect(scripts[0]![1]).toContain('type="module"')
    expect(scripts[0]![1]).toContain('src=')
    expect(scripts[0]![2].trim()).toBe('')
    expect(html).not.toMatch(/<style\b/i)
    expect(html).not.toMatch(/\sstyle\s*=/i)
    expect(html).not.toMatch(/\son[a-z]+\s*=/i)
  })
})

describe('kode sumber: pola yang melanggar CSP atau membuka XSS', () => {
  const files = walk(join(root, 'src'))
  const forbidden: [string, RegExp][] = [
    ['v-html', /v-html\s*=/],
    ['eval(', /\beval\s*\(/],
    ['new Function(', /new\s+Function\s*\(/],
    ['document.write', /document\.write\s*\(/],
    ['innerHTML =', /\.innerHTML\s*=/],
    ['style inline pada templat', /<[a-zA-Z][^>]*\sstyle\s*=\s*["']/],
    ['binding :style', /\s:style\s*=/],
  ]

  it('ada berkas sumber yang diperiksa', () => {
    expect(files.length).toBeGreaterThan(0)
  })

  it.each(forbidden)('tidak memakai %s', (_label, pattern) => {
    const offenders = files.filter((file) => pattern.test(readFileSync(file, 'utf8'))).map((file) => relative(root, file))
    expect(offenders).toEqual([])
  })

  it('zod dikonfigurasi tanpa JIT agar tidak memicu pelanggaran unsafe-eval di Console', () => {
    expect(read('src/main.ts')).toMatch(/z\.config\(\s*\{\s*jitless:\s*true\s*\}\s*\)/)
  })
})

describe('kontras (WCAG AA) pada kelas Tailwind', () => {
  const files = walk(join(root, 'src'))
  const used = (pattern: RegExp) =>
    files.flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(pattern)].map((match) => ({ file: relative(root, file), value: Number(match[1]) })),
    )

  it('teks redup (text-teks/N) tidak di bawah 60 persen: di bawah itu kontras pada permukaan kurang dari 4,5:1', () => {
    const offenders = used(/text-teks\/(\d+)/g).filter((item) => item.value < 60)
    expect(offenders).toEqual([])
  })

  it('batas komponen (border-white/N) hanya dekoratif (10 ke bawah) atau cukup terlihat (40 ke atas, 3:1)', () => {
    const offenders = used(/border-white\/(\d+)/g).filter((item) => item.value > 10 && item.value < 40)
    expect(offenders).toEqual([])
  })
})