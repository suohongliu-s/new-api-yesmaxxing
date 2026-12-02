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
import type {
  BillingPluginVariant,
  BillingUsageSchema,
  PricingModel,
} from '../../types'
import { normalizeBillingExpression } from './normalize'

export {
  characterClassRanges,
  isReadableExpression,
  normalizeBillingExpression,
  type NormalizedBillingExpression,
  type ReadableFallbackTier,
  type ReadableNote,
  type ReadablePricingInfo,
  type SyntheticFact,
} from './normalize'

type Priced = {
  billing_mode?: string
  billing_expr?: string
  billing_usage_schema?: PricingModel['billing_usage_schema']
}

function displayPricing<T extends Priced>(
  item: T,
  active: boolean,
  schema: BillingUsageSchema | undefined,
  keepSchema = false
): T {
  if (!active || !item.billing_expr) return item
  const normalized = normalizeBillingExpression(item.billing_expr, schema)
  if (!normalized) return item
  // A model that also has plugin prices keeps its plugin usage schema;
  // withOrdinaryPricing reads a synthesized one from readable_pricing.
  const replaceSchema = Boolean(normalized.schema) && !keepSchema
  return {
    ...item,
    billing_expr: normalized.expr,
    ...(replaceSchema
      ? {
          billing_usage_schema: normalized.schema,
          // Synthesized usage facts have no plugin examples to price.
          billing_usage_examples: undefined,
        }
      : {}),
    readable_pricing: normalized.info,
  }
}

const cache = new WeakMap<PricingModel, PricingModel>()

/**
 * The model as the pricing pages display it: every billing expression the
 * price readers cannot render directly is replaced by its readable equivalent,
 * with the original kept in `readable_pricing.source`. Display only: never
 * pass the result to an editor or send it to the server.
 */
export function toDisplayPricingModel(model: PricingModel): PricingModel {
  const cached = cache.get(model)
  if (cached) return cached
  const variants = model.billing_plugin_variants?.map(
    (variant): BillingPluginVariant =>
      displayPricing(
        variant,
        variant.billing_mode !== 'ratio',
        variant.billing_usage_schema
      )
  )
  // The model-level expression of a model with plugin prices is the ordinary
  // (non-plugin) price: it has no plugin usage facts.
  const ordinary = Boolean(model.ordinary_pricing)
  const display = displayPricing(
    {
      ...model,
      ...(variants ? { billing_plugin_variants: variants } : {}),
    },
    model.billing_mode === 'tiered_expr',
    ordinary ? undefined : model.billing_usage_schema,
    ordinary
  )
  const unchanged =
    display.billing_expr === model.billing_expr &&
    (variants ?? []).every(
      (variant, index) => variant === model.billing_plugin_variants?.[index]
    )
  const result = unchanged ? model : display
  cache.set(model, result)
  return result
}

/** The expression the server bills with, for transparency displays. */
export function billingSourceExpression(item: {
  billing_expr?: string
  readable_pricing?: { source: string }
}): string {
  return item.readable_pricing?.source ?? item.billing_expr ?? ''
}
