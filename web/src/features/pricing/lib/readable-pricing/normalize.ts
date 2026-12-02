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
 * Readable prices for billing expressions, display only.
 *
 * The price readers (`parseTiersFromExpr`, the task tier readers, the time
 * tier reader) accept plain price shapes such as `tier("base", p * 3 + c * 15)`.
 * Expressions that round every request up to a whole billing unit, or that use
 * constructs the browser parser does not have (`let`, `now()`, `in [...]`,
 * `count(split(...))`), are rewritten here into an equivalent plain expression
 * the readers understand, plus notes for what a price table cannot carry (the
 * rounding rule, fixed fallbacks, characters that count twice).
 *
 * The result is used only to render prices. It is never saved, sent to the
 * server or offered to the pricing editors: those keep reading the original
 * expression, so the visual editors still refuse a wrapped expression and can
 * never save it back without its rounding.
 *
 * Correctness contract: for every usage the rewritten expression costs what
 * the original costs before rounding, and the original rounds that amount up
 * to the next billing unit (less than one unit of difference). Tests compare
 * both against the shared evaluator.
 */
import type { BillingUsageSchema } from '../../types'
import {
  BILLING_VARS,
  parseTiersFromExpr,
  splitBillingExprAndRequestRules,
} from '../billing-expr'
import {
  readTokenTierChain,
  type TokenTierCondition,
} from '../billing-expression/display'
import { compileBillingExpression } from '../billing-expression/parser'
import { evaluateBillingExpression } from '../billing-expression/runtime'
import {
  visitExpression,
  type ExpressionNode,
} from '../billing-expression/types'
import { getTaskPricingDisplayTiers } from '../task-matrix-display'
import { localized } from './localized'
import {
  WEEK_SECONDS,
  convertWeekSecondWindows,
  predicateIntervals,
  weekMinutePredicate,
} from './week-windows'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ReadableFallbackTier = {
  conditions: TokenTierCondition[]
  price: number
  perImage: boolean
}

export type ReadableNote =
  /** Each request's amount is rounded up to the next `stepUSD`. */
  | { kind: 'rounding'; stepUSD: number }
  /** A fixed price replaces the token prices when a token count is zero. */
  | {
      kind: 'zero_usage_fallback'
      variable: 'p' | 'c'
      tiers: ReadableFallbackTier[]
    }
  /** When the request text cannot be read, a fixed number of characters is billed. */
  | { kind: 'unread_input'; param: string; characters: number; price: number }
  /** Characters matching `pattern` count `weight` times. */
  | {
      kind: 'weighted_characters'
      weight: number
      ranges: [number, number][] | null
      pattern: string
    }
  /** Usage is billed in whole blocks; a started block counts in full. */
  | {
      kind: 'whole_blocks'
      variable: string
      size: number
      unit: 'second' | 'minute' | 'hour' | null
    }
  /** Items of a request parameter beyond `max` are not charged. */
  | { kind: 'item_cap'; param: string; max: number }

/**
 * How a synthesized usage fact relates to a request, so the displayed prices
 * can be checked against the expression (and explained).
 */
export type SyntheticFact =
  /** Millions of billed characters of a request field. */
  | { field: string; kind: 'characters'; param: string }
  /** Started blocks of `size` units of a token variable. */
  | { field: string; kind: 'blocks'; variable: string; size: number }
  /** Always 1: the request itself. */
  | { field: string; kind: 'request' }
  /** Items in a request list parameter, at most `max` counted. */
  | { field: string; kind: 'items'; param: string; max: number }
  /** Class of a request parameter's value; `null` lists mean any other value. */
  | {
      field: string
      kind: 'option'
      param: string
      classes: Record<string, string[] | null>
    }

export type ReadablePricingInfo = {
  /** The expression the server bills with. */
  source: string
  notes: ReadableNote[]
  /** True when the usage schema below was synthesized for display. */
  synthetic?: boolean
  schema?: BillingUsageSchema
  facts?: SyntheticFact[]
}

export type NormalizedBillingExpression = {
  expr: string
  schema?: BillingUsageSchema
  info: ReadablePricingInfo
}

// ---------------------------------------------------------------------------
// Source preparation for constructs the browser parser does not have
// ---------------------------------------------------------------------------

const STRING_LITERAL = String.raw`"(?:[^"\\]|\\.)*"`
const WEEK_FIELD = '__week_second'
const ALL_CHARS_FIELD = '__chars'
const MATCHING_CHARS_PREFIX = '__chars_matching_'

type Prepared = {
  text: string
  week?: { offset: number }
  chars?: { param: string; patterns: string[] }
}

/** Replace a bare identifier outside string literals. */
function replaceIdentifier(
  text: string,
  name: string,
  replacement: string
): string {
  let result = ''
  let quote = ''
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quote) {
      result += char
      if (char === '\\') {
        result += text[++i] ?? ''
      } else if (char === quote) {
        quote = ''
      }
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      result += char
      continue
    }
    if (
      text.startsWith(name, i) &&
      !/[\w.]/.test(text[i - 1] ?? '') &&
      !/[\w(]/.test(text[i + name.length] ?? '')
    ) {
      result += replacement
      i += name.length - 1
      continue
    }
    result += char
  }
  return result
}

function splitListItems(list: string): string[] | null {
  const items: string[] = []
  const pattern = new RegExp(
    String.raw`\s*(${STRING_LITERAL}|-?\d+(?:\.\d+)?)\s*(,|$)`,
    'y'
  )
  let index = 0
  while (index < list.length) {
    pattern.lastIndex = index
    const match = pattern.exec(list)
    if (!match) return list.slice(index).trim() ? null : items
    items.push(match[1])
    index = pattern.lastIndex
    if (!match[2]) break
  }
  return items
}

function prepareSource(source: string): Prepared | null {
  let text = source
  const prepared: Prepared = { text }

  const week = new RegExp(
    String.raw`^\s*let\s+([A-Za-z_]\w*)\s*=\s*(?:\(\s*now\(\)\.Unix\(\)\s*\+\s*(\d+)\s*\)|now\(\)\.Unix\(\))\s*%\s*${WEEK_SECONDS}\s*;`
  ).exec(text)
  if (week) {
    prepared.week = { offset: Number(week[2] ?? 0) }
    text = replaceIdentifier(
      text.slice(week[0].length),
      week[1],
      `u("${WEEK_FIELD}")`
    )
  }

  text = text.replaceAll(
    new RegExp(
      String.raw`param\((${STRING_LITERAL})\)\s+in\s+\[([^\[\]]*)\]`,
      'g'
    ),
    (match, path: string, list: string) => {
      const items = splitListItems(list)
      if (!items) return match
      if (items.length === 0) return 'false'
      return `(${items.map((item) => `param(${path}) == ${item}`).join(' || ')})`
    }
  )

  const patterns: string[] = []
  let charsParam: string | null = null
  let consistent = true
  text = text.replaceAll(
    new RegExp(
      String.raw`count\(\s*split\(\s*param\((${STRING_LITERAL})\)\s*,\s*""\s*\)\s*,\s*(true|#\s+matches\s+(${STRING_LITERAL}))\s*\)`,
      'g'
    ),
    (_match, path: string, predicate: string, pattern?: string) => {
      const param = JSON.parse(path) as string
      if (charsParam !== null && charsParam !== param) consistent = false
      charsParam = param
      if (predicate === 'true') return `u("${ALL_CHARS_FIELD}")`
      patterns.push(JSON.parse(pattern as string) as string)
      return `u("${MATCHING_CHARS_PREFIX}${patterns.length - 1}")`
    }
  )
  if (!consistent) return null
  if (charsParam !== null) {
    prepared.chars = { param: charsParam, patterns }
  }
  prepared.text = text
  return prepared
}

// ---------------------------------------------------------------------------
// Expression helpers
// ---------------------------------------------------------------------------

function numberLiteral(node: ExpressionNode): number | null {
  return node.kind === 'literal' && typeof node.value === 'number'
    ? node.value
    : null
}

function usageField(node: ExpressionNode): string | null {
  return node.kind === 'call' &&
    node.name === 'u' &&
    node.args[0]?.kind === 'literal' &&
    typeof node.args[0].value === 'string'
    ? node.args[0].value
    : null
}

function paramPath(node: ExpressionNode): string | null {
  return node.kind === 'call' &&
    node.name === 'param' &&
    node.args[0]?.kind === 'literal' &&
    typeof node.args[0].value === 'string'
    ? node.args[0].value
    : null
}

function tierCall(
  node: ExpressionNode
): { label: string; body: ExpressionNode } | null {
  if (
    node.kind === 'call' &&
    node.name === 'tier' &&
    node.args[0]?.kind === 'literal' &&
    typeof node.args[0].value === 'string'
  ) {
    return { label: node.args[0].value, body: node.args[1] }
  }
  return null
}

type Linear = { constant: number; terms: Map<string, number> }

function quantityKey(node: ExpressionNode): string | null {
  if (node.kind === 'variable') return node.name
  const field = usageField(node)
  return field === null ? null : `u:${field}`
}

/** A sum of constant multiples of token variables and usage facts. */
function linearForm(node: ExpressionNode): Linear | null {
  const value = numberLiteral(node)
  if (value !== null) return { constant: value, terms: new Map() }
  const key = quantityKey(node)
  if (key !== null) return { constant: 0, terms: new Map([[key, 1]]) }
  if (node.kind === 'unary' && node.operator === '-') {
    const inner = linearForm(node.operand)
    return inner && scaleLinear(inner, -1)
  }
  if (node.kind !== 'binary') return null
  const left = linearForm(node.left)
  const right = linearForm(node.right)
  if (!left || !right) return null
  switch (node.operator) {
    case '+':
    case '-': {
      const sign = node.operator === '+' ? 1 : -1
      const terms = new Map(left.terms)
      for (const [name, coefficient] of right.terms) {
        terms.set(name, (terms.get(name) ?? 0) + sign * coefficient)
      }
      return { constant: left.constant + sign * right.constant, terms }
    }
    case '*':
      if (right.terms.size === 0) return scaleLinear(left, right.constant)
      if (left.terms.size === 0) return scaleLinear(right, left.constant)
      return null
    case '/':
      if (right.terms.size !== 0 || right.constant === 0) return null
      return scaleLinear(left, 1 / right.constant)
  }
  return null
}

function scaleLinear(form: Linear, factor: number): Linear {
  return {
    constant: form.constant * factor,
    terms: new Map(
      [...form.terms].map(([name, value]) => [name, value * factor])
    ),
  }
}

/** Print a number without float noise from the arithmetic above. */
function formatNumber(value: number): string {
  return String(Number(value.toPrecision(12)))
}

// ---------------------------------------------------------------------------
// Rewriting
// ---------------------------------------------------------------------------

type Rule = (node: ExpressionNode) => string | undefined

/**
 * Re-print an expression, replacing the nodes a rule claims. Untouched
 * subtrees keep their exact source text; rebuilt nodes are fully parenthesized.
 */
function rewriteExpression(
  source: string,
  root: ExpressionNode,
  rule: Rule
): string {
  const changed = new Map<ExpressionNode, boolean>()
  const replaced = new Map<ExpressionNode, string | undefined>()
  const replacement = (node: ExpressionNode) => {
    if (!replaced.has(node)) replaced.set(node, rule(node))
    return replaced.get(node)
  }
  const children = (node: ExpressionNode): ExpressionNode[] => {
    switch (node.kind) {
      case 'call':
        return node.args
      case 'unary':
        return [node.operand]
      case 'binary':
        return [node.left, node.right]
      case 'conditional':
        return [node.condition, node.yes, node.no]
      default:
        return []
    }
  }
  const isChanged = (node: ExpressionNode): boolean => {
    const known = changed.get(node)
    if (known !== undefined) return known
    const result =
      replacement(node) !== undefined || children(node).some(isChanged)
    changed.set(node, result)
    return result
  }
  const emit = (node: ExpressionNode): string => {
    const replacedText = replacement(node)
    if (replacedText !== undefined) return replacedText
    if (!isChanged(node)) return source.slice(node.start, node.end)
    switch (node.kind) {
      case 'call':
        return `${node.name}(${node.args.map(emit).join(', ')})`
      case 'unary':
        return `${node.operator}(${emit(node.operand)})`
      case 'binary':
        return `(${emit(node.left)} ${node.operator} ${emit(node.right)})`
      case 'conditional':
        return `(${emit(node.condition)} ? ${emit(node.yes)} : ${emit(node.no)})`
      default:
        return source.slice(node.start, node.end)
    }
  }
  return emit(root)
}

/**
 * `ceil(X / Q - e) * Q` (amounts in expression units) or
 * `ceil(X * K - e) / K`: X rounded up to a step of Q or 1/K, with a small
 * slack `e` so an exact multiple is not bumped up.
 */
function matchRounding(
  node: ExpressionNode
): { inner: ExpressionNode; step: number } | null {
  if (node.kind !== 'binary') return null
  const ceilArgument = (call: ExpressionNode) =>
    call.kind === 'call' && call.name === 'ceil' ? call.args[0] : null
  const slackLeft = (argument: ExpressionNode | null) => {
    if (!argument || argument.kind !== 'binary' || argument.operator !== '-') {
      return null
    }
    const slack = numberLiteral(argument.right)
    return slack !== null && slack >= 0 && slack < 1 ? argument.left : null
  }
  if (node.operator === '*') {
    for (const [call, factor] of [
      [node.left, node.right],
      [node.right, node.left],
    ]) {
      const q = numberLiteral(factor)
      const scaled = slackLeft(ceilArgument(call))
      if (
        q === null ||
        q <= 0 ||
        !scaled ||
        scaled.kind !== 'binary' ||
        scaled.operator !== '/' ||
        numberLiteral(scaled.right) !== q
      ) {
        continue
      }
      return { inner: scaled.left, step: q }
    }
    return null
  }
  if (node.operator === '/') {
    const k = numberLiteral(node.right)
    const scaled = slackLeft(ceilArgument(node.left))
    if (
      k === null ||
      k <= 0 ||
      !scaled ||
      scaled.kind !== 'binary' ||
      scaled.operator !== '*'
    ) {
      return null
    }
    if (numberLiteral(scaled.right) === k) {
      return { inner: scaled.left, step: 1 / k }
    }
    if (numberLiteral(scaled.left) === k) {
      return { inner: scaled.right, step: 1 / k }
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Recognizers for shapes a plain price table cannot carry by itself
// ---------------------------------------------------------------------------

type Recognized = {
  expr: string
  schema?: BillingUsageSchema
  notes: ReadableNote[]
  synthetic?: boolean
  facts?: SyntheticFact[]
}

/** AND-ed comparisons of `p`, `c` or `len` with non-negative literals. */
function tokenConditionList(node: ExpressionNode): TokenTierCondition[] | null {
  if (node.kind === 'binary' && node.operator === '&&') {
    const left = tokenConditionList(node.left)
    const right = tokenConditionList(node.right)
    return left && right ? [...left, ...right] : null
  }
  if (
    node.kind !== 'binary' ||
    !['<', '<=', '>', '>='].includes(node.operator) ||
    node.left.kind !== 'variable' ||
    !['p', 'c', 'len'].includes(node.left.name)
  ) {
    return null
  }
  const value = numberLiteral(node.right)
  if (value === null || value < 0) return null
  return [
    {
      var: node.left.name as TokenTierCondition['var'],
      op: node.operator as TokenTierCondition['op'],
      value,
    },
  ]
}

/** Fixed prices, possibly chosen by token-count conditions (first match wins). */
function readFixedPriceChain(
  node: ExpressionNode
): ReadableFallbackTier[] | null {
  if (node.kind === 'conditional') {
    const conditions = tokenConditionList(node.condition)
    const yes = readFixedPriceChain(node.yes)
    const no = readFixedPriceChain(node.no)
    if (!conditions || !yes || !no || yes.length !== 1) return null
    return [
      { ...yes[0], conditions: [...conditions, ...yes[0].conditions] },
      ...no,
    ]
  }
  const tiers = readTokenTierChain(node)
  if (
    !tiers ||
    tiers.some(
      (tier) =>
        tier.billingUnit !== 'request' || typeof tier.fixedPrice !== 'number'
    )
  ) {
    return null
  }
  return tiers.map((tier) => ({
    conditions: tier.conditions,
    price: tier.fixedPrice as number,
    perImage: Boolean(tier.imageCount),
  }))
}

/** `c == 0 ? <fixed price> : <token prices>`: show the token prices, note the fallback. */
function recognizeZeroUsageFallback(
  source: string,
  ast: ExpressionNode
): Recognized | null {
  if (ast.kind !== 'conditional' || ast.condition.kind !== 'binary') {
    return null
  }
  const { operator, left, right } = ast.condition
  let variable: string | null = null
  if (left.kind === 'variable' && numberLiteral(right) === 0) {
    variable = left.name
  } else if (right.kind === 'variable' && numberLiteral(left) === 0) {
    variable = right.name
  }
  if (variable !== 'p' && variable !== 'c') return null
  let fallback: ExpressionNode
  let main: ExpressionNode
  if (operator === '==' || operator === '<=') {
    fallback = ast.yes
    main = ast.no
  } else if (operator === '>' || operator === '!=') {
    fallback = ast.no
    main = ast.yes
  } else {
    return null
  }
  const fallbackTiers = readFixedPriceChain(fallback)
  const mainTiers = readTokenTierChain(main)
  if (
    !fallbackTiers ||
    !mainTiers ||
    mainTiers.every((tier) => tier.billingUnit === 'request')
  ) {
    return null
  }
  return {
    expr: source.slice(main.start, main.end),
    notes: [{ kind: 'zero_usage_fallback', variable, tiers: fallbackTiers }],
  }
}

/** Code point ranges of a `[\x{..}-\x{..}...]` character class, else null. */
export function characterClassRanges(
  pattern: string
): [number, number][] | null {
  const body = /^\[(.*)\]$/s.exec(pattern)?.[1]
  if (!body) return null
  const ranges: [number, number][] = []
  const item = /\\x\{([0-9A-Fa-f]{1,6})\}(?:-\\x\{([0-9A-Fa-f]{1,6})\})?/y
  let index = 0
  while (index < body.length) {
    item.lastIndex = index
    const match = item.exec(body)
    if (!match) return null
    const lo = Number.parseInt(match[1], 16)
    const hi = match[2] ? Number.parseInt(match[2], 16) : lo
    if (hi < lo) return null
    ranges.push([lo, hi])
    index = item.lastIndex
  }
  return ranges.length > 0 ? ranges : null
}

/**
 * Characters of a request field, some classes weighted, optionally with a
 * fixed amount when the field is missing:
 * `param(P) == nil ? tier(A, K) : tier(B, (chars + extra...) * R)`.
 */
function recognizeCharacters(
  ast: ExpressionNode,
  chars: NonNullable<Prepared['chars']>
): Recognized | null {
  let missing: ExpressionNode | null = null
  let present = ast
  if (ast.kind === 'conditional' && ast.condition.kind === 'binary') {
    const { operator, left, right } = ast.condition
    const path =
      paramPath(left) ??
      (left.kind === 'literal' && left.value === null ? paramPath(right) : null)
    const isNil =
      (right.kind === 'literal' && right.value === null) ||
      (left.kind === 'literal' && left.value === null)
    if (path !== chars.param || !isNil) return null
    if (operator === '==') {
      missing = ast.yes
      present = ast.no
    } else if (operator === '!=') {
      missing = ast.no
      present = ast.yes
    } else {
      return null
    }
  }
  const presentTier = tierCall(present)
  const presentForm = presentTier && linearForm(presentTier.body)
  if (!presentTier || !presentForm || presentForm.constant !== 0) return null
  const perCharacter = presentForm.terms.get(`u:${ALL_CHARS_FIELD}`) ?? 0
  if (!(perCharacter > 0)) return null
  const notes: ReadableNote[] = []
  for (const [key, coefficient] of presentForm.terms) {
    if (key === `u:${ALL_CHARS_FIELD}`) continue
    if (!key.startsWith(`u:${MATCHING_CHARS_PREFIX}`) || !(coefficient > 0)) {
      return null
    }
    const pattern =
      chars.patterns[Number(key.slice(`u:${MATCHING_CHARS_PREFIX}`.length))]
    notes.push({
      kind: 'weighted_characters',
      weight: Number(formatNumber(1 + coefficient / perCharacter)),
      ranges: characterClassRanges(pattern),
      pattern,
    })
  }
  if (missing) {
    const missingTier = tierCall(missing)
    const missingForm = missingTier && linearForm(missingTier.body)
    if (!missingForm || missingForm.terms.size !== 0) return null
    notes.push({
      kind: 'unread_input',
      param: chars.param,
      characters: Number(formatNumber(missingForm.constant / perCharacter)),
      price: missingForm.constant / 1_000_000,
    })
  }
  // Display unit: USD per one million billed characters (the coefficient is
  // micro-USD per character).
  return {
    expr: `tier(${JSON.stringify(presentTier.label)}, u("characters") * ${formatNumber(perCharacter)})`,
    schema: {
      characters: {
        type: 'number',
        unit: 'count',
        unitLabel: localized('1M characters'),
        description: localized('Characters'),
      },
    },
    notes,
    synthetic: true,
    facts: [{ field: 'characters', kind: 'characters', param: chars.param }],
  }
}

const BLOCK_UNITS: Record<string, 'second' | 'minute' | 'hour'> = {
  second: 'second',
  seconds: 'second',
  minute: 'minute',
  minutes: 'minute',
  hour: 'hour',
  hours: 'hour',
}

/** `tier(S, ceil(v / N) * R)`: usage billed in started blocks of N. */
function recognizeWholeBlocks(ast: ExpressionNode): Recognized | null {
  const tier = tierCall(ast)
  if (!tier || tier.body.kind !== 'binary' || tier.body.operator !== '*') {
    return null
  }
  for (const [call, factor] of [
    [tier.body.left, tier.body.right],
    [tier.body.right, tier.body.left],
  ]) {
    const price = numberLiteral(factor)
    const division =
      call.kind === 'call' && call.name === 'ceil' ? call.args[0] : null
    if (
      price === null ||
      price < 0 ||
      !division ||
      division.kind !== 'binary' ||
      division.operator !== '/' ||
      division.left.kind !== 'variable'
    ) {
      continue
    }
    const size = numberLiteral(division.right)
    if (size === null || size <= 0) continue
    const variable = division.left.name
    const label = BILLING_VARS.find((item) => item.key === variable)?.label
    if (!label) return null
    const unit = BLOCK_UNITS[tier.label.trim().toLowerCase()] ?? null
    return {
      expr: `tier(${JSON.stringify(tier.label)}, u("blocks") * ${formatNumber(price / 1_000_000)})`,
      schema: {
        blocks: {
          type: 'number',
          unit: 'count',
          unitLabel: unit
            ? localized(unit)
            : localized('{{count}} tokens', { count: size }),
          description: localized(label),
        },
      },
      notes: [{ kind: 'whole_blocks', variable, size, unit }],
      synthetic: true,
      facts: [{ field: 'blocks', kind: 'blocks', variable, size }],
    }
  }
  return null
}

type ParamComparison = {
  path: string
  operator: string
  value: string | number | null
}

const ABSENT: unique symbol = Symbol('absent')
const OTHER_VALUE = '\u0000other'

/**
 * A decision tree over request parameters whose leaves are fixed prices,
 * e.g. a price by output size and number of input images. Every distinct
 * request is enumerated through the shared evaluator and the result is
 * compressed into classes of equal prices and, where the price grows by the
 * same amount per item, a base price plus a price per item.
 */
function recognizeParamPriceTree(
  plain: string,
  ast: ExpressionNode
): Recognized | null {
  const comparisons: ParamComparison[] = []
  let valid = true
  const conditionOk = (node: ExpressionNode): boolean => {
    if (node.kind === 'unary' && node.operator === '!') {
      return conditionOk(node.operand)
    }
    if (node.kind !== 'binary') return false
    if (node.operator === '&&' || node.operator === '||') {
      return conditionOk(node.left) && conditionOk(node.right)
    }
    if (!['==', '!=', '<', '<=', '>', '>='].includes(node.operator)) {
      return false
    }
    for (const [probe, literal, flipped] of [
      [node.left, node.right, false],
      [node.right, node.left, true],
    ] as const) {
      const path = paramPath(probe)
      if (path === null || literal.kind !== 'literal') continue
      if (typeof literal.value === 'boolean') return false
      comparisons.push({
        path,
        operator: flipped ? node.operator : node.operator,
        value: literal.value,
      })
      return true
    }
    return false
  }
  const walk = (node: ExpressionNode) => {
    if (!valid) return
    if (node.kind === 'conditional') {
      if (!conditionOk(node.condition)) valid = false
      walk(node.yes)
      walk(node.no)
      return
    }
    const tier = tierCall(node)
    if (
      !tier ||
      tier.body.kind !== 'call' ||
      tier.body.name !== 'fixed' ||
      numberLiteral(tier.body.args[0]) === null
    ) {
      valid = false
    }
  }
  walk(ast)
  if (!valid || comparisons.length === 0) return null

  // Dimensions: string parameters (compared with string literals) and at most
  // one list parameter whose length (`path.#`) is compared with numbers.
  const stringValues = new Map<string, string[]>()
  let countBase: string | null = null
  let countMax = 0
  for (const comparison of comparisons) {
    if (comparison.path.endsWith('.#')) {
      const base = comparison.path.slice(0, -2)
      if (countBase !== null && countBase !== base) return null
      countBase = base
      if (comparison.value === null) continue
      if (typeof comparison.value !== 'number') return null
      if (!Number.isInteger(comparison.value)) return null
      countMax = Math.max(countMax, comparison.value)
    } else if (typeof comparison.value === 'string') {
      const values = stringValues.get(comparison.path) ?? []
      if (!values.includes(comparison.value)) values.push(comparison.value)
      stringValues.set(comparison.path, values)
    } else if (comparison.value !== null) {
      return null
    }
  }
  for (const comparison of comparisons) {
    if (
      comparison.value === null &&
      !comparison.path.endsWith('.#') &&
      comparison.path !== countBase &&
      !stringValues.has(comparison.path)
    ) {
      return null
    }
  }
  if (stringValues.size > 1) return null
  if (countBase !== null && stringValues.has(countBase)) return null
  const [stringPath, literals] = [...stringValues][0] ?? [null, []]
  const stringOptions: (string | typeof ABSENT)[] = stringPath
    ? [...literals, OTHER_VALUE, ABSENT]
    : [ABSENT]
  type Count = number | 'absent' | 'scalar'
  const counts: Count[] =
    countBase === null
      ? ['absent']
      : [
          'absent',
          'scalar',
          ...Array.from({ length: countMax + 2 }, (_, n) => n),
        ]
  const setPath = (
    body: Record<string, unknown>,
    path: string,
    value: unknown
  ) => {
    const parts = path.split('.')
    let target = body
    for (const part of parts.slice(0, -1)) {
      target = (target[part] ??= {}) as Record<string, unknown>
    }
    target[parts.at(-1) as string] = value
  }
  const price = new Map<string, { amount: number; label: string }>()
  const key = (option: string | typeof ABSENT, count: Count) =>
    `${option === ABSENT ? '\u0000absent' : option}|${count}`
  for (const option of stringOptions) {
    for (const count of counts) {
      const body: Record<string, unknown> = {}
      if (stringPath && option !== ABSENT) setPath(body, stringPath, option)
      if (countBase !== null && count !== 'absent') {
        setPath(
          body,
          countBase,
          count === 'scalar'
            ? 'item'
            : Array.from({ length: count }, (_, i) => `item-${i}`)
        )
      }
      const result = evaluateBillingExpression(plain, { request: { body } })
      if (result.status !== 'success' || result.fixedPrice === undefined) {
        return null
      }
      price.set(key(option, count), {
        amount: result.fixedPrice,
        label: result.matchedTier,
      })
    }
  }
  const amount = (option: string | typeof ABSENT, count: Count) =>
    price.get(key(option, count))?.amount ?? Number.NaN
  // A missing list prices like an empty one and a single value like one item,
  // and an unset string parameter like an unlisted value; otherwise the
  // request shape matters beyond what the table can say.
  for (const option of stringOptions) {
    if (
      countBase !== null &&
      (amount(option, 'absent') !== amount(option, 0) ||
        amount(option, 'scalar') !== amount(option, 1))
    ) {
      return null
    }
    if (
      stringPath &&
      amount(ABSENT, 0) !== amount(OTHER_VALUE, 0) &&
      option === ABSENT
    ) {
      return null
    }
  }
  if (stringPath) {
    for (const count of counts) {
      if (amount(ABSENT, count) !== amount(OTHER_VALUE, count)) return null
    }
  }
  const ladder = (option: string | typeof ABSENT) =>
    countBase === null
      ? [amount(option, 'absent')]
      : Array.from({ length: countMax + 2 }, (_, n) => amount(option, n))

  // Classes of string values with identical prices for every count.
  const classes: { values: string[]; other: boolean; ladder: number[] }[] = []
  const classOptions: (string | typeof ABSENT)[] = stringPath
    ? [...literals, OTHER_VALUE]
    : [ABSENT]
  for (const option of classOptions) {
    const prices = ladder(option)
    const existing = classes.find((entry) =>
      entry.ladder.every((value, index) => value === prices[index])
    )
    const target =
      existing ??
      classes[classes.push({ values: [], other: false, ladder: prices }) - 1]
    if (option === OTHER_VALUE) target.other = true
    else if (option !== ABSENT) target.values.push(option)
  }
  // The class of unlisted values goes last: it is the chain's fallback.
  classes.sort((a, b) => Number(a.other) - Number(b.other))

  const lastIndex = countMax + 1
  const shapes = classes.map((entry) => {
    let cap = lastIndex
    while (cap > 0 && entry.ladder[cap - 1] === entry.ladder[lastIndex]) cap--
    const base = entry.ladder[0]
    const step = cap > 0 ? entry.ladder[1] - base : 0
    const linear = entry.ladder.every((value, n) => {
      const expected = base + Math.min(n, cap) * step
      return Math.abs(value - expected) <= 1e-9 * Math.max(1, Math.abs(value))
    })
    return { cap, base, step, linear }
  })
  if (!shapes.every((shape) => shape.linear && shape.step >= 0)) return null
  // One "items counted" limit for every class keeps the per-item price exact.
  if (
    new Set(shapes.filter((shape) => shape.step > 0).map((shape) => shape.cap))
      .size > 1
  ) {
    return null
  }

  const dedupe = (values: string[]) => {
    const seen = new Set<string>()
    return values.filter((value) => {
      const folded = value.toLowerCase()
      if (seen.has(folded)) return false
      seen.add(folded)
      return true
    })
  }
  const schema: BillingUsageSchema = {}
  const enumField = 'option'
  if (stringPath && classes.length > 1) {
    schema[enumField] = {
      enum: classes.map((_, index) => `c${index}`),
      enumLabels: Object.fromEntries(
        classes.map((entry, index) => [
          `c${index}`,
          entry.other
            ? localized('{{param}}: any other value', { param: stringPath })
            : localized('{{param}}: {{values}}', {
                param: stringPath,
                values: dedupe(entry.values).join(', '),
              }),
        ])
      ),
      description: localized('Request parameter {{param}}', {
        param: stringPath,
      }),
    }
  }
  schema.request = {
    type: 'number',
    unit: 'count',
    unitLabel: localized('request'),
    description: localized('Per request'),
  }
  const hasItems = countBase !== null && shapes.some((shape) => shape.step > 0)
  const imageItems = countBase !== null && /^images?$/i.test(countBase)
  if (hasItems) {
    schema.request_item = {
      type: 'number',
      unit: 'count',
      unitLabel: imageItems ? localized('image') : localized('item'),
      description: imageItems
        ? localized('Each input image')
        : localized('Each item in {{param}}', { param: countBase }),
    }
  }
  const tiers = classes.map((entry, index) => {
    const shape = shapes[index]
    const label =
      price.get(key(entry.other ? OTHER_VALUE : (entry.values[0] ?? ABSENT), 0))
        ?.label ?? ''
    const terms = [`u("request") * ${formatNumber(shape.base)}`]
    if (hasItems) terms.push(`u("request_item") * ${formatNumber(shape.step)}`)
    return `tier(${JSON.stringify(label)}, ${terms.join(' + ')})`
  })
  let expr = tiers.at(-1) as string
  for (let index = tiers.length - 2; index >= 0; index--) {
    expr = `u("${enumField}") == "c${index}" ? ${tiers[index]} : (${expr})`
  }
  const notes: ReadableNote[] = []
  if (hasItems && countBase !== null) {
    for (const cap of new Set(
      shapes.filter((shape) => shape.step > 0).map((shape) => shape.cap)
    )) {
      notes.push({ kind: 'item_cap', param: countBase, max: cap })
    }
  }
  const facts: SyntheticFact[] = [{ field: 'request', kind: 'request' }]
  if (hasItems && countBase !== null) {
    facts.push({
      field: 'request_item',
      kind: 'items',
      param: countBase,
      max: Math.max(...shapes.map((shape) => shape.cap)),
    })
  }
  if (schema[enumField] && stringPath) {
    facts.push({
      field: enumField,
      kind: 'option',
      param: stringPath,
      classes: Object.fromEntries(
        classes.map((entry, index) => [
          `c${index}`,
          entry.other ? null : entry.values,
        ])
      ),
    })
  }
  return { expr, schema, notes, synthetic: true, facts }
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

function isTaskSchema(schema: BillingUsageSchema | null | undefined): boolean {
  return Boolean(schema && Object.keys(schema).length > 0)
}

/** Whether the existing price readers can render this expression. */
export function isReadableExpression(
  expr: string,
  schema: BillingUsageSchema | null | undefined
): boolean {
  if (!expr.trim()) return false
  if (isTaskSchema(schema)) {
    return getTaskPricingDisplayTiers(expr, schema).length > 0
  }
  return (
    parseTiersFromExpr(splitBillingExprAndRequestRules(expr).billingExpr)
      .length > 0
  )
}

function usesField(ast: ExpressionNode, prefix: string): boolean {
  let found = false
  visitExpression(ast, (node) => {
    const field = usageField(node)
    if (field?.startsWith(prefix)) found = true
  })
  return found
}

const cache = new Map<string, NormalizedBillingExpression | null>()

/**
 * A plain, readable equivalent of a billing expression for display, or null
 * when the expression is already readable as it is, or cannot be read.
 */
export function normalizeBillingExpression(
  source: string,
  schema?: BillingUsageSchema | null
): NormalizedBillingExpression | null {
  const cacheKey = `${JSON.stringify(schema ?? null)}\u0000${source}`
  if (cache.has(cacheKey)) return cache.get(cacheKey) ?? null
  let result: NormalizedBillingExpression | null = null
  try {
    result = normalize(source, schema ?? undefined)
  } catch {
    result = null
  }
  if (cache.size >= 512) cache.delete(cache.keys().next().value as string)
  cache.set(cacheKey, result)
  return result
}

function normalize(
  source: string,
  schema: BillingUsageSchema | undefined
): NormalizedBillingExpression | null {
  if (!source.trim()) return null
  const prepared = prepareSource(source)
  if (!prepared) return null
  const compiled = compileBillingExpression(prepared.text)
  if (compiled.status !== 'ready') return null
  // Task expressions return USD; token expressions return micro-USD.
  const taskMode = isTaskSchema(schema)
  const unitScale = taskMode ? 1 : 1_000_000

  const steps = new Set<number>()
  const unwrap: Rule = (node) => {
    // The rounding wrapper is replaced by the amount it rounds.
    const rounding = matchRounding(node)
    if (rounding) {
      steps.add(rounding.step)
      return `(${rewriteExpression(prepared.text, rounding.inner, unwrap)})`
    }
    // A bare amount in a token expression is a per-request price in micro-USD.
    const tier = tierCall(node)
    const literal = tier ? numberLiteral(tier.body) : null
    if (!taskMode && tier && literal !== null && literal >= 0) {
      return `tier(${JSON.stringify(tier.label)}, fixed(${formatNumber(literal / 1_000_000)}))`
    }
    return undefined
  }
  let plain = rewriteExpression(prepared.text, compiled.ast, unwrap)
  let plainCompiled = compileBillingExpression(plain)
  if (plainCompiled.status !== 'ready') return null

  if (prepared.week) {
    const offset = prepared.week.offset
    const isWeek = (node: ExpressionNode) => usageField(node) === WEEK_FIELD
    let failed = false
    plain = rewriteExpression(plain, plainCompiled.ast, (node) => {
      if (
        node.kind !== 'binary' &&
        !(node.kind === 'unary' && node.operator === '!')
      ) {
        return undefined
      }
      const intervals = predicateIntervals(node, isWeek, WEEK_SECONDS)
      if (!intervals) return undefined
      const conversion = convertWeekSecondWindows(intervals, offset)
      if (!conversion) {
        failed = true
        return undefined
      }
      return `(${weekMinutePredicate(conversion)})`
    })
    if (failed) return null
    plainCompiled = compileBillingExpression(plain)
    if (
      plainCompiled.status !== 'ready' ||
      usesField(plainCompiled.ast, WEEK_FIELD)
    ) {
      return null
    }
  }

  let recognized: Recognized | null = null
  if (prepared.chars) {
    recognized = recognizeCharacters(plainCompiled.ast, prepared.chars)
    if (!recognized) return null
  } else if (usesField(plainCompiled.ast, '__')) {
    return null
  } else if (!taskMode) {
    recognized =
      recognizeZeroUsageFallback(plain, plainCompiled.ast) ??
      recognizeWholeBlocks(plainCompiled.ast) ??
      (plainCompiled.functions.has('param') &&
      plainCompiled.variables.size === 0
        ? recognizeParamPriceTree(plain, plainCompiled.ast)
        : null)
  }
  recognized ??= { expr: plain, notes: [] }

  const notes: ReadableNote[] = [
    ...[...steps].map((step): ReadableNote => ({
      kind: 'rounding',
      stepUSD: Number(formatNumber(step / unitScale)),
    })),
    ...recognized.notes,
  ]
  const displaySchema = recognized.schema ?? schema
  if (recognized.expr === source && notes.length === 0) return null
  if (!isReadableExpression(recognized.expr, displaySchema)) return null
  return {
    expr: recognized.expr,
    ...(recognized.schema ? { schema: recognized.schema } : {}),
    info: {
      source,
      notes,
      ...(recognized.synthetic
        ? {
            synthetic: true,
            schema: recognized.schema,
            facts: recognized.facts,
          }
        : {}),
    },
  }
}
