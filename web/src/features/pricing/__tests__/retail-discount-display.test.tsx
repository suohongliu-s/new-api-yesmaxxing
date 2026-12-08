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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import {
  DEFAULT_CURRENCY_CONFIG,
  useSystemConfigStore,
} from '@/stores/system-config-store'

import { CachedPriceCell } from '../components/cached-price-cell'
import { ModelCard } from '../components/model-card'
import { ModelDetailsContent } from '../components/model-details'
import { ModelPriceCell } from '../components/model-price-cell'
import type { PricingModel } from '../types'

vi.mock('@visactor/react-vchart', () => ({ VChart: () => null }))

const CONTRACT_RATIO = 0.7777777777777778

/** Input $9 / output $27 per 1M tokens, cache $4.5: list $10 / $30 / $5. */
function tokenModel(overrides: Partial<PricingModel> = {}): PricingModel {
  return {
    id: 1,
    model_name: 'retail-model',
    quota_type: 0,
    model_ratio: 4.5,
    completion_ratio: 3,
    cache_ratio: 0.5,
    enable_groups: ['default'],
    group_ratio: { default: 1 },
    tags: 'chat,10% off',
    ...overrides,
  }
}

/** The contract group is the viewer's cheapest group. */
const contract = {
  enable_groups: ['default', 'contract'],
  group_ratio: { default: 1, contract: CONTRACT_RATIO },
}

function listPrices(container: HTMLElement): string[] {
  return [...container.querySelectorAll('[data-slot="list-price"]')].map(
    (node) => node.textContent?.replace('List price: ', '') ?? ''
  )
}

function badges(container: HTMLElement): string[] {
  return [...container.querySelectorAll('[data-slot="discount-badge"]')].map(
    (node) => node.textContent ?? ''
  )
}

beforeEach(() => {
  useSystemConfigStore.getState().setConfig({
    currency: { ...DEFAULT_CURRENCY_CONFIG, quotaDisplayType: 'USD' },
  })
})
afterEach(() => {
  cleanup()
  useSystemConfigStore
    .getState()
    .setConfig({ currency: { ...DEFAULT_CURRENCY_CONFIG } })
  vi.restoreAllMocks()
})

describe('model card', () => {
  it('shows the list price and 10% off beside token prices for an ordinary viewer', () => {
    const { container } = render(
      <ModelCard model={tokenModel()} onClick={vi.fn()} tokenUnit='M' />
    )
    expect(listPrices(container)).toEqual(['$10', '$30', '$5'])
    expect(container).toHaveTextContent('$9')
    expect(container).toHaveTextContent('$27')
    expect(badges(container)).toEqual(['10% off'])
    // The discount label is a badge, not a tag.
    const tags = screen.getByRole('group', { name: 'Tags' })
    expect(tags).toHaveTextContent('chat')
    expect(tags).not.toHaveTextContent('off')
  })

  it('shows a contract viewer their own price with their total discount', () => {
    const { container } = render(
      <ModelCard model={tokenModel(contract)} onClick={vi.fn()} tokenUnit='M' />
    )
    expect(listPrices(container)).toEqual(['$10', '$30', '$5'])
    expect(container).toHaveTextContent('$7')
    expect(container).toHaveTextContent('$21')
    expect(badges(container)).toEqual(['30% off'])
  })

  it('shows only the retail discount when the retail group is selected', () => {
    const { container } = render(
      <ModelCard
        model={tokenModel(contract)}
        onClick={vi.fn()}
        tokenUnit='M'
        selectedGroup='default'
      />
    )
    expect(badges(container)).toEqual(['10% off'])
  })

  it('hides the discount for a group that costs more than the retail price', () => {
    const { container } = render(
      <ModelCard
        model={tokenModel({
          enable_groups: ['premium'],
          group_ratio: { premium: 1.5 },
        })}
        onClick={vi.fn()}
        tokenUnit='M'
      />
    )
    expect(listPrices(container)).toEqual([])
    expect(badges(container)).toEqual([])
  })

  it('shows 5% off for a 95% retail price', () => {
    const { container } = render(
      <ModelCard
        model={tokenModel({ model_ratio: 4.75, tags: '5% off' })}
        onClick={vi.fn()}
        tokenUnit='M'
      />
    )
    expect(listPrices(container)).toEqual(['$10', '$30', '$5'])
    expect(badges(container)).toEqual(['5% off'])
    expect(screen.queryByRole('group', { name: 'Tags' })).toBeNull()
  })

  it('keeps the card unchanged without a discount tag', () => {
    const { container } = render(
      <ModelCard
        model={tokenModel({ tags: 'chat' })}
        onClick={vi.fn()}
        tokenUnit='M'
      />
    )
    expect(listPrices(container)).toEqual([])
    expect(badges(container)).toEqual([])
    expect(container).toHaveTextContent('$9')
  })

  it('shows the list price of a per-request price', () => {
    const { container } = render(
      <ModelCard
        model={tokenModel({ quota_type: 1, model_price: 0.09 })}
        onClick={vi.fn()}
      />
    )
    expect(listPrices(container)).toEqual(['$0.1'])
    expect(container).toHaveTextContent('$0.09')
    expect(badges(container)).toEqual(['10% off'])
  })

  it('shows the list price of a per-image expression price', () => {
    const { container } = render(
      <ModelCard
        model={tokenModel({
          billing_mode: 'tiered_expr',
          billing_expr: 'tier("image", fixed(0.036)) * image_count',
        })}
        onClick={vi.fn()}
      />
    )
    expect(container).toHaveTextContent('$0.036')
    expect(listPrices(container)).toEqual(['$0.04'])
    expect(badges(container)).toEqual(['10% off'])
  })

  it('shows the list price of a token expression price', () => {
    const { container } = render(
      <ModelCard
        model={tokenModel({
          billing_mode: 'tiered_expr',
          billing_expr: 'tier("base", p * 2.7 + c * 13.5)',
        })}
        onClick={vi.fn()}
        tokenUnit='M'
      />
    )
    expect(listPrices(container)).toEqual(['$3', '$15'])
  })

  it('shows list price ranges for a task plugin price', () => {
    const { container } = render(
      <ModelCard
        model={tokenModel({
          ...contract,
          billing_plugin_variants: [
            {
              plugin_key: 'alpha',
              plugin_name: 'Alpha',
              billing_mode: 'tiered_expr',
              billing_expr:
                'u("mode") == "pro" ? tier("pro", u("seconds") * 0.18) : tier("std", u("seconds") * 0.09)',
              billing_usage_schema: {
                seconds: { type: 'number', unit: 'second' },
                mode: { enum: ['std', 'pro'] },
              },
            },
          ],
        })}
        onClick={vi.fn()}
      />
    )
    expect(listPrices(container)).toEqual(['$0.1 – $0.2'])
    expect(container).toHaveTextContent('$0.07 – $0.14')
    expect(badges(container)).toEqual(['30% off'])
  })
})

describe('pricing table cells', () => {
  it('shows list prices and the badge in the price cell', () => {
    const { container } = render(
      <ModelPriceCell model={tokenModel()} options={{ tokenUnit: 'M' }} />
    )
    expect(listPrices(container)).toEqual(['10', '30'])
    expect(badges(container)).toEqual(['10% off'])
  })

  it('shows a contract total discount in the price cell', () => {
    const { container } = render(
      <ModelPriceCell
        model={tokenModel({ ...contract, quota_type: 1, model_price: 0.09 })}
      />
    )
    expect(listPrices(container)).toEqual(['0.1'])
    expect(container).toHaveTextContent('0.07')
    expect(badges(container)).toEqual(['30% off'])
  })

  it('shows list prices of a task plugin price in the price cell', () => {
    const { container } = render(
      <ModelPriceCell
        model={tokenModel({
          billing_plugin_variants: [
            {
              plugin_key: 'alpha',
              plugin_name: 'Alpha',
              billing_mode: 'tiered_expr',
              billing_expr: 'tier("base", u("seconds") * 0.09)',
              billing_usage_schema: {
                seconds: { type: 'number', unit: 'second' },
              },
            },
          ],
        })}
      />
    )
    expect(listPrices(container)).toEqual(['0.1'])
    expect(badges(container)).toEqual(['10% off'])
  })

  it('shows the cached list price without a second badge', () => {
    const { container } = render(
      <CachedPriceCell model={tokenModel()} options={{ tokenUnit: 'M' }} />
    )
    expect(listPrices(container)).toEqual(['$5'])
    expect(container).toHaveTextContent('$4.5')
    expect(badges(container)).toEqual([])
  })

  it('keeps the cells unchanged without a discount tag', () => {
    const { container } = render(
      <>
        <ModelPriceCell
          model={tokenModel({ tags: '' })}
          options={{ tokenUnit: 'M' }}
        />
        <CachedPriceCell
          model={tokenModel({ tags: '' })}
          options={{ tokenUnit: 'M' }}
        />
      </>
    )
    expect(listPrices(container)).toEqual([])
    expect(badges(container)).toEqual([])
  })
})

describe('model details', () => {
  function renderDetails(model: PricingModel) {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { groups: [] } } })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    return render(
      <QueryClientProvider client={client}>
        <ModelDetailsContent
          model={model}
          groupRatio={model.group_ratio ?? {}}
          usableGroup={Object.fromEntries(
            Object.entries(model.group_ratio ?? {}).map(([group, ratio]) => [
              group,
              { desc: '', ratio },
            ])
          )}
          endpointMap={{}}
          autoGroups={[]}
          priceRate={1}
          usdExchangeRate={1}
          tokenUnit='M'
        />
      </QueryClientProvider>
    )
  }

  it('shows base list prices, the badge and a note above the tables', () => {
    const { container } = renderDetails(tokenModel())
    expect(listPrices(container)).toEqual(['$10', '$30', '$5'])
    expect(badges(container)).toEqual(['10% off'])
    expect(
      screen.getByText('Prices include 10% off list price')
    ).toBeInTheDocument()
    expect(screen.queryByText(/Your group price/)).not.toBeInTheDocument()
    // The tag list does not repeat the discount label.
    expect(screen.queryByText('10%')).not.toBeInTheDocument()
  })

  it('adds the contract total discount to the note', () => {
    renderDetails(tokenModel(contract))
    expect(
      screen.getByText('Prices include 10% off list price')
    ).toBeInTheDocument()
    expect(
      screen.getByText('Your group price: 30% off list price')
    ).toBeInTheDocument()
  })

  it('shows the note for a task price table without base prices', () => {
    renderDetails(
      tokenModel({
        billing_mode: 'tiered_expr',
        billing_expr:
          'u("mode") == "pro" ? tier("pro", u("seconds") * 0.18) : tier("std", u("seconds") * 0.09)',
        billing_usage_schema: {
          seconds: { type: 'number', unit: 'second' },
          mode: { enum: ['std', 'pro'] },
        },
      })
    )
    expect(
      screen.getByText('Prices include 10% off list price')
    ).toBeInTheDocument()
  })

  it('shows no note without a discount tag', () => {
    const { container } = renderDetails(tokenModel({ tags: 'chat' }))
    expect(screen.queryByText(/off list price/)).not.toBeInTheDocument()
    expect(listPrices(container)).toEqual([])
    expect(within(container).queryAllByText('10% off')).toHaveLength(0)
  })
})

describe('pricing by group', () => {
  function renderGroups(model: PricingModel) {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { groups: [] } } })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    return render(
      <QueryClientProvider client={client}>
        <ModelDetailsContent
          model={model}
          groupRatio={model.group_ratio ?? {}}
          usableGroup={Object.fromEntries(
            Object.entries(model.group_ratio ?? {}).map(([group, ratio]) => [
              group,
              { desc: '', ratio },
            ])
          )}
          endpointMap={{}}
          autoGroups={[]}
          priceRate={1}
          usdExchangeRate={1}
          tokenUnit='M'
        />
      </QueryClientProvider>
    )
  }
  const groupRow = (group: string) =>
    screen
      .getAllByRole('row')
      .find((row) => within(row).queryByText(group, { exact: true }))

  it('shows each group discount off the list price instead of its ratio', () => {
    renderGroups(
      tokenModel({
        enable_groups: ['default', 'contract', 'premium'],
        group_ratio: { default: 1, contract: CONTRACT_RATIO, premium: 1.5 },
      })
    )
    expect(
      screen.getByRole('columnheader', { name: 'Discount' })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('columnheader', { name: 'Ratio' })
    ).not.toBeInTheDocument()
    expect(groupRow('default')).toHaveTextContent('10% off')
    expect(groupRow('contract')).toHaveTextContent('30% off')
    expect(groupRow('contract')).not.toHaveTextContent('0.7777')
    // A group priced above the list price has no discount to show.
    expect(groupRow('premium')).toHaveTextContent('—')
    expect(groupRow('premium')).not.toHaveTextContent('off')
  })

  it('keeps the ratio column without a discount tag', () => {
    renderGroups(tokenModel({ ...contract, tags: 'chat' }))
    expect(
      screen.getByRole('columnheader', { name: 'Ratio' })
    ).toBeInTheDocument()
    expect(groupRow('default')).toHaveTextContent('1x')
    expect(groupRow('contract')).toHaveTextContent('0.7777777777777778x')
  })

  it('shows the group discount in task price group headers', () => {
    const task = {
      billing_mode: 'tiered_expr',
      billing_expr: 'tier("base", u("seconds") * 0.09)',
      billing_usage_schema: {
        seconds: { type: 'number' as const, unit: 'second' as const },
      },
    }
    const { unmount } = renderGroups(tokenModel({ ...contract, ...task }))
    expect(screen.getByText('30% off')).toBeInTheDocument()
    expect(screen.getAllByText('10% off').length).toBeGreaterThan(0)
    expect(screen.queryByText('1x')).not.toBeInTheDocument()
    expect(screen.queryByText(/0\.7777/)).not.toBeInTheDocument()
    unmount()
    renderGroups(tokenModel({ ...contract, ...task, tags: '' }))
    expect(screen.getByText('1x')).toBeInTheDocument()
    expect(screen.getByText('0.7777777777777778x')).toBeInTheDocument()
  })
})
