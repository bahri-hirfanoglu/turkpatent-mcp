import { chromium } from 'playwright-core'

const SEARCH_URL = 'https://www.turkpatent.gov.tr/arastirma-yap?form=trademark'
const MATCH_OPTIONS = { contains: 'isContains', starts_with: 'isStartWith', exact: 'isEqual' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

let queue = Promise.resolve()

// Calls are serialised so the site never gets parallel load from us.
export function withBrowser(task) {
  const result = queue.then(async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch((e) => {
      throw new Error(`Could not launch Google Chrome. Make sure Chrome is installed. (${e.message.split('\n')[0]})`)
    })
    try {
      const page = await browser.newPage()
      page.setDefaultTimeout(5000)
      await page.addLocatorHandler(page.locator('[data-site-popup]'), () => page.locator('[data-site-popup] button').first().click())
      return await task(page)
    } finally {
      await browser.close()
    }
  })
  queue = result.catch(() => {})
  return result
}

// The listener is registered before the action so a fast response cannot be missed.
async function waitForResult(page, matches, action) {
  const pending = page.waitForResponse((r) => {
    if (!r.url().includes('/api/research')) return false
    const body = r.request().postDataJSON()
    return Boolean(body?.params) && matches(body)
  }, { timeout: 30000 }).catch((e) => {
    if (e.name !== 'TimeoutError') throw e
    throw new Error('TÜRKPATENT did not respond within 30 s. The site may be slow or may be asking for a security check; try again shortly.')
  })
  const [response] = await Promise.all([pending, action()])
  const json = await response.json().catch(() => {
    throw new Error(`TÜRKPATENT returned an unreadable response (HTTP ${response.status()}).`)
  })
  if (!json.success) {
    const error = new Error(`TÜRKPATENT error: ${json.code ?? `HTTP ${response.status()}`} ${json.message ?? ''}`.trim())
    throw Object.assign(error, { status: response.status() })
  }
  return json.payload
}

export function toRecord(item) {
  const classes = String(item.niceClasses ?? '')
  return {
    applicationNo: item.applicationNo,
    name: item.markName,
    owner: item.holdName,
    applicationDate: item.applicationDate || null,
    registrationNo: item.registrationNo || null,
    status: item.state || null,
    niceClasses: (classes.match(/\d+/g) ?? []).map(Number).filter((n) => n !== 99),
    ...(classes.includes('*') && { wellKnown: true }),
  }
}

async function openForm(page) {
  await page.goto(SEARCH_URL, { waitUntil: 'domcontentloaded', timeout: 30000 })
  // Input typed before React hydrates is silently lost.
  await page.waitForFunction(() => Object.keys(document.querySelector('#tm-searchText') ?? {}).some((k) => k.startsWith('__react')), null, { timeout: 30000 })
}

export async function search(page, { name = '', owner = '', match = 'contains', nice = [], limit = 20, formOpen = false }) {
  if (!formOpen) await openForm(page)
  await page.fill('#tm-searchText', name)
  await page.fill('#tm-holderName', owner)
  if (name) await page.locator(`input[type=radio][value=${MATCH_OPTIONS[match]}]`).first().check()
  // The holder field has no "contains" option.
  if (owner) await page.locator(`input[type=radio][value=${match === 'exact' ? 'isEqual' : 'isStartWith'}]`).last().check()
  for (const n of nice) {
    const button = page.locator('button', { hasText: new RegExp(`^${String(n).padStart(2, '0')}$`) })
    if (await button.getAttribute('aria-pressed') !== 'true') await button.click()
  }

  const matches = (body) => body.type === 'trademark' && body.params.searchText === name && body.params.holderName === owner
  let sent
  let data = await waitForResult(page, (body) => matches(body) && Boolean((sent = body.params)), () =>
    page.locator('button[type=submit]', { hasText: 'Sorgula' }).click())
  // An unapplied class filter would return plausible but wrong results.
  const classes = (String(sent.niceClasses).match(/\d+/g) ?? []).map(Number)
  if (nice.some((n) => !classes.includes(n))) throw new Error('The Nice class filter could not be applied to the form, try again.')

  const items = []
  for (;;) {
    if (!Array.isArray(data?.items)) throw new Error('No record list in the TÜRKPATENT response (the site structure may have changed).')
    items.push(...data.items)
    if (items.length >= limit || items.length >= data.total || !data.items.length) break
    await sleep(1000)
    data = await waitForResult(page, matches, () => page.locator('button[aria-label="Sonraki"], button[title="Next page"]').first().click())
  }
  return { total: data.total, results: items.slice(0, limit).map(toRecord) }
}

export async function getDetails(page, applicationNo) {
  await openForm(page)
  // shortcut: relies on Next router internals; the site has no trademark file form and its ?no= link only fires after a tab change.
  const navigate = (query) => page.evaluate((q) => window.next.router.push({ pathname: window.next.router.pathname, query: q }), query)
  await navigate({ form: 'patent' })
  await page.waitForSelector('#patent-research-panel')
  const payload = await waitForResult(page, (body) => body.type === 'trademark-file' && body.params.applicationNo === applicationNo, () =>
    navigate({ form: 'trademark', no: applicationNo })).catch((e) => {
    // A missing file is answered with a bare 404.
    if (e.status === 404) return null
    throw e
  })
  const info = payload?.item?.markInformation
  if (!info?.applicationNo) return null
  if (String(info.applicationNo).trim() !== applicationNo) {
    throw new Error(`Requested ${applicationNo} but got record ${info.applicationNo}.`)
  }
  const { figure, ...trademark } = info
  return { trademark, niceClasses: payload.item.niceInformation, history: payload.item.dossierInformation }
}

const fold = (s) => s
  .toLocaleLowerCase('tr')
  .replace(/ı/g, 'i')
  .normalize('NFD')
  .replace(/\p{M}/gu, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()

const phonetic = (s) => s
  .replace(/ph/g, 'f')
  .replace(/x/g, 'ks')
  .replace(/[cq]/g, 'k')
  .replace(/w/g, 'v')
  .replace(/y/g, 'i')
  .replace(/z/g, 's')
  .replace(/(.)\1+/g, '$1')

function ratio(a, b) {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    previous = row
  }
  return 1 - previous[b.length] / (Math.max(a.length, b.length) || 1)
}

export function scoreName(query, name) {
  const q = fold(query).replace(/ /g, '')
  const words = fold(name ?? '').split(' ')
  const full = words.join('')
  if (!q || !full) return 0
  if (q === full) return 100
  const pq = phonetic(q)
  const pf = phonetic(full)
  let score = Math.max(99 * ratio(pq, pf), ...words.filter((w) => w.length >= 3).map((w) => 95 * ratio(pq, phonetic(w))))
  const queryWords = fold(query).split(' ').filter((w) => w.length >= 3)
  if (queryWords.length > 1) {
    for (const a of queryWords) for (const b of words) score = Math.max(score, 75 * ratio(phonetic(a), phonetic(b)))
  }
  if (pf.includes(pq)) score = Math.max(score, 80 + 15 * (pq.length / pf.length))
  return Math.round(score)
}

export function buildQueries(name) {
  const full = name.trim().replace(/\s+/g, ' ')
  const joined = full.replace(/İ/g, 'i').toLowerCase().replace(/ /g, '')
  const variants = [['y', 'i'], ['i', 'y'], ['k', 'c'], ['c', 'k'], ['w', 'v'], ['v', 'w'], ['z', 's'], ['s', 'z'], ['x', 'ks'], ['ks', 'x']]
    .filter(([a]) => joined.includes(a))
    .map(([a, b]) => joined.replaceAll(a, b))
  // The site does not fold Turkish letters ("seker" and "şeker" return different records).
  const plain = joined.replace(/[çğıöşü]/g, (c) => 'cgiosu'['çğıöşü'.indexOf(c)])
  const pair = [['s', 'ş'], ['c', 'ç'], ['g', 'ğ'], ['u', 'ü'], ['o', 'ö']].find(([a]) => plain.includes(a))
  const turkish = plain !== joined ? plain : pair && plain.replaceAll(...pair)
  const n = Math.max(4, Math.ceil(joined.length * 0.6))
  const words = full.split(' ').filter((w) => w.length >= 3).sort((a, b) => b.length - a.length).slice(0, 2)
  const parts = full.includes(' ') && words.length ? words : [joined.slice(0, n), joined.slice(-n)]
  const candidates = [full, joined, ...parts, ...(turkish ? [turkish] : []), ...variants.slice(0, 2)]
  const seen = new Map()
  for (const q of candidates) {
    const key = q.toLowerCase()
    if (q.replace(/ /g, '').length >= 3 && !seen.has(key)) seen.set(key, q)
  }
  return [...seen.values()].slice(0, 6)
}

// MCP clients commonly give up on a tool call after 60 seconds.
const TIME_BUDGET = 35000

export async function searchSimilar(page, { name, nice }) {
  const queries = []
  const found = new Map()
  const startedAt = Date.now()
  let formOpen = false
  for (const [i, query] of buildQueries(name).entries()) {
    if (Date.now() - startedAt > TIME_BUDGET) {
      queries.push({ query, error: 'Not scanned because of the time limit; search it separately with search_trademarks.' })
      continue
    }
    if (i) await sleep(1000)
    try {
      const { total, results } = await search(page, { name: query, nice, formOpen })
      formOpen = true
      queries.push({ query, total, examined: results.length })
      for (const r of results) found.set(r.applicationNo, { score: scoreName(name, r.name), ...r })
    } catch (e) {
      formOpen = false
      queries.push({ query, error: e.message })
    }
  }
  if (queries.every((q) => q.error)) throw new Error(`All queries failed: ${queries[0].error}`)
  return { queries, results: [...found.values()].sort((a, b) => b.score - a.score) }
}
