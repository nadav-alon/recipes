import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/screens.css', 'utf8')
const themeCss = readFileSync('src/theme.css', 'utf8')
const rulesStarting = (selector: string) => [...css.matchAll(new RegExp(`${selector}[^{,]*\\{[^}]*\\}`, 'g'))].map((m) => m[0]).join('\n')
const rule = (selector: string) => new RegExp(`${selector}\\s*\\{[^}]*\\}`).exec(css)?.[0] ?? ''

describe('screen layout', () => {
  it('styles no bare main, article or form, which would fight household-ui\'s CentredCard', () => {
    expect(css).not.toMatch(/^(main|article|form)\s*[,{]/m)
  })

  it('lets an editor section shrink below its content so no screen scrolls sideways at phone width', () => {
    expect(rule('\\.editor-section')).toMatch(/min-width:\s*0/)
  })

  it('styles no fieldset, whose browser-default groove belongs to no theme token', () => {
    expect(css).not.toMatch(/fieldset/)
  })

  it('keeps the screen column inside the viewport and wraps long text', () => {
    const column = rule('\\.screen')
    expect(column).toMatch(/max-width:\s*var\(--shell-content-width\)/)
    expect(column).toMatch(/min-width:\s*0/)
    expect(column).toMatch(/overflow-wrap:\s*anywhere/)
  })
})

describe('screen column on desktop', () => {
  const wide = /@media \(min-width: 600px\)\s*\{[^@]*?\.screen,\s*\.recipe-messages\s*\{[^}]*\}/.exec(css)?.[0] ?? ''

  it('has a 600px block holding the column rule', () => {
    expect(wide, 'no 600px media block with a `.screen, .recipe-messages` rule found').not.toBe('')
  })

  it('starts at the bar title from 600px, for the screen and the messages above the editor alike', () => {
    expect(wide).toMatch(/margin-inline:\s*var\(--shell-column-start\)\s+auto/)
  })

  it('never outgrows the room right of its start', () => {
    expect(wide).toMatch(/width:\s*calc\(100%\s*-\s*var\(--shell-column-start\)\)/)
  })
})

describe('pre-Household cards', () => {
  it('wrap long text so a 360px screen does not scroll sideways', () => {
    expect(rule('\\.ui-centred-card')).toMatch(/overflow-wrap:\s*anywhere/)
  })

  it("reserves the circular indicator's 3rem on the Unreachable card so Retry and Sign out do not move", () => {
    expect(rule('\\.gate-retry-progress')).toMatch(/min-block-size:\s*3rem/)
  })

  it('keeps the on-primary label colour over the card\'s link colour', () => {
    const link = /\.ui-centred-card__surface a\.ui-button--filled[^{]*\{[^}]*\}/.exec(css)?.[0] ?? ''
    expect(link).toMatch(/color:\s*var\(--md-sys-color-on-primary\)/)
    for (const state of [':visited', ':hover', ':focus-visible']) expect(link, state).toContain(`a.ui-button--filled${state}`)
  })

  // The kit half rests on the ui-button class pins in src/gate/AuthGate.test.tsx; don't delete them as unrelated.
  it('drops the underline and leaves the 48px target to the kit', () => {
    const link = /\.ui-centred-card__surface a\.ui-button--filled[^{]*\{[^}]*\}/.exec(css)?.[0] ?? ''
    expect(link).toMatch(/text-decoration:\s*none/)
    expect(link).not.toMatch(/min-height/)
  })
})

describe('Ingredient flag colours', () => {
  const flagRules = css.match(/\.ingredient-flag[^{]*\{[^}]*\}/g) ?? []

  it('colours Missing from the theme error tokens and Running low from its warning tokens', () => {
    expect(rule('\\.ingredient-flag--missing')).toMatch(/background:\s*var\(--md-sys-color-error-container\)[^}]*color:\s*var\(--md-sys-color-on-error-container\)/)
    expect(rule('\\.ingredient-flag--running-low')).toMatch(/background:\s*var\(--md-sys-color-warning-container\)[^}]*color:\s*var\(--md-sys-color-on-warning-container\)/)
  })

  it('has every colour token a flag uses in both the light and the dark block of the theme', () => {
    const dark = themeCss.indexOf('prefers-color-scheme: dark')
    expect(dark).toBeGreaterThan(0)
    const tokens = new Set(flagRules.flatMap((flagRule) => [...flagRule.matchAll(/var\((--md-sys-color-[\w-]+)\)/g)].map((match) => match[1])))
    expect(tokens.size).toBeGreaterThan(0)
    for (const token of tokens) {
      expect(themeCss.slice(0, dark), `${token} in light`).toContain(`${token}:`)
      expect(themeCss.slice(dark), `${token} in dark`).toContain(`${token}:`)
    }
  })

  it('writes no colour literal for a flag', () => {
    expect(flagRules.length).toBeGreaterThan(0)
    expect(flagRules.join('\n')).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i)
  })
})

describe('Editor section Add button', () => {
  it('hugs its label at the start of the column', () => {
    expect(rule('\\.editor-section > \\.ui-button,\\s*\\.row-card > \\.ui-button')).toMatch(/align-self:\s*flex-start/)
  })
})

describe('Row card', () => {
  it('is outlined in a theme colour-role token, with a gap between consecutive cards', () => {
    const card = rule('\\.row-card')
    expect(card).toMatch(/border:\s*1px solid var\(--md-sys-color-outline-variant\)/)
    expect(card).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i)
    expect(card).not.toMatch(/margin/) // the section's own gap separates the cards
    expect(rule('\\.editor-section')).toMatch(/gap:\s*var\(--md-sys-spacing-\d+\)/)
  })

  it('has no inset from its section, and the same gap between its fields as the form has between its own', () => {
    expect(rule('\\.editor-section')).not.toMatch(/padding|margin/)
    expect(rule('\\.row-card')).toMatch(/display:\s*flex[^}]*flex-direction:\s*column[^}]*gap:\s*var\(--md-sys-spacing-4\)/)
    expect(rule('\\.screen')).toMatch(/gap:\s*var\(--md-sys-spacing-4\)/)
  })

  it("keeps the card's gap the only space between its children, and its buttons their width", () => {
    expect(css).toMatch(/\.row-card > p,\s*\.row-card > ul\s*\{[^}]*margin:\s*0/)
    expect(rule('\\.editor-section > \\.ui-button,\\s*\\.row-card > \\.ui-button')).toMatch(/align-self:\s*flex-start/)
    expect(rule('\\.catalogue-hand-off')).not.toMatch(/margin/)
  })

  it('pads 16px, the spacing-4 step', () => {
    expect(rule('\\.row-card')).toMatch(/padding:\s*var\(--md-sys-spacing-4\)/)
  })

  it('sets the title, which a step shares, in the title-medium tokens', () => {
    const title = rule('\\.row-card-title')
    for (const part of ['size', 'weight', 'line-height', 'tracking']) {
      expect(title).toMatch(new RegExp(`var\\(--md-sys-typescale-title-medium-${part}\\)`))
    }
    expect(title).not.toMatch(/font-weight:\s*\d/)
  })

  it('puts the name and the row controls on one line in the header', () => {
    const header = rule('\\.row-card-header')
    expect(header).toMatch(/display:\s*flex/)
    expect(header).toMatch(/justify-content:\s*space-between/)
    expect(rule('\\.row-card-title')).toMatch(/min-width:\s*0/)
  })
})

describe('Ingredient quantity and unit row', () => {
  it('lays the two fields side by side, each allowed to shrink so the row cannot overflow', () => {
    expect(rule('\\.quantity-unit')).toMatch(/display:\s*flex/)
    expect(rule('\\.quantity-unit')).toMatch(/align-items:\s*flex-start/)
    expect(rule('\\.quantity-unit > \\*')).toMatch(/flex:\s*1 1 0/)
    expect(rule('\\.quantity-unit > \\*')).toMatch(/min-width:\s*0/)
  })
})

describe('step textareas in the editor', () => {
  it('grow with their text, without scrolling inside, only where the browser supports field-sizing', () => {
    expect(css).toMatch(/@supports\s*\(field-sizing:\s*content\)\s*\{\s*\.step-row textarea/)
    const area = rule('\\.step-row textarea')
    expect(area).toMatch(/field-sizing:\s*content/)
    expect(area).toMatch(/min-height:\s*2lh/)
    expect(area).toMatch(/overflow-y:\s*hidden/)
    expect(area).toMatch(/resize:\s*none/)
  })
})

describe('step cards in the editor', () => {
  it("show their number once, in the card's header, hiding the textarea's own label from sight", () => {
    const label = rule('\\.step-row \\.ui-field__label')
    expect(label).toMatch(/position:\s*absolute/)
    expect(label).toMatch(/clip-path:\s*inset\(50%\)/)
  })

  it("leave no notch in the textarea's outline for the hidden label", () => {
    const notch = rule(
      '\\.step-row \\.ui-field__control:is\\(:focus, :not\\(:placeholder-shown\\)\\) ~ \\.ui-field__outline > \\.ui-field__notch',
    )
    expect(notch).toMatch(/max-width:\s*0\.01px/)
  })
})

describe('step list in the recipe view', () => {
  it('top-aligns each number with its first line and spaces items by the step gap, with no minimum height', () => {
    const item = rule('\\.step-list > li')
    expect(item).toMatch(/display:\s*flex/)
    expect(item).toMatch(/align-items:\s*flex-start/)
    expect(item).not.toMatch(/min-height/)
    expect(rule('\\.step-list > li \\+ li')).toMatch(/margin-top:\s*var\(--md-sys-spacing-3\)/)
  })
})

describe('step text in the recipe view', () => {
  it('keeps the line breaks a step was saved with', () => {
    expect(rule('\\.step-list > li')).toMatch(/white-space:\s*pre-line/)
  })
})

// A rule whose selector list may group the class with others, as the text-action links are.
const ruleOf = (name: string) => new RegExp(`(?:^|\\})[^{}]*\\.${name}\\s*(?:,[^{}]*)?\\{[^}]*\\}`).exec(css)?.[0] ?? ''

describe.each(['catalogue-hand-off-link', 'source-link'])('the .%s text-action link', (name) => {
  // The kit half rests on the ui-button class pins in src/recipes/RecipeView.test.tsx (two) and src/editor/RecipeEditor.test.tsx; don't delete them as unrelated.
  it("sets no min-height in any rule, leaving the 48px target to the kit's .ui-button", () => {
    const overrides = (css.match(/[^{}]+\{[^}]*\}/g) ?? []).filter((block) => {
      const selector = block.slice(0, block.indexOf('{'))
      return new RegExp(`\\.${name}(?![\\w-])`).test(selector) && /min-height/.test(block)
    })
    expect(overrides).toEqual([])
  })

  it('has no underline on its link', () => {
    expect(ruleOf(name)).toMatch(/text-decoration:\s*none/)
  })
})

const noButtonSnackbar = ':root:not(:has(.ui-fab)) .ui-snackbar'
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

describe('floating button and snackbar placement', () => {
  it('declares no bottom bar and no side rail, so household-ui places them for an app without either', () => {
    const root = rule(':root')
    expect(root).toMatch(/--shell-bar-height:\s*0(rem)?\s*;/)
    expect(root).toMatch(/--shell-rail-width:\s*0(rem)?\s*;/)
  })

  it('sits one spacing step above the safe-area clearance when no floating button is on the page, at every width', () => {
    const outsideMedia = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
    const snackbar = new RegExp(`${escapeRegExp(noButtonSnackbar)}\\s*\\{[^}]*\\}`).exec(outsideMedia)?.[0] ?? ''
    expect(snackbar).toMatch(/bottom:\s*calc\(var\(--shell-bottom-clearance\)\s*\+\s*var\(--md-sys-spacing-4\)\)\s*;/)
  })

  it('leaves household-ui\'s offset above the button while the button is shown', () => {
    const settingBottom = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*\.ui-snackbar[^{}]*)\{([^}]*)\}/g)]
      .filter((m) => /(^|[;\s])bottom\s*:/.test(m[2]))
      .map((m) => m[1].trim())
    expect(settingBottom.length).toBeGreaterThan(0)
    expect(settingBottom.every((selector) => selector === noButtonSnackbar)).toBe(true)
  })

  it('loads the override after household-ui tokens so it wins', () => {
    const entrySource = readFileSync('src/main.tsx', 'utf8')
    const tokens = entrySource.indexOf('household-ui/ui/tokens.css')
    const screens = entrySource.indexOf('./screens.css')
    expect(tokens).toBeGreaterThanOrEqual(0)
    expect(screens).toBeGreaterThanOrEqual(0)
    expect(tokens).toBeLessThan(screens)
  })
})

describe('sign-in screen', () => {
  // The kit half is pinned by the ui-button class checks in src/gate/AuthGate.test.tsx; this test only checks no local min-height remains.
  it('centres its content and leaves the sign-in button\'s 48px target to the kit', () => {
    expect(rule('main\\.screen\\.sign-in')).toMatch(/align-items:\s*center/)
    expect(rule('main\\.screen\\.sign-in')).toMatch(/justify-content:\s*center/)
    expect(rule('main\\.screen\\.sign-in')).toMatch(/min-height:\s*calc\(100dvh/)
    const overrides = (css.match(/[^{}]+\{[^}]*\}/g) ?? []).filter((block) => {
      const selector = block.slice(0, block.indexOf('{'))
      return /sign-in/.test(selector) && /ui-button/.test(selector) && /min-height/.test(block)
    })
    expect(overrides).toEqual([])
  })
})

describe('room for the floating New Recipe button', () => {
  it('is reserved only below the 45rem width where the button becomes a bar action', () => {
    expect(css).toMatch(/@media not all and \(min-width: 45rem\)\s*\{\s*\.screen\s*\{[^}]*padding-bottom:\s*6rem/)
  })
})

describe('Pill', () => {
  it('takes its padding, corner radius and label-medium type role from one rule, with no copy on the flag or the Wanted tag', () => {
    const pill = rule('\\.pill')
    expect(pill).toMatch(/padding:\s*var\(--md-sys-spacing-1\) var\(--md-sys-spacing-2\)/)
    expect(pill).toMatch(/line-height:\s*var\(--md-sys-typescale-label-medium-line-height\)/)
    expect(pill).toMatch(/font-weight:\s*var\(--md-sys-typescale-label-medium-weight\)/)
    expect(pill).toMatch(/border-radius:\s*var\(--md-sys-shape-corner-extra-small\)/)
    expect(pill).toMatch(/font-size:\s*var\(--md-sys-typescale-label-medium-size\)/)
    for (const selector of ['\\.ingredient-flag', '\\.wanted-tag']) {
      expect(rulesStarting(selector)).not.toMatch(/padding:|border-radius:|font-size:|line-height:|font-weight:/)
    }
  })

  it('is worn by both the Ingredient flag and the Wanted tag', () => {
    expect(readFileSync('src/recipes/FlagPill.tsx', 'utf8')).toMatch(/class=\{`pill ingredient-flag /)
    expect(readFileSync('src/home/HomeScreen.tsx', 'utf8')).toMatch(/class="pill wanted-tag"/)
  })

  it('keeps the Wanted tag in the secondary-container tone', () => {
    expect(rule('\\.wanted-tag')).toMatch(/background:\s*var\(--md-sys-color-secondary-container\)[^}]*color:\s*var\(--md-sys-color-on-secondary-container\)/)
  })
})

describe('Home row trailing slot', () => {
  it('puts the standard spacing between the Wanted tag and the chevron', () => {
    expect(rule('\\.trailing-cluster')).toMatch(/display:\s*flex/)
    expect(rule('\\.trailing-cluster')).toMatch(/gap:\s*var\(--md-sys-spacing-2\)/)
    expect(readFileSync('src/home/HomeScreen.tsx', 'utf8')).toMatch(/class="trailing-cluster"/)
  })
})

describe('Recipe view body title', () => {
  it('matches the bar title\'s size, weight and line-height and leaves a gap before the content that follows', () => {
    const body = rule('\\.recipe-title')
    expect(body).toMatch(/font-size:\s*var\(--md-sys-typescale-title-large-size\)/)
    expect(body).toMatch(/font-weight:\s*400/)
    expect(body).toMatch(/line-height:\s*var\(--md-sys-typescale-title-large-line-height\)/)
    expect(body).toMatch(/margin:\s*0 0 var\(--md-sys-spacing-3\)/)
  })
})

describe('Recipe view app bar title', () => {
  const title = rule('& \\.shell-top-bar__title')
  const slots = rule('& \\.shell-top-bar__navigation,\\s*& \\.shell-top-bar__actions')

  it('clamps the title to two lines with an ellipsis', () => {
    expect(title).toMatch(/-webkit-line-clamp:\s*2/)
    expect(title).toMatch(/display:\s*-webkit-box/)
    expect(title).toMatch(/-webkit-box-orient:\s*vertical/)
    expect(title).toMatch(/overflow:\s*hidden/)
  })

  it('keeps spacing-2 above the first title line', () => {
    expect(title).toMatch(/margin-block:\s*var\(--md-sys-spacing-2\)/)
  })

  it('keeps Back and Edit centred on the top 64dp row of a taller bar', () => {
    expect(slots).toMatch(/align-self:\s*flex-start/)
    expect(slots).toMatch(/min-height:\s*4rem/)
  })

  it('is scoped to the Recipe view, the one screen that carries the recipe-view class', () => {
    expect(css).toMatch(/\.shell-top-bar:has\(\+ \.recipe-view\)\s*\{/)
    const carriers = readdirSync('src', { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx$/.test(file) && !/\.test\.tsx$/.test(file))
      .filter((file) => readFileSync(`src/${file}`, 'utf8').includes('recipe-view'))
    expect(carriers).toEqual([join('recipes', 'RecipeView.tsx')])
  })
})

describe('Stacked row trailing slot', () => {
  // Pins the household-ui contract this repo relies on when it passes `stackTrailing`: the stacking rule applies
  // below 600px only.
  const listRowCss = readFileSync('node_modules/household-ui/src/ui/ListRow.css', 'utf8')
  const stackRule = /\.ui-list-row--stack-trailing\s*\{[^}]*flex-wrap:\s*wrap/

  it('keeps household-ui\'s stack-trailing rule inside the below-600px media query', () => {
    const block = /@media \(max-width: 599\.98px\)\s*\{([\s\S]*?\n\})/.exec(listRowCss)?.[1] ?? ''
    expect(block).toMatch(stackRule)
    expect(block).toMatch(/\.ui-list-row--stack-trailing \.ui-list-row__text\s*\{[^}]*flex-basis:\s*100%/)
    expect(listRowCss.replace(block, '')).not.toMatch(stackRule)
  })
})

describe('stacked alert banners', () => {
  const rule = /((?:\.[\w-]+(?: [+>] \.[\w-]+)*,\s*)*\.ui-alert-banner \+ \.ui-alert-banner(?:,\s*[^{}]+?)?)\s*\{([^}]*)\}/.exec(css)
  const selectors = (rule?.[1] ?? '').split(',').map((selector) => selector.trim())

  it('stand one 8dp spacing step apart, whichever of the stacking selectors matches', () => {
    expect(rule?.[2]).toMatch(/margin-top:\s*var\(--md-sys-spacing-2\)/)
    expect(selectors).toEqual([
      '.ui-alert-banner + .ui-alert-banner',
      '.ui-alert-banner + .held-save > .ui-alert-banner',
      '.held-save + .held-save > .ui-alert-banner',
    ])
  })

  it('gives the held-save wrapper no box of its own', () => {
    expect(/\.held-save\s*\{[^}]*display:\s*contents/.test(css)).toBe(true)
  })
})

describe('Recipe view section spacing', () => {
  it('stands each section heading 8px above its content, with no browser margin on the list or paragraph under it', () => {
    const section = rule('\\.recipe-view > section')
    expect(section).toMatch(/display:\s*flex/)
    expect(section).toMatch(/flex-direction:\s*column/)
    expect(section).toMatch(/gap:\s*var\(--md-sys-spacing-2\)/)
    expect(rule('\\.recipe-view > section > :is\\(ul, p\\)')).toMatch(/margin:\s*0/)
  })

  it('stands the sections 24px apart', () => {
    expect(rule('\\.recipe-view > section \\+ section')).toMatch(/margin-top:\s*var\(--md-sys-spacing-2\)/)
    expect(rule('\\.recipe-view')).not.toMatch(/gap:/)
  })
})

describe('floating button on desktop', () => {
  it('puts household-ui\'s shell-content-start on the app root', () => {
    expect(readFileSync('index.html', 'utf8')).toMatch(/<div id="app" class="shell-content-start">/)
  })
})
