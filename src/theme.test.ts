import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { colourRoleHex, colourRolesCss, seedColour } from 'household-ui/ui/colourRoles.ts'
import { manifest } from './pwa-manifest.ts'
import { SEED } from './seed.ts'

describe('theme', () => {
  it('has theme.css generated from the seed, following the system light/dark setting', () => {
    const css = readFileSync('src/theme.css', 'utf8')
    expect(css).toBe(colourRolesCss(seedColour(SEED)))
    expect(css).toContain('color-scheme: light dark')
  })

  it('defines the warning colour role family in light and dark', () => {
    const css = readFileSync('src/theme.css', 'utf8')
    for (const [role, cssName] of [
      ['warning', 'warning'],
      ['onWarning', 'on-warning'],
      ['warningContainer', 'warning-container'],
      ['onWarningContainer', 'on-warning-container'],
    ] as const) {
      for (const scheme of ['light', 'dark'] as const) {
        expect(css).toContain(`--md-sys-color-${cssName}: ${colourRoleHex(seedColour(SEED), role, scheme)};`)
      }
    }
  })

  describe('tonal button label contrast', () => {
    const css = readFileSync('src/theme.css', 'utf8')
    const darkStart = css.indexOf('@media (prefers-color-scheme: dark)')
    const lightBlock = css.slice(0, darkStart)
    const darkBlock = css.slice(darkStart)

    const roleHex = (block: string, name: string) => {
      const hex = block.match(new RegExp(`--md-sys-color-${name}: (#[0-9a-f]{6});`))?.[1]
      if (!hex) throw new Error(`no ${name} in theme.css block`)
      return hex
    }
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
    }
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
      return (hi! + 0.05) / (lo! + 0.05)
    }

    it.each([
      ['light', lightBlock],
      ['dark', darkBlock],
    ])('reaches 7:1 for on-secondary-container on secondary-container in %s', (_scheme, block) => {
      expect(contrast(roleHex(block, 'on-secondary-container'), roleHex(block, 'secondary-container'))).toBeGreaterThanOrEqual(7)
    })
  })

  it('takes the PWA manifest theme colour from the same seed', () => {
    expect(manifest.theme_color).toBe(SEED)
  })

  it("takes the PWA manifest's splash background from the theme's background role", () => {
    expect(manifest.background_color).toBe(colourRoleHex(seedColour(SEED), 'background', 'light'))
    expect(readFileSync('src/theme.css', 'utf8')).toContain(`--md-sys-color-background: ${manifest.background_color};`)
  })
})
