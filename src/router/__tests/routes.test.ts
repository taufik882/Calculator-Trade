import { describe, expect, it } from 'vitest'
import { routes } from '../routes'

describe('routes', () => {
  it('memuat empat menu utama', () => {
    const paths = routes.map((route) => route.path)
    expect(paths).toEqual(expect.arrayContaining(['/spot', '/futures', '/spread', '/settings']))
  })

  it('memuat tiga sub-tab Spot', () => {
    const spot = routes.find((route) => route.path === '/spot')
    const childPaths = spot?.children?.map((child) => child.path)
    expect(childPaths).toEqual(['cepat', 'analisis', 'average'])
  })

  it('memberi nama unik pada setiap rute bernama', () => {
    const names: string[] = []
    for (const route of routes) {
      if (typeof route.name === 'string') names.push(route.name)
      for (const child of route.children ?? []) {
        if (typeof child.name === 'string') names.push(child.name)
      }
    }
    expect(new Set(names).size).toBe(names.length)
  })
})