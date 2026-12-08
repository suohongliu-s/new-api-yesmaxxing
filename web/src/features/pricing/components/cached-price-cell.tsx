/*
Copyright (C) 2023-2026 QuantumNous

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

For commercial licensing, please contact support@quantumnous.com
*/
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useSystemConfigStore } from '@/stores/system-config-store'

import { DEFAULT_TOKEN_UNIT } from '../constants'
import { useBillingTime } from '../hooks/use-billing-time'
import {
  getDynamicDisplayGroupRatio,
  getDynamicPricingSummary,
  isUnconfiguredTaskUsageModel,
} from '../lib/dynamic-price'
import { isTokenBasedModel } from '../lib/model-helpers'
import { withBasePricing } from '../lib/plugin-pricing'
import { formatPrice, stripTrailingZeros } from '../lib/price'
import { getRetailDiscount } from '../lib/retail-discount'
import type { PricingModel } from '../types'
import type { ModelPriceCellOptions } from './model-price-cell'
import { ListPrice } from './retail-discount'

export function CachedPriceCell(props: {
  model: PricingModel
  options: ModelPriceCellOptions
}) {
  const { t } = useTranslation()
  const {
    tokenUnit = DEFAULT_TOKEN_UNIT,
    priceRate = 1,
    usdExchangeRate = 1,
    showRechargePrice = false,
    selectedGroup,
  } = props.options

  const tokenUnitLabel = tokenUnit === 'K' ? '1K' : '1M'

  const model = useMemo(() => withBasePricing(props.model), [props.model])
  const currency = useSystemConfigStore((state) => state.config.currency)
  const billingTime = useBillingTime(model.billing_expr)
  const displayGroupRatio = getDynamicDisplayGroupRatio(model, selectedGroup)
  // Fork: list price beside the cached price; the badge is in the price cell.
  const listPriceRatio = getRetailDiscount(
    props.model,
    displayGroupRatio
  )?.listPriceRatio
  const [dynamicSummary, listSummary] = useMemo(() => {
    const dynamicOptions = {
      now: billingTime === undefined ? undefined : new Date(billingTime),
      tokenUnit,
      showRechargePrice,
      priceRate,
      usdExchangeRate,
      groupRatioMultiplier: displayGroupRatio,
    }
    const summary = getDynamicPricingSummary(model, dynamicOptions)
    const list =
      summary && listPriceRatio !== undefined
        ? getDynamicPricingSummary(model, {
            ...dynamicOptions,
            groupRatioMultiplier: listPriceRatio,
          })
        : null
    return [summary, list] as const
    // Currency is read indirectly by the price formatter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    model,
    tokenUnit,
    showRechargePrice,
    priceRate,
    usdExchangeRate,
    displayGroupRatio,
    listPriceRatio,
    billingTime,
    currency,
  ])

  if (dynamicSummary) {
    if (dynamicSummary.isSpecialExpression) {
      // Fork: no formula wording in the public table.
      return <span className='text-muted-foreground/30 text-xs'>—</span>
    }

    const cacheEntries = dynamicSummary.entries.filter(
      (entry) =>
        entry.field === 'cacheReadPrice' || entry.field === 'imageCachePrice'
    )
    if (!cacheEntries.length) {
      return <span className='text-muted-foreground/30 text-xs'>—</span>
    }
    const listFormatted = (key: string) => {
      const formatted = listSummary?.entries.find(
        (entry) => entry.key === key
      )?.formatted
      return formatted === undefined ? undefined : stripTrailingZeros(formatted)
    }

    return (
      <div className='max-w-full min-w-0'>
        {cacheEntries.map((entry) => (
          <div
            key={entry.field}
            className='flex flex-wrap items-baseline gap-x-1'
          >
            {(cacheEntries.length > 1 || entry.field === 'imageCachePrice') && (
              <span className='text-muted-foreground text-xs'>
                {entry.field === 'imageCachePrice'
                  ? t('Image Cache')
                  : t('Cache Read')}
              </span>
            )}
            <span className='font-mono text-sm tabular-nums'>
              <ListPrice
                className='mr-1'
                value={listFormatted(entry.key)}
                current={stripTrailingZeros(entry.formatted)}
              />
              {stripTrailingZeros(entry.formatted)}
            </span>
          </div>
        ))}
        <div className='text-muted-foreground/50 text-[10px]'>
          / {tokenUnitLabel}
        </div>
      </div>
    )
  }

  if (isUnconfiguredTaskUsageModel(model)) {
    return <span className='text-muted-foreground/30 text-xs'>—</span>
  }

  const isTokenBased = isTokenBasedModel(model)

  if (!isTokenBased || model.cache_ratio == null) {
    return <span className='text-muted-foreground/30 text-xs'>—</span>
  }

  const cachedPrice = stripTrailingZeros(
    formatPrice(
      model,
      'cache',
      tokenUnit,
      showRechargePrice,
      priceRate,
      usdExchangeRate,
      selectedGroup
    )
  )

  const listCachedPrice =
    listPriceRatio === undefined
      ? undefined
      : stripTrailingZeros(
          formatPrice(
            model,
            'cache',
            tokenUnit,
            showRechargePrice,
            priceRate,
            usdExchangeRate,
            selectedGroup,
            true,
            listPriceRatio
          )
        )

  return (
    <div className='max-w-full min-w-0'>
      <span className='font-mono text-sm tabular-nums'>
        <ListPrice
          className='mr-1'
          value={listCachedPrice}
          current={cachedPrice}
        />
        {cachedPrice}
      </span>
      <div className='text-muted-foreground/50 text-[10px]'>
        / {tokenUnitLabel}
      </div>
    </div>
  )
}
