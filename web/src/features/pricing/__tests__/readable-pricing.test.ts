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
import i18next from 'i18next'
import { describe, expect, it } from 'vitest'

import { formatBillingCondition } from '../lib/billing-expression/condition-display'
import { compileBillingExpression } from '../lib/billing-expression/parser'
import { getDynamicPricingSummary } from '../lib/dynamic-price'
import { withBasePricing } from '../lib/plugin-pricing'
import {
  isReadableExpression,
  normalizeBillingExpression,
  toDisplayPricingModel,
} from '../lib/readable-pricing'
import {
  convertWeekSecondWindows,
  describeWeekMinutePredicate,
  weekZoneOffset,
} from '../lib/readable-pricing/week-windows'
import {
  tryParseTaskMatrixConfig,
  tryParseTaskVisualConfig,
} from '../lib/task-expr'
import { tryParseVisualConfig } from '../lib/tier-expr'
import type { BillingUsageSchema, PricingModel } from '../types'
import fixtures from './fixtures/readable-pricing-expressions.json'
import {
  checkExpression,
  compareCosts,
  displayedCostUSD,
  displayTarget,
  evaluateOriginalUSD,
} from './readable-pricing-harness'

type Fixture = { shape: number; plugin_key?: string; model: PricingModel }
const FIXTURES = fixtures as unknown as Fixture[]

const t = i18next.t.bind(i18next) as unknown as (
  key: string,
  options?: Record<string, unknown>
) => string

describe('readable pricing: displayed prices reproduce the charge', () => {
  it('covers every expression shape', () => {
    expect(new Set(FIXTURES.map((fixture) => fixture.shape)).size).toBe(33)
  })

  it.each(FIXTURES.map((fixture) => [fixture.model.model_name, fixture]))(
    '%s',
    (_name, fixture) => {
      const result = checkExpression(fixture.model, fixture.plugin_key)
      expect(result.vectors).toBeGreaterThan(0)
      expect(result.failures).toEqual([])
      const display = result.display
      expect(
        isReadableExpression(
          display.billing_expr ?? '',
          display.billing_usage_schema
        )
      ).toBe(true)
    }
  )

  it('detects a displayed price that differs from the charge', () => {
    const model: PricingModel = {
      model_name: 'm',
      quota_type: 0,
      billing_mode: 'tiered_expr',
      billing_expr:
        'tier("standard", ceil((p * 3.6764706 + c * 18.382353) / 2 - 0.00002) * 2)',
    } as PricingModel
    const display = displayTarget(model)
    const tampered = {
      ...display,
      billing_expr: display.billing_expr?.replace('18.382353', '18.5'),
    }
    const vector = { tokens: { p: 1000, c: 1000 } }
    const original = evaluateOriginalUSD(
      display.readable_pricing?.source ?? '',
      vector,
      false
    )
    expect(
      compareCosts(original, displayedCostUSD(display, vector), 0.000002)
    ).toBeNull()
    expect(
      compareCosts(original, displayedCostUSD(tampered, vector), 0.000002)
    ).not.toBeNull()
  })
})

describe('readable pricing: rounding', () => {
  it('reads the token rounding step in USD', () => {
    const normalized = normalizeBillingExpression(
      'tier("standard", ceil((p * 3.67 + c * 18.38) / 2 - 0.00002) * 2)'
    )
    expect(normalized?.info.notes).toContainEqual({
      kind: 'rounding',
      stepUSD: 0.000002,
    })
    expect(normalized?.expr).not.toContain('ceil')
  })

  it('reads the USD rounding step of task expressions', () => {
    const schema = {
      seconds: { type: 'number', unit: 'second' },
    } as unknown as BillingUsageSchema
    const normalized = normalizeBillingExpression(
      'tier("base", ceil(u("seconds") * 0.0147 * 500000 - 0.00002) / 500000)',
      schema
    )
    expect(normalized?.info.notes).toContainEqual({
      kind: 'rounding',
      stepUSD: 0.000002,
    })
  })
})

describe('readable pricing: week windows', () => {
  it('maps the week second offset to Sunday 00:00 UTC+8', () => {
    const offset = 374400
    expect(weekZoneOffset(offset)).toBe(8 * 3600)
    // 2026-11-29 00:00 in UTC+8 is a Sunday; the expression's w is 0 then.
    const unix = Date.parse('2026-11-28T16:00:00Z') / 1000
    expect((unix + offset) % 604800).toBe(0)
    const conversion = convertWeekSecondWindows([[0, 3600]], offset)
    expect(conversion).toEqual({ timezone: 'Etc/GMT-8', minutes: [[0, 60]] })
  })

  it('evaluates converted windows like the original at window edges', () => {
    const source =
      'let w = (now().Unix() + 374400) % 604800; ' +
      '(w >= 118500 && w < 130500) || (w >= 136500 && w < 151500) ' +
      '? tier("standard", p * 1 + c * 2) : tier("standard_off_peak", p * 0.5 + c * 1)'
    const model = {
      model_name: 'm',
      quota_type: 0,
      billing_mode: 'tiered_expr',
      billing_expr: source,
    } as PricingModel
    const display = displayTarget(model)
    expect(display.billing_expr).not.toContain('now()')
    for (const iso of [
      '2026-11-30T00:54:59Z',
      '2026-11-30T00:55:00Z',
      '2026-11-30T04:04:59Z',
      '2026-11-30T04:05:00Z',
      '2026-11-30T05:55:00Z',
      '2026-11-30T10:05:00Z',
    ]) {
      const vector = { tokens: { p: 1000, c: 1000 }, now: new Date(iso) }
      expect(displayedCostUSD(display, vector)).toBeCloseTo(
        evaluateOriginalUSD(source, vector, false),
        12
      )
    }
  })

  it('describes week-minute windows in words', () => {
    const tz = '"Etc/GMT-8"'
    const minute = `(weekday(${tz}) * 1440 + hour(${tz}) * 60 + minute(${tz}))`
    const ranges: [number, number][] = []
    for (let day = 1; day <= 5; day++) {
      ranges.push([day * 1440 + 535, day * 1440 + 725])
    }
    const predicate = ranges
      .map(([lo, hi]) => `(${minute} >= ${lo} && ${minute} < ${hi})`)
      .join(' || ')
    const compiled = compileBillingExpression(predicate)
    if (compiled.status !== 'ready') throw new Error('not compiled')
    const described = describeWeekMinutePredicate(compiled.ast, t, 'en')
    expect(described).toEqual({
      text: 'Mon–Fri 08:55–12:05',
      timezone: 'UTC+8',
    })
    expect(formatBillingCondition(predicate, t, 'en')).toBe(
      'Mon–Fri 08:55–12:05 (UTC+8)'
    )
  })
})

describe('readable pricing: display only', () => {
  const wrappedToken =
    'tier("standard", ceil((p * 3.6764706 + c * 18.382353 + cr * 0.36764706) / 2 - 0.00002) * 2)'
  const taskSchema = {
    resolution: { enum: ['480p', '720p'] },
    seconds: { type: 'number', unit: 'second' },
  } as unknown as BillingUsageSchema
  const wrappedTask =
    'u("resolution") == "480p" ? tier("480p", ceil(u("seconds") * 0.05 * 500000 - 0.00002) / 500000) : tier("720p", ceil(u("seconds") * 0.1 * 500000 - 0.00002) / 500000)'

  it('leaves the editors unable to edit wrapped expressions, as before', () => {
    expect(tryParseVisualConfig(wrappedToken)).toBeNull()
    expect(tryParseTaskVisualConfig(wrappedTask, taskSchema)).toBeNull()
    expect(tryParseTaskMatrixConfig(wrappedTask, taskSchema)).toBeNull()
  })

  it('does not change the model it is given', () => {
    const model = {
      model_name: 'm',
      quota_type: 0,
      billing_mode: 'tiered_expr',
      billing_expr: wrappedToken,
    } as PricingModel
    const snapshot = JSON.stringify(model)
    const display = toDisplayPricingModel(model)
    expect(JSON.stringify(model)).toBe(snapshot)
    expect(display).not.toBe(model)
    expect(display.readable_pricing?.source).toBe(wrappedToken)
  })

  it('returns models it does not need to change as they are', () => {
    const model = {
      model_name: 'm',
      quota_type: 0,
      billing_mode: 'tiered_expr',
      billing_expr: 'tier("base", p * 2 + c * 8)',
    } as PricingModel
    expect(toDisplayPricingModel(model)).toBe(model)
    const ratio = {
      model_name: 'r',
      quota_type: 0,
      model_ratio: 1,
    } as PricingModel
    expect(toDisplayPricingModel(ratio)).toBe(ratio)
  })

  it('leaves an unreadable expression unreadable instead of guessing', () => {
    const model = {
      model_name: 'm',
      quota_type: 0,
      billing_mode: 'tiered_expr',
      billing_expr: 'tier("x", max(p, c) * 3)',
    } as PricingModel
    const display = toDisplayPricingModel(model)
    expect(display.readable_pricing).toBeUndefined()
    const summary = getDynamicPricingSummary(withBasePricing(display), {
      tokenUnit: 'M',
    })
    expect(summary?.isSpecialExpression ?? true).toBe(true)
  })
})
