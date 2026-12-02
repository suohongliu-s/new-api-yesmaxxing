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
import type { TFunction } from 'i18next'

import type { PricingModel } from '../../types'
import { formatBillingCondition } from '../billing-expression/condition-display'
import {
  formatTaskUsageUnitPrice,
  type DynamicPriceOptions,
} from '../dynamic-price'
import type { ReadableNote } from './normalize'

export type PriceOptions = Pick<
  DynamicPriceOptions,
  'showRechargePrice' | 'priceRate' | 'usdExchangeRate'
>

type BillingSource = {
  key: string
  label: string | null
  source: string
  notes: ReadableNote[]
}

/** Every billing expression a model is charged with, labelled by its source. */
export function modelBillingSources(
  model: PricingModel,
  baseLabel: string
): BillingSource[] {
  const sources: BillingSource[] = []
  if (model.billing_mode === 'tiered_expr' && model.billing_expr) {
    sources.push({
      key: 'base',
      label: baseLabel,
      source: model.readable_pricing?.source ?? model.billing_expr,
      notes: model.readable_pricing?.notes ?? [],
    })
  }
  for (const variant of model.billing_plugin_variants ?? []) {
    if (variant.billing_mode === 'ratio' || !variant.billing_expr) continue
    sources.push({
      key: `plugin:${variant.plugin_key}`,
      label: variant.plugin_name || variant.plugin_key,
      source: variant.readable_pricing?.source ?? variant.billing_expr,
      notes: variant.readable_pricing?.notes ?? [],
    })
  }
  if (sources.length === 1) sources[0].label = null
  return sources
}

function codePoint(value: number): string {
  return `U+${value.toString(16).toUpperCase().padStart(4, '0')}`
}

/** One sentence per note, in the viewer's language and currency. */
export function describeReadableNote(
  note: ReadableNote,
  t: TFunction,
  language: string,
  options: PriceOptions
): string | null {
  const price = (usd: number) =>
    formatTaskUsageUnitPrice(usd, {
      tokenUnit: 'M',
      groupRatioMultiplier: 1,
      ...options,
    })
  switch (note.kind) {
    case 'rounding':
      return t('Each request is rounded up to the next {{price}}.', {
        price: price(note.stepUSD),
      })
    case 'zero_usage_fallback': {
      const prices = note.tiers
        .map((tier) => {
          const amount = tier.perImage
            ? t('{{price}} per image', { price: price(tier.price) })
            : t('{{price}} per request', { price: price(tier.price) })
          const condition = tier.conditions
            .map(({ var: name, op, value }) => `${name} ${op} ${value}`)
            .join(' && ')
          const described = condition
            ? (formatBillingCondition(condition, t, language) ?? condition)
            : ''
          return described ? `${amount} (${described})` : amount
        })
        .join('; ')
      return note.variable === 'c'
        ? t(
            'When a request returns no output tokens, it is charged a fixed price instead: {{prices}}.',
            { prices }
          )
        : t(
            'When a request has no input tokens, it is charged a fixed price instead: {{prices}}.',
            { prices }
          )
    }
    case 'unread_input':
      return t(
        'If the text in {{param}} cannot be read, {{count}} characters are charged ({{price}}).',
        {
          param: note.param,
          count: note.characters,
          price: price(note.price),
        }
      )
    case 'weighted_characters': {
      if (!note.ranges) {
        return t('Some characters count {{weight}} times.', {
          weight: note.weight,
        })
      }
      const ranges = note.ranges
        .map(([start, end]) =>
          start === end
            ? codePoint(start)
            : `${codePoint(start)}–${codePoint(end)}`
        )
        .join(', ')
      return t('Characters in {{ranges}} count {{weight}} times.', {
        ranges,
        weight: note.weight,
      })
    }
    case 'whole_blocks':
      switch (note.unit) {
        case 'second':
          return t('Each started second is billed in full.')
        case 'minute':
          return t('Each started minute is billed in full.')
        case 'hour':
          return t('Each started hour is billed in full.')
        default:
          return t(
            'Each started block of {{count}} tokens is billed in full.',
            {
              count: note.size,
            }
          )
      }
    case 'item_cap':
      return t('Items in {{param}} beyond the first {{max}} are not charged.', {
        param: note.param,
        max: note.max,
      })
  }
  return null
}
