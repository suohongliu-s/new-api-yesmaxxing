/*
Copyright (C) 2026 new-api-yesmaxxing contributors (modified version of new-api)

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
*/
/**
 * Test support: recompute a request's cost from the prices the pricing pages
 * display, and compare it with the shared evaluator run on the ORIGINAL
 * expression. Constructs the browser evaluator lacks (`let`/`now()`,
 * `in [...]`, `count(split(...))`) are replaced by their concrete values for
 * the request first, by plain text substitution independent of the display
 * code.
 */
import {
  getCurrentTimePricingTiers,
  parseTiersFromExpr,
  splitBillingExprAndRequestRules,
  type ParsedTaskTier,
  type ParsedTier,
} from '../lib/billing-expr'
import { evaluateBillingExpression } from '../lib/billing-expression/runtime'
import type { TokenVariable } from '../lib/billing-expression/types'
import { withPluginPricing } from '../lib/plugin-pricing'
import {
  toDisplayPricingModel,
  type ReadableNote,
  type SyntheticFact,
} from '../lib/readable-pricing'
import { getTaskPricingDisplayTiers } from '../lib/task-matrix-display'
import type { PricingModel } from '../types'

export type UsageVector = {
  tokens?: Partial<Record<TokenVariable, number>>
  imageCount?: number
  usage?: Record<string, string | number>
  body?: Record<string, unknown>
  now?: Date
}

const TOKEN_FIELDS: [TokenVariable, string][] = [
  ['p', 'inputPrice'],
  ['c', 'outputPrice'],
  ['cr', 'cacheReadPrice'],
  ['cc', 'cacheCreatePrice'],
  ['cc1h', 'cacheCreate1hPrice'],
  ['cc12h', 'cacheCreate12hPrice'],
  ['img', 'imagePrice'],
  ['img_cr', 'imageCachePrice'],
  ['img_o', 'imageOutputPrice'],
  ['ai', 'audioInputPrice'],
  ['ao', 'audioOutputPrice'],
]

function readPath(body: Record<string, unknown> | undefined, path: string) {
  let value: unknown = body
  for (const part of path.split('.')) {
    if (value == null || typeof value !== 'object') return undefined
    value = (value as Record<string, unknown>)[part]
  }
  return value
}

/** Go RE2 class syntax `\x{HEX}` to a JavaScript unicode regular expression. */
function goPattern(pattern: string): RegExp {
  return new RegExp(
    pattern.replaceAll(/\\x\{([0-9A-Fa-f]+)\}/g, '\\u{$1}'),
    'u'
  )
}

/** The original expression's cost in USD, via the shared evaluator. */
export function evaluateOriginalUSD(
  source: string,
  vector: UsageVector,
  taskMode: boolean
): number {
  let text = source
  const week =
    /^\s*let\s+(\w+)\s*=\s*\(now\(\)\.Unix\(\)\s*\+\s*(\d+)\)\s*%\s*604800\s*;/.exec(
      text
    )
  if (week) {
    const now = vector.now ?? new Date()
    const w = (Math.floor(now.getTime() / 1000) + Number(week[2])) % 604800
    text = text
      .slice(week[0].length)
      .replaceAll(new RegExp(`\\b${week[1]}\\b`, 'g'), String(w))
  }
  text = text.replaceAll(
    /param\("([^"]+)"\) in \[([^\]]*)\]/g,
    (_match, path: string, list: string) =>
      (JSON.parse(`[${list}]`) as unknown[]).includes(
        readPath(vector.body, path)
      )
        ? 'true'
        : 'false'
  )
  text = text.replaceAll(
    /count\(split\(param\("([^"]+)"\), ""\), (true|# matches ("(?:[^"\\]|\\.)*"))\)/g,
    (_match, path: string, predicate: string, pattern?: string) => {
      const value = readPath(vector.body, path)
      const chars = typeof value === 'string' ? [...value] : []
      if (predicate === 'true') return String(chars.length)
      const regex = goPattern(JSON.parse(pattern as string) as string)
      return String(chars.filter((char) => regex.test(char)).length)
    }
  )
  const result = evaluateBillingExpression(text, {
    tokens: vector.tokens,
    imageCount: vector.imageCount,
    usage: vector.usage ?? (taskMode ? {} : undefined),
    request: { body: vector.body ?? {} },
    now: vector.now,
  })
  if (result.status !== 'success') {
    throw new Error(`original did not evaluate: ${result.diagnostic.detail}`)
  }
  return taskMode ? result.cost : result.cost / 1_000_000
}

function tokenConditionsMatch(
  conditions: ParsedTier['conditions'],
  tokens: UsageVector['tokens'] = {}
): boolean {
  return conditions.every(({ var: name, op, value }) => {
    const actual = tokens[name] ?? 0
    switch (op) {
      case '<':
        return actual < value
      case '<=':
        return actual <= value
      case '>':
        return actual > value
      case '>=':
        return actual >= value
    }
    return false
  })
}

function charactersFact(
  fact: Extract<SyntheticFact, { kind: 'characters' }>,
  notes: ReadableNote[],
  vector: UsageVector
): number | null {
  const value = readPath(vector.body, fact.param)
  if (value == null) return null
  const chars = [...String(value)]
  let billed = chars.length
  for (const note of notes) {
    if (note.kind !== 'weighted_characters') continue
    const regex = goPattern(note.pattern)
    billed +=
      (note.weight - 1) * chars.filter((char) => regex.test(char)).length
  }
  return billed / 1_000_000
}

/** Facts for a synthesized usage schema, from the documented derivations. */
function syntheticFacts(
  facts: SyntheticFact[],
  notes: ReadableNote[],
  vector: UsageVector
): Record<string, string | number> | 'unread' {
  const result: Record<string, string | number> = {}
  for (const fact of facts) {
    switch (fact.kind) {
      case 'characters': {
        const amount = charactersFact(fact, notes, vector)
        if (amount === null) return 'unread'
        result[fact.field] = amount
        break
      }
      case 'blocks':
        result[fact.field] = Math.ceil(
          (vector.tokens?.[fact.variable as TokenVariable] ?? 0) / fact.size
        )
        break
      case 'request':
        result[fact.field] = 1
        break
      case 'items': {
        const value = readPath(vector.body, fact.param)
        let count = 0
        if (Array.isArray(value)) count = value.length
        else if (value != null) count = 1
        result[fact.field] = Math.min(count, fact.max)
        break
      }
      case 'option': {
        const value = readPath(vector.body, fact.param)
        const match = Object.entries(fact.classes).find(([, values]) =>
          values?.includes(value as string)
        )
        result[fact.field] =
          match?.[0] ??
          Object.entries(fact.classes).find(
            ([, values]) => values === null
          )?.[0] ??
          ''
        break
      }
    }
  }
  return result
}

/** A request's cost in USD computed only from the displayed price structure. */
export function displayedCostUSD(
  display: PricingModel,
  vector: UsageVector
): number {
  const info = display.readable_pricing
  const notes = info?.notes ?? []
  const schema = display.billing_usage_schema
  const expr = display.billing_expr ?? ''
  if (schema && Object.keys(schema).length > 0) {
    let facts: Record<string, string | number> = { ...vector.usage }
    if (info?.facts) {
      const derived = syntheticFacts(info.facts, notes, vector)
      if (derived === 'unread') {
        const note = notes.find((item) => item.kind === 'unread_input')
        if (!note || note.kind !== 'unread_input') {
          throw new Error('no unread note')
        }
        return note.price
      }
      facts = derived
    }
    const tiers = getTaskPricingDisplayTiers(expr, schema) as ParsedTaskTier[]
    const tier = tiers.find((candidate) =>
      candidate.conditions.every(
        ({ field, value }) => String(facts[field]) === value
      )
    )
    if (!tier) throw new Error(`no displayed tier for ${JSON.stringify(facts)}`)
    let total = tier.constant
    for (const [field, price] of Object.entries(tier.unitPrices)) {
      const quantity = Number(facts[field] ?? 0)
      total +=
        (price * quantity) / (schema[field]?.unit === 'token' ? 1_000_000 : 1)
    }
    return total
  }
  const tokens = vector.tokens ?? {}
  const fallback = notes.find((note) => note.kind === 'zero_usage_fallback')
  if (
    fallback?.kind === 'zero_usage_fallback' &&
    (tokens[fallback.variable] ?? 0) === 0
  ) {
    const tier = fallback.tiers.find((candidate) =>
      tokenConditionsMatch(candidate.conditions, tokens)
    )
    if (!tier) throw new Error('no fallback tier')
    return tier.price * (tier.perImage ? (vector.imageCount ?? 1) : 1)
  }
  const billingExpr = splitBillingExprAndRequestRules(expr).billingExpr
  const tiers =
    getCurrentTimePricingTiers(billingExpr, vector.now ?? new Date()) ??
    parseTiersFromExpr(billingExpr)
  const tier = tiers.find((candidate) =>
    tokenConditionsMatch(candidate.conditions, tokens)
  )
  if (!tier) throw new Error('no displayed token tier')
  if (tier.billingUnit === 'request') {
    return (
      (tier.fixedPrice ?? 0) * (tier.imageCount ? (vector.imageCount ?? 1) : 1)
    )
  }
  let total = 0
  for (const [variable, field] of TOKEN_FIELDS) {
    const price = tier[field]
    if (typeof price === 'number') {
      total += (price * (tokens[variable] ?? 0)) / 1_000_000
    }
  }
  return total
}

export function roundingStep(display: PricingModel): number {
  const note = display.readable_pricing?.notes.find(
    (item) => item.kind === 'rounding'
  )
  return note?.kind === 'rounding' ? note.stepUSD : 0
}

/**
 * Displayed cost may differ from the charge only by the rounding the display
 * states: the charge is the displayed amount rounded up to the next step
 * (with the generator's tiny slack, an exact step is not bumped up).
 */
export function compareCosts(
  original: number,
  displayed: number,
  step: number
): string | null {
  const tolerance = 1e-12 + 1e-9 * Math.abs(original)
  if (step === 0) {
    return Math.abs(original - displayed) <= tolerance
      ? null
      : `original ${original} != displayed ${displayed}`
  }
  if (displayed - original > step * 0.0000201 + tolerance) {
    return `charged ${original} is below displayed ${displayed}`
  }
  if (original - displayed >= step + tolerance) {
    return `charged ${original} exceeds displayed ${displayed} by a full step ${step}`
  }
  return null
}

/** The model a given expression drives: a plugin variant or the model itself. */
export function displayTarget(
  model: PricingModel,
  pluginKey?: string
): PricingModel {
  const display = toDisplayPricingModel(model)
  if (!pluginKey) return display
  const variant = display.billing_plugin_variants?.find(
    (item) => item.plugin_key === pluginKey
  )
  if (!variant) throw new Error(`no variant ${pluginKey}`)
  return withPluginPricing(display, variant)
}

// ---------------------------------------------------------------------------
// Usage vectors that exercise every displayed condition
// ---------------------------------------------------------------------------

const TOKEN_BASE = {
  p: 1234,
  c: 567,
  cr: 890,
  cc: 45,
  cc1h: 67,
  img: 321,
  ao: 0,
}

function tokenVectors(source: string, display: PricingModel): UsageVector[] {
  const lengths = new Set<number>([0, 1, 1000, 5_000_000])
  for (const match of source.matchAll(/len\s*<=?\s*(\d+)/g)) {
    const n = Number(match[1])
    for (const value of [n - 1, n, n + 1]) if (value >= 0) lengths.add(value)
  }
  const times: Date[] = []
  // Every 7 minutes over a week from a Monday, plus both sides of each window edge.
  const start = Date.UTC(2026, 10, 30, 0, 3)
  for (let minutes = 0; minutes < 10080; minutes += 97) {
    times.push(new Date(start + minutes * 60000))
  }
  for (const match of source.matchAll(/w\s*[<>]=?\s*(\d+)/g)) {
    const offset = Number(/\+\s*(\d+)\)\s*%/.exec(source)?.[1] ?? 0)
    const unix = Number(match[1]) - offset
    for (const delta of [-61, -1, 0, 1, 60]) {
      const t = (((unix + delta) % 604800) + 604800) % 604800
      // Land in the week of 2026-11-30 (a Monday): unix week origin is Thursday.
      const base = Math.floor(start / 1000 / 604800) * 604800
      times.push(new Date((base + t + 604800) * 1000))
    }
  }
  const usesTime = /now\(\)|weekday\(|hour\(/.test(source)
  const vectors: UsageVector[] = []
  const counts = [
    { ...TOKEN_BASE },
    { p: 0, c: 0, cr: 0, cc: 0, cc1h: 0, img: 0, ao: 0 },
    { p: 1, c: 0, cr: 0, cc: 0, cc1h: 0, img: 0, ao: 0 },
    { p: 2, c: 0, cr: 5, cc: 0, cc1h: 0, img: 0, ao: 0 },
    { p: 10, c: 1, cr: 0, cc: 0, cc1h: 0, img: 0, ao: 0 },
    { p: 987654, c: 123456, cr: 55555, cc: 4444, cc1h: 333, img: 22222, ao: 0 },
  ]
  for (const tokens of counts) {
    for (const len of lengths) {
      for (const imageCount of /image_count/.test(source) ? [1, 3] : [1]) {
        for (const now of usesTime ? times : [new Date(start)]) {
          vectors.push({ tokens: { ...tokens, len }, imageCount, now })
        }
      }
    }
  }
  for (const ao of [0, 1, 999, 1000, 1001, 60000, 123456]) {
    vectors.push({ tokens: { ...TOKEN_BASE, ao, len: 1000 } })
  }
  void display
  return vectors
}

function requestVectors(source: string): UsageVector[] {
  const vectors: UsageVector[] = []
  const strings = new Map<string, Set<unknown>>()
  for (const match of source.matchAll(
    /param\("([^"#]+)"\) (?:==|in) (\[[^\]]*\]|"[^"]*")/g
  )) {
    const values =
      strings.get(match[1]) ?? new Set<unknown>(['unlisted', undefined])
    const parsed = JSON.parse(
      match[2].startsWith('[') ? match[2] : `[${match[2]}]`
    ) as unknown[]
    for (const value of parsed) values.add(value)
    strings.set(match[1], values)
  }
  const listParams = new Set(
    [...source.matchAll(/param\("([^"]+)\.#"\)/g)].map((match) => match[1])
  )
  const textParams = new Set(
    [...source.matchAll(/split\(param\("([^"]+)"\)/g)].map((match) => match[1])
  )
  let bodies: Record<string, unknown>[] = [{}]
  for (const [path, values] of strings) {
    bodies = bodies.flatMap((body) =>
      [...values].map((value) =>
        value === undefined ? body : { ...body, [path]: value }
      )
    )
  }
  for (const path of listParams) {
    const shapes: unknown[] = [
      undefined,
      'one',
      ...Array.from({ length: 13 }, (_, n) =>
        Array.from({ length: n }, (_, i) => `i${i}`)
      ),
    ]
    bodies = bodies.flatMap((body) =>
      shapes.map((shape) =>
        shape === undefined ? body : { ...body, [path]: shape }
      )
    )
  }
  for (const path of textParams) {
    const texts: unknown[] = [
      undefined,
      '',
      'hello',
      '你好，世界',
      '😀 ok',
      '𠀀𠀁',
      '\u{1FB00}x',
      'a'.repeat(4321),
    ]
    bodies = bodies.flatMap((body) =>
      texts.map((text) =>
        text === undefined ? body : { ...body, [path]: text }
      )
    )
  }
  for (const body of bodies) {
    vectors.push({ body, tokens: { ...TOKEN_BASE, len: 1000 } })
  }
  return vectors
}

function taskVectors(display: PricingModel, source: string): UsageVector[] {
  const schema = display.readable_pricing?.synthetic
    ? undefined
    : display.billing_usage_schema
  if (!schema) return []
  let combos: Record<string, string | number>[] = [{}]
  for (const [field, definition] of Object.entries(schema)) {
    const compared = [
      ...source.matchAll(new RegExp(`u\\("${field}"\\) == "([^"]+)"`, 'g')),
    ].map((match) => match[1])
    const values = [...new Set([...(definition.enum ?? []), ...compared])]
    if (values.length) {
      combos = combos.flatMap((combo) =>
        values.map((value) => ({ ...combo, [field]: value }))
      )
    }
  }
  const quantities = [0, 1, 5, 7.5, 123457, 3600]
  const vectors: UsageVector[] = []
  for (const combo of combos) {
    for (const quantity of quantities) {
      const usage: Record<string, string | number> = { ...combo }
      let i = 0
      for (const [field, definition] of Object.entries(schema)) {
        if (definition.type === 'number') usage[field] = quantity + i++ * 3
      }
      vectors.push({ usage })
    }
  }
  return vectors
}

/** Usage vectors covering the conditions and quantities an expression uses. */
export function usageVectors(
  source: string,
  display: PricingModel
): UsageVector[] {
  const taskMode = Boolean(
    !display.readable_pricing?.synthetic &&
    display.billing_usage_schema &&
    Object.keys(display.billing_usage_schema).length
  )
  if (taskMode) return taskVectors(display, source)
  if (/param\(/.test(source)) return requestVectors(source)
  return tokenVectors(source, display)
}

/** Check every vector; returns failure descriptions (empty when all agree). */
export function checkExpression(
  model: PricingModel,
  pluginKey?: string
): { failures: string[]; vectors: number; display: PricingModel } {
  const display = displayTarget(model, pluginKey)
  const source = display.readable_pricing?.source ?? display.billing_expr ?? ''
  const taskMode = Boolean(
    !display.readable_pricing?.synthetic &&
    display.billing_usage_schema &&
    Object.keys(display.billing_usage_schema).length
  )
  const step = roundingStep(display)
  const failures: string[] = []
  const vectors = usageVectors(source, display)
  for (const vector of vectors) {
    try {
      const original = evaluateOriginalUSD(source, vector, taskMode)
      const displayed = displayedCostUSD(display, vector)
      const problem = compareCosts(original, displayed, step)
      if (problem) failures.push(`${problem} for ${JSON.stringify(vector)}`)
    } catch (error) {
      failures.push(`${(error as Error).message} for ${JSON.stringify(vector)}`)
    }
    if (failures.length >= 5) break
  }
  return { failures, vectors: vectors.length, display }
}
