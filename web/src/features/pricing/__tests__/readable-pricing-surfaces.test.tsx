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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { CachedPriceCell } from '../components/cached-price-cell'
import { ModelCard } from '../components/model-card'
import { ModelDetailsContent } from '../components/model-details'
import { ModelPriceCell } from '../components/model-price-cell'
import { toDisplayPricingModel } from '../lib/readable-pricing'
import type { PricingModel } from '../types'

vi.mock('@visactor/react-vchart', () => ({ VChart: () => null }))

const WRAPPED =
  'tier("standard", ceil((p * 3.6764706 + c * 18.382353 + cr * 0.36764706) / 2 - 0.00002) * 2)'

function model(expr: string): PricingModel {
  return {
    id: 1,
    model_name: 'wrapped-model',
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    enable_groups: ['default'],
    billing_mode: 'tiered_expr',
    billing_expr: expr,
  }
}

function renderAll(display: PricingModel) {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { groups: [] } } })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <div data-testid='card'>
        <ModelCard model={display} onClick={vi.fn()} />
      </div>
      <div data-testid='cell'>
        <ModelPriceCell model={display} />
        <CachedPriceCell
          model={display}
          options={{ tokenUnit: 'M', priceRate: 1, usdExchangeRate: 1 }}
        />
      </div>
      <div data-testid='details'>
        <ModelDetailsContent
          model={display}
          groupRatio={{ default: 1 }}
          usableGroup={{ default: { desc: '', ratio: 1 } }}
          endpointMap={{}}
          autoGroups={[]}
          priceRate={1}
          usdExchangeRate={1}
          tokenUnit='M'
        />
      </div>
    </QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('readable pricing surfaces', () => {
  it('shows prices, the rounding note and a collapsed formula for a wrapped expression', () => {
    renderAll(toDisplayPricingModel(model(WRAPPED)))
    expect(screen.queryByText('Special billing expression')).toBeNull()
    expect(screen.getByTestId('card')).toHaveTextContent('$3.6765')
    expect(screen.getByTestId('cell')).toHaveTextContent('18.3824')
    expect(screen.getByTestId('cell')).toHaveTextContent('$0.367647')
    const details = screen.getByTestId('details')
    expect(details).toHaveTextContent(
      'Each request is rounded up to the next $0.000002.'
    )
    expect(
      screen.getAllByText('Each request is rounded up to the next $0.000002.')
    ).toHaveLength(1)
    const formula = screen.getByText(WRAPPED)
    expect(formula.closest('details')).not.toHaveAttribute('open')
    expect(screen.getByTestId('card')).not.toHaveTextContent('ceil(')
    expect(screen.getByTestId('cell')).not.toHaveTextContent('ceil(')
  })

  it('degrades an unreadable expression to a neutral line and the collapsed formula', () => {
    const source = 'tier("x", max(p, c) * 3)'
    renderAll(toDisplayPricingModel(model(source)))
    expect(screen.queryByText('Special billing expression')).toBeNull()
    expect(screen.getAllByText('Usage-based pricing').length).toBeGreaterThan(0)
    const occurrences = screen.getAllByText(source)
    expect(occurrences).toHaveLength(1)
    expect(occurrences[0].closest('details')).not.toBeNull()
  })
})
