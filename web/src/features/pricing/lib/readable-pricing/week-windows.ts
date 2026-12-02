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
 * Week-time windows, display only.
 *
 * Some expressions pick a tier from the number of seconds into a week:
 * `let w = (now().Unix() + OFFSET) % 604800; (w >= A && w < B) || ... ? X : Y`.
 * The browser parser has no `let`/`now()`, so the windows are converted into
 * the same moments written with the time functions it does support:
 * `weekday(tz) * 1440 + hour(tz) * 60 + minute(tz)` (minutes since Sunday
 * 00:00 in `tz`), which the existing time-tier readers, the current-period
 * selection and the condition formatter then handle.
 *
 * Unix time 0 (1970-01-01 00:00 UTC) was a Thursday, four days after Sunday
 * 00:00 UTC. So for a fixed offset `z` seconds east of UTC, the seconds since
 * Sunday 00:00 local time are `(unix + z + 4 * 86400) % 604800`, and a week
 * second `w` maps to local week second `w + D` with
 * `D = (z + 4 * 86400 - OFFSET) mod 604800`. Choosing `z = OFFSET mod 86400`
 * makes `D` a whole number of days, so windows keep their clock times.
 */
import type { TOptions } from 'i18next'

import { toIntlLocale } from '@/i18n/languages'

import { flattenBinary } from '../billing-expression/display'
import type { ExpressionNode } from '../billing-expression/types'

export const WEEK_SECONDS = 604800
const DAY_SECONDS = 86400
const WEEK_MINUTES = 10080
const DAY_MINUTES = 1440
const THURSDAY_FROM_SUNDAY = 4 * DAY_SECONDS

/** Half-open, sorted, non-overlapping intervals within one week. */
export type Intervals = [number, number][]

function normalizeIntervals(intervals: Intervals, size: number): Intervals {
  const sorted = intervals
    .map(([lo, hi]): [number, number] => [
      Math.max(0, Math.min(size, lo)),
      Math.max(0, Math.min(size, hi)),
    ])
    .filter(([lo, hi]) => hi > lo)
    .sort((a, b) => a[0] - b[0])
  const merged: Intervals = []
  for (const [lo, hi] of sorted) {
    const last = merged.at(-1)
    if (last && lo <= last[1]) last[1] = Math.max(last[1], hi)
    else merged.push([lo, hi])
  }
  return merged
}

function complement(intervals: Intervals, size: number): Intervals {
  const result: Intervals = []
  let cursor = 0
  for (const [lo, hi] of intervals) {
    if (lo > cursor) result.push([cursor, lo])
    cursor = hi
  }
  if (cursor < size) result.push([cursor, size])
  return result
}

function intersect(a: Intervals, b: Intervals): Intervals {
  const result: Intervals = []
  for (const [alo, ahi] of a) {
    for (const [blo, bhi] of b) {
      const lo = Math.max(alo, blo)
      const hi = Math.min(ahi, bhi)
      if (hi > lo) result.push([lo, hi])
    }
  }
  return result
}

function comparisonInterval(
  operator: string,
  value: number,
  size: number
): Intervals | null {
  if (!Number.isInteger(value)) return null
  switch (operator) {
    case '>=':
      return [[value, size]]
    case '>':
      return [[value + 1, size]]
    case '<':
      return [[0, value]]
    case '<=':
      return [[0, value + 1]]
    case '==':
      return [[value, value + 1]]
    case '!=':
      return [
        [0, value],
        [value + 1, size],
      ]
  }
  return null
}

const FLIPPED: Record<string, string> = {
  '>=': '<=',
  '>': '<',
  '<': '>',
  '<=': '>=',
  '==': '==',
  '!=': '!=',
}

/**
 * Intervals of the quantity where a predicate built from `&&`, `||`, `!` and
 * comparisons of that quantity with integer literals holds. `isQuantity`
 * decides which operand is the quantity. Null when anything else appears.
 */
export function predicateIntervals(
  node: ExpressionNode,
  isQuantity: (node: ExpressionNode) => boolean,
  size: number
): Intervals | null {
  if (node.kind === 'unary' && node.operator === '!') {
    const inner = predicateIntervals(node.operand, isQuantity, size)
    return inner ? complement(inner, size) : null
  }
  if (node.kind !== 'binary') return null
  if (node.operator === '&&' || node.operator === '||') {
    const left = predicateIntervals(node.left, isQuantity, size)
    const right = predicateIntervals(node.right, isQuantity, size)
    if (!left || !right) return null
    return node.operator === '&&'
      ? normalizeIntervals(intersect(left, right), size)
      : normalizeIntervals([...left, ...right], size)
  }
  let operator = node.operator
  let quantity = node.left
  let literal = node.right
  if (!isQuantity(quantity)) {
    quantity = node.right
    literal = node.left
    operator = FLIPPED[operator] ?? ''
  }
  if (
    !isQuantity(quantity) ||
    literal.kind !== 'literal' ||
    typeof literal.value !== 'number'
  ) {
    return null
  }
  const interval = comparisonInterval(operator, literal.value, size)
  return interval ? normalizeIntervals(interval, size) : null
}

/** Offset of the fixed zone the week second counts from, in seconds east of UTC. */
export function weekZoneOffset(offset: number): number {
  let zone = ((offset % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS
  if (zone > 14 * 3600) zone -= DAY_SECONDS
  return zone
}

/** IANA name of a whole-hour fixed offset (POSIX sign: Etc/GMT-8 is UTC+8). */
function fixedZoneName(zone: number): string | null {
  if (zone === 0) return 'UTC'
  if (zone % 3600 !== 0) return null
  const hours = zone / 3600
  return `Etc/GMT${hours > 0 ? '-' : '+'}${Math.abs(hours)}`
}

export type WeekWindowConversion = {
  timezone: string
  /** Minutes since Sunday 00:00 in `timezone`. */
  minutes: Intervals
}

/**
 * Convert intervals of `w = (unix + offset) % 604800` into minutes since
 * Sunday 00:00 in a fixed zone. Null when a boundary is not on a whole minute.
 */
export function convertWeekSecondWindows(
  intervals: Intervals,
  offset: number
): WeekWindowConversion | null {
  let zone = weekZoneOffset(offset)
  let timezone = fixedZoneName(zone)
  if (!timezone) {
    zone = 0
    timezone = 'UTC'
  }
  const shift =
    (((zone + THURSDAY_FROM_SUNDAY - offset) % WEEK_SECONDS) + WEEK_SECONDS) %
    WEEK_SECONDS
  const shifted: Intervals = []
  for (const [lo, hi] of intervals) {
    const start = (lo + shift) % WEEK_SECONDS
    const end = start + (hi - lo)
    if (end <= WEEK_SECONDS) shifted.push([start, end])
    else {
      shifted.push([start, WEEK_SECONDS])
      shifted.push([0, end - WEEK_SECONDS])
    }
  }
  const merged = normalizeIntervals(shifted, WEEK_SECONDS)
  if (merged.some(([lo, hi]) => lo % 60 !== 0 || hi % 60 !== 0)) return null
  return {
    timezone,
    minutes: merged.map(([lo, hi]) => [lo / 60, hi / 60]),
  }
}

export function weekMinuteExpression(timezone: string): string {
  const tz = JSON.stringify(timezone)
  return `(weekday(${tz}) * 1440 + hour(${tz}) * 60 + minute(${tz}))`
}

/** A predicate over minutes since Sunday 00:00 that the browser parser accepts. */
export function weekMinutePredicate(conversion: WeekWindowConversion): string {
  if (conversion.minutes.length === 0) return 'false'
  const quantity = weekMinuteExpression(conversion.timezone)
  return conversion.minutes
    .map(([lo, hi]) => `(${quantity} >= ${lo} && ${quantity} < ${hi})`)
    .join(' || ')
}

// ---------------------------------------------------------------------------
// Description
// ---------------------------------------------------------------------------

function timeCall(node: ExpressionNode, name: string): string | null {
  if (
    node.kind === 'call' &&
    node.name === name &&
    node.args[0]?.kind === 'literal' &&
    typeof node.args[0].value === 'string'
  ) {
    return node.args[0].value
  }
  return null
}

function scaledCall(
  node: ExpressionNode,
  name: string,
  factor: number
): string | null {
  if (factor === 1) return timeCall(node, name)
  if (node.kind !== 'binary' || node.operator !== '*') return null
  for (const [call, literal] of [
    [node.left, node.right],
    [node.right, node.left],
  ]) {
    if (literal.kind === 'literal' && literal.value === factor) {
      const zone = timeCall(call, name)
      if (zone !== null) return zone
    }
  }
  return null
}

/** Time zone of `weekday(tz) * 1440 + hour(tz) * 60 + minute(tz)`, else null. */
export function weekMinuteZone(node: ExpressionNode): string | null {
  if (node.kind !== 'binary' || node.operator !== '+') return null
  const terms = flattenBinary(node, '+')
  if (terms.length !== 3) return null
  const zones = [
    scaledCall(terms[0], 'weekday', 1440),
    scaledCall(terms[1], 'hour', 60),
    scaledCall(terms[2], 'minute', 1),
  ]
  if (zones.some((zone) => zone === null)) return null
  return new Set(zones).size === 1 ? zones[0] : null
}

type Translate = (key: string, options?: TOptions) => string

export function displayTimezone(zone: string): string {
  const match = /^Etc\/GMT([+-])(\d{1,2})$/.exec(zone)
  if (!match) return zone
  // POSIX sign: Etc/GMT-8 is eight hours east of UTC.
  return `UTC${match[1] === '-' ? '+' : '-'}${match[2]}`
}

function clock(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

// Monday first, Go numbering (Sunday = 0).
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]

function describeDays(days: number[], t: Translate, locale: string): string {
  if (days.length === 7) return t('Every day')
  const formatter = new Intl.DateTimeFormat(toIntlLocale(locale), {
    weekday: 'short',
    timeZone: 'UTC',
  })
  // 2026-01-04 is a Sunday.
  const name = (day: number) =>
    formatter.format(new Date(Date.UTC(2026, 0, 4 + day)))
  const ordered = DAY_ORDER.filter((day) => days.includes(day))
  const runs: number[][] = []
  for (const day of ordered) {
    const run = runs.at(-1)
    const previous = run?.at(-1)
    if (
      run &&
      previous !== undefined &&
      DAY_ORDER.indexOf(day) === DAY_ORDER.indexOf(previous) + 1
    ) {
      run.push(day)
    } else {
      runs.push([day])
    }
  }
  return runs
    .map((run) =>
      run.length >= 3
        ? t('{{start}}–{{end}}', {
            start: name(run[0]),
            end: name(run.at(-1) as number),
          })
        : run.map(name).join(', ')
    )
    .join(', ')
}

/** Readable text for a set of week-minute intervals (Sunday 00:00 = 0). */
export function describeWeekMinutes(
  intervals: Intervals,
  t: Translate,
  locale: string
): string {
  if (intervals.length === 0) return t('Never')
  if (
    intervals.length === 1 &&
    intervals[0][0] === 0 &&
    intervals[0][1] === WEEK_MINUTES
  ) {
    return t('At all times')
  }
  // Split at midnight, then collect the days that share each clock range.
  const ranges = new Map<
    string,
    { start: number; end: number; days: number[] }
  >()
  for (const [lo, hi] of intervals) {
    for (
      let day = Math.floor(lo / DAY_MINUTES);
      day * DAY_MINUTES < hi;
      day++
    ) {
      const start = Math.max(lo, day * DAY_MINUTES) - day * DAY_MINUTES
      const end = Math.min(hi, (day + 1) * DAY_MINUTES) - day * DAY_MINUTES
      const key = `${start}-${end}`
      const range = ranges.get(key) ?? { start, end, days: [] }
      range.days.push(day % 7)
      ranges.set(key, range)
    }
  }
  const groups = new Map<
    string,
    { days: number[]; clocks: [number, number][] }
  >()
  for (const range of ranges.values()) {
    const days = [...new Set(range.days)].sort((a, b) => a - b)
    const key = days.join(',')
    const group = groups.get(key) ?? { days, clocks: [] }
    group.clocks.push([range.start, range.end])
    groups.set(key, group)
  }
  return [...groups.values()]
    .sort(
      (a, b) =>
        Math.min(...a.days.map((day) => DAY_ORDER.indexOf(day))) -
        Math.min(...b.days.map((day) => DAY_ORDER.indexOf(day)))
    )
    .map((group) => {
      const clocks = group.clocks
        .sort((a, b) => a[0] - b[0])
        .map(([start, end]) =>
          t('{{start}}–{{end}}', { start: clock(start), end: clock(end) })
        )
        .join(', ')
      return `${describeDays(group.days, t, locale)} ${clocks}`
    })
    .join('; ')
}

/**
 * Describe a predicate over `weekday(tz) * 1440 + hour(tz) * 60 + minute(tz)`.
 * Null when the node is not such a predicate.
 */
export function describeWeekMinutePredicate(
  node: ExpressionNode,
  t: Translate,
  locale: string
): { text: string; timezone: string } | null {
  const found: { zone: string | null } = { zone: null }
  const intervals = predicateIntervals(
    node,
    (part) => {
      const partZone = weekMinuteZone(part)
      if (partZone === null) return false
      if (found.zone !== null && found.zone !== partZone) return false
      found.zone = partZone
      return true
    },
    WEEK_MINUTES
  )
  if (!intervals || found.zone === null) return null
  return {
    text: describeWeekMinutes(intervals, t, locale),
    timezone: displayTimezone(found.zone),
  }
}
