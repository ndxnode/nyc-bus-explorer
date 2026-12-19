import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'

const errors = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const list: string[] = []
  errors.set(page, list)
  page.on('pageerror', (err) => list.push(err.message))
  page.on('response', (r) => {
    if (r.status() >= 400 && new URL(r.url()).origin === new URL(page.url()).origin)
      list.push(r.status() + ' ' + r.url())
  })
})
test.afterEach(async ({ page }) => {
  expect(errors.get(page)).toEqual([])
})

async function go(page: Page, suffix = '') {
  await page.goto('./' + suffix)
  await expect(page.locator('h1')).toBeVisible()
}

test('explore a new route, change month, verify peaks and export hourly records', async ({ page }) => {
  await go(page)
  await expect(page.locator('.intro h1')).toContainText('East Harlem')
  await expect(page.locator('.map-label.tag')).toHaveText('M15-SBS')
  await expect(page.locator('.metrics strong').first()).toHaveText('19,749')
  await page.keyboard.press('/')
  const field = page.getByRole('combobox', { name: 'Search routes' })
  await field.fill('s78')
  await field.press('Enter')
  await expect(page.locator('.intro h1')).toContainText('Bricktown Mall')
  await expect(page.locator('.insight')).toContainText('3 PM')
  await page.locator('.desktop-date button').click()
  await page.getByRole('button', { name: 'Oct 2026', exact: true }).click()
  await page.getByRole('button', { name: 'Apply dates' }).click()
  await expect(page.locator('.insight')).toHaveText(
    'Ridership peaks at 7 AM on weekdays and 4 PM on weekends.',
  )
  await expect(page).toHaveURL(/route=S78&month=2026-10/)
  await page.reload()
  await expect(page.locator('.insight')).toContainText('4 PM')
  await page.getByLabel('Chart breakdown').selectOption('day')
  await expect(page.locator('.chart-section .insight')).toContainText('averaging')
  await page.getByLabel('Inspect a date').fill('2026-10-20')
  await expect(page).toHaveURL(/date=2026-10-20/)
  const next = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export hourly CSV' }).click()
  const csv = await readFile(await (await next).path(), 'utf8')
  const rows = csv.split('\r\n').slice(1)
  expect(rows).toHaveLength(31 * 24)
  expect(rows.reduce((t, line) => t + Number(line.split(',')[4].replaceAll('"', '')), 0)).toBe(78217)
})

test('ask a borough and hour question, sort and drill into a result', async ({ page }) => {
  await go(page)
  await page.locator('.search-open').click()
  const field = page.getByRole('combobox', { name: 'Search routes' })
  await field.fill('Which buses are busiest in Queens at 8 AM?')
  await expect(page.locator('#hit-0')).toContainText('Queens')
  await field.press('Enter')
  await expect(page.locator('h1')).toHaveText('Route rankings')
  await expect(page.getByLabel('Borough', { exact: true })).toHaveValue('Queens')
  await expect(page.getByLabel('Hour', { exact: true })).toHaveValue('8')
  await page.getByLabel('Days', { exact: true }).selectOption('weekday')
  await page.getByLabel('Rank by').selectOption('speed')
  await page.locator('.ranking-table th button').click()
  await expect(page.locator('th[aria-sort]')).toHaveAttribute('aria-sort', 'ascending')
  await page.getByLabel('Filter rankings').fill('Q44')
  await page.locator('.rank-route').first().click()
  await expect(page.locator('.intro .route-chip')).toHaveText('Q44-SBS')
  await expect(page.locator('.service-detail').first()).toContainText('mph')
  await page.goBack()
  await expect(page.getByLabel('Filter rankings')).toHaveValue('Q44')
})

test('citywide stop search, reference times, terminals and direction reversal', async ({ page }) => {
  await go(page)
  await page.locator('.search-open').click()
  const field = page.getByRole('combobox', { name: 'Search routes' })
  await field.fill('200292')
  await page
    .getByRole('option', { name: /S78.*Victory Blvd/ })
    .first()
    .click()
  await expect(page.locator('.stop-card')).toContainText('Victory Blvd')
  await page.getByRole('button', { name: 'View timetable' }).click()
  await expect(page.getByLabel('Departure stop')).toHaveValue('200292')
  await page.getByRole('button', { name: 'Sat Nov 21' }).click()
  await expect(page.locator('.departures')).toBeVisible()
  await page.getByLabel('Departure stop').selectOption('905179')
  await expect(page.locator('.schedule .notice')).toContainText('No scheduled pickups')
  await page.getByRole('button', { name: 'Reverse', exact: true }).click()
  await expect(page.locator('.map-dir')).toContainText('St George')
  await expect(page.locator('.schedule-metrics')).toContainText('Departures')
})

test('map stops, paths, speed selection, network and zoom controls', async ({ page }) => {
  await go(page, '?route=S78&dir=1')
  await page.locator('.map-label.start').click()
  await expect(page.locator('.stop-card')).toContainText('Saint George')
  await page.getByLabel('Close stop').click()
  await page.getByRole('button', { name: 'Speeds', exact: true }).click()
  await expect(page.locator('.speed-panel')).toContainText('114 of 114')
  await page.locator('.segment-row').first().click()
  await expect(page.locator('.segment-card')).toContainText('mph')
  await page.getByRole('button', { name: 'Full route', exact: true }).click()
  await page.getByLabel('Segment days').getByText('Weekend', { exact: true }).click()
  await page.getByLabel('Segment hours').selectOption('peak')
  await page.getByLabel('Trip pattern').selectOption('1')
  await expect(page).toHaveURL(/path=1/)
  await page.getByRole('button', { name: 'Network', exact: true }).click()
  await expect(page.locator('.map-key')).toContainText('Select a line')
  await page.getByRole('button', { name: 'Expand map' }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByLabel('Expand map')).toBeVisible()
})

test('save and recall, compare three routes, copy a working monthly link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await go(page)
  await page.getByRole('button', { name: 'Save route' }).click()
  await page.reload()
  await page.locator('.search-open').click()
  await page.getByLabel('Saved routes').click()
  await expect(page.locator('.search-hit')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await page.getByRole('button', { name: 'Add a route' }).click()
  const field = page.getByRole('combobox', { name: 'Search routes' })
  await field.fill('b62')
  await field.press('Enter')
  await expect(page.locator('.choice')).toHaveCount(3)
  await page.getByLabel('Compare days').selectOption('weekend')
  await page.getByLabel('Compare breakdown').selectOption('month')
  await page.getByRole('button', { name: 'Share this view' }).click()
  await expect(page.locator('.toast')).toContainText('Link copied')
  const link = await page.evaluate(() => navigator.clipboard.readText())
  await page.goto(link)
  await expect(page.locator('.choice')).toHaveCount(3)
  await expect(page.getByLabel('Compare days')).toHaveValue('weekend')
  await expect(page.getByLabel('Compare breakdown')).toHaveValue('month')
  await page.getByLabel('Remove B62').click()
  await expect(page.locator('.choice')).toHaveCount(2)
})

test('distinguishes fee-free and combined reporting', async ({ page }) => {
  await go(page, '?route=Q70')
  await expect(page.locator('.panel-body .notice')).toContainText('fare-free')
  await page.getByRole('button', { name: 'Explore stop estimates' }).click()
  await expect(page.locator('.stop-row')).toHaveCount(7)
  await go(page, '?route=Q52')
  await expect(page.locator('.panel-body .notice')).toContainText('Q53')
  await expect(page.locator('.metrics strong').first()).not.toHaveText('—')
})

test('phone screen does not scroll sideways or lose the project controls', async ({ page }) => {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 812 })
    for (const suffix of [
      '?route=Bx12-SBS',
      '?view=rankings',
      '?view=compare&compare=M15-SBS,BX12-SBS,Q44-SBS',
    ]) {
      await go(page, suffix)
      await expect(page.locator('.metrics, .ranking-table, .compare-table')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
      await expect(page.getByRole('button', { name: 'Share this view' })).toBeVisible()
    }
  }
})

test('main screens pass automated color and accessibility rules', async ({ page }) => {
  test.setTimeout(120000)
  for (const url of [
    '?route=M15-SBS',
    '?view=rankings',
    '?view=compare&compare=S78,S79-SBS',
    '?tab=service&layer=speeds',
    '?tab=schedule',
  ]) {
    await go(page, url)
    await expect(
      page.locator('.metrics,.ranking-table,.compare-table,.segment-row,.schedule-metrics').first(),
    ).toBeVisible()
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(violations.map((v) => ({ id: v.id, targets: v.nodes.map((n) => n.target) }))).toEqual([])
  }
})

test('instant answers match the selected date window', async ({ page }) => {
  await go(page)
  await page.locator('.search-open').click()
  const field = page.getByRole('combobox', { name: 'Search routes' })
  await field.fill('S78 weekday ridership in October')
  await expect(page.locator('.quick-answer')).toHaveText('63,687 total · 2,895 per day')
  await field.fill('M15 vs M15-SBS')
  await expect(page.locator('.quick-answer')).toContainText('19,749')
  await field.fill('When is the S78 busiest in October?')
  await expect(page.locator('.quick-answer')).toHaveText('Weekdays 7 AM · Weekends 4 PM')
  await field.press('Enter')
  await expect(page.locator('.insight')).toContainText('4 PM')
  await page.getByRole('button', { name: 'Network', exact: true }).click()
  await page.getByLabel('Network borough').selectOption('Manhattan')
  await expect(page).toHaveURL(/mapArea=Manhattan/)
})

test('local map preserves route, speed and network interactions without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      value: function (this: HTMLCanvasElement, id: string, ...args: unknown[]) {
        return id.startsWith('webgl') ? null : Reflect.apply(original, this, [id, ...args])
      },
    })
  })
  await go(page, '?route=M15-SBS')
  await expect(page.locator('svg.simple-map')).toBeVisible()
  await expect(page.locator('svg.simple-map circle').first()).toBeVisible()
  await page.getByRole('button', { name: 'Speeds', exact: true }).click()
  await page.locator('.segment-row').first().click()
  await expect(page.locator('.segment-card')).toContainText('mph')
  await page.getByRole('button', { name: 'Full route', exact: true }).click()
  await page.getByRole('button', { name: 'Network', exact: true }).click()
  await page.getByLabel('Network borough').selectOption('Manhattan')
  await expect(page.locator('svg.simple-map polyline').first()).toBeVisible()
  await expect(page.locator('svg.simple-map polyline title').first()).toBeAttached()
})
