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
import { afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { ModelCard } from '../components/model-card'
import { ModelDetailsContent } from '../components/model-details'
import { ModelDetailsPerformance } from '../components/model-details-performance'
import { PricingSidebar } from '../components/pricing-sidebar'
import { PricingTable } from '../components/pricing-table'
import { getVisibleModelGroups, type UsableGroups } from '../lib/model-helpers'
import type { PricingModel } from '../types'

vi.mock('@visactor/react-vchart', () => ({ VChart: () => null }))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const model: PricingModel = {
  id: 1,
  model_name: 'glm-example',
  quota_type: 0,
  model_ratio: 1,
  completion_ratio: 1,
  enable_groups: ['real', 'pg-real-glm', 'pg-other-glm'],
  group_ratio: { real: 1 },
}

const retailViewer: UsableGroups = {
  real: { desc: 'Retail', ratio: 1 },
}
const contractViewer: UsableGroups = {
  auto: { desc: 'Auto', ratio: 1 },
  real: { desc: 'Retail', ratio: 1 },
  'pg-real-glm': { desc: 'Contract price · glm', ratio: 0.7777777777777778 },
}

describe('getVisibleModelGroups', () => {
  it('lists only the groups the viewer can use', () => {
    expect(getVisibleModelGroups(model, retailViewer)).toEqual(['real'])
    expect(getVisibleModelGroups(model, contractViewer)).toEqual([
      'real',
      'pg-real-glm',
    ])
  })

  it('does not count auto as a usable group', () => {
    expect(
      getVisibleModelGroups(
        { enable_groups: ['auto', 'real'] },
        { auto: { desc: '', ratio: 1 }, real: { desc: '', ratio: 1 } }
      )
    ).toEqual(['real'])
    expect(
      getVisibleModelGroups(
        { enable_groups: ['pg-real-glm'] },
        { auto: { desc: '', ratio: 1 } }
      )
    ).toEqual([])
  })

  it('returns nothing when none of the model groups are usable', () => {
    expect(
      getVisibleModelGroups({ enable_groups: ['pg-other-glm'] }, retailViewer)
    ).toEqual([])
  })

  it('lists every group without usable groups', () => {
    expect(getVisibleModelGroups(model, undefined)).toEqual(model.enable_groups)
    expect(getVisibleModelGroups(model, null)).toEqual(model.enable_groups)
    expect(getVisibleModelGroups(model, {})).toEqual(model.enable_groups)
    expect(
      getVisibleModelGroups({ enable_groups: undefined as never }, retailViewer)
    ).toEqual([])
  })
})

describe('model groups on the pricing page', () => {
  it('shows a retail viewer only their own group on the card', () => {
    render(
      <ModelCard model={model} onClick={vi.fn()} usableGroup={retailViewer} />
    )
    const groups = screen.getByText('Groups').parentElement
    if (!groups) throw new Error('Expected the groups field')
    expect(groups).toHaveTextContent('real')
    expect(groups).not.toHaveTextContent('+')
    expect(screen.queryByText(/pg-/)).not.toBeInTheDocument()
  })

  it('omits the groups field when no model group is usable', () => {
    render(
      <ModelCard
        model={{ ...model, enable_groups: ['pg-other-glm'] }}
        onClick={vi.fn()}
        usableGroup={retailViewer}
      />
    )
    expect(screen.queryByText('Groups')).not.toBeInTheDocument()
    expect(screen.queryByText('+0')).not.toBeInTheDocument()
  })

  it('keeps listing every group without usable groups', () => {
    render(<ModelCard model={model} onClick={vi.fn()} />)
    const groups = screen.getByText('Groups').parentElement
    expect(groups).toHaveTextContent('real')
    expect(groups).toHaveTextContent('+2')
  })

  it('filters the table groups column', () => {
    render(<PricingTable models={[model]} usableGroup={contractViewer} />)
    const row = screen.getAllByRole('row')[1]
    expect(within(row).getByText('pg-real-glm')).toBeInTheDocument()
    expect(within(row).queryByText('pg-other-glm')).not.toBeInTheDocument()
  })

  it('filters the groups list in model details', () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { data: { groups: [] } } })
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    render(
      <QueryClientProvider client={client}>
        <ModelDetailsContent
          model={model}
          groupRatio={{ real: 1 }}
          usableGroup={retailViewer}
          endpointMap={{}}
          autoGroups={[]}
          priceRate={1}
          usdExchangeRate={1}
          tokenUnit='M'
        />
      </QueryClientProvider>
    )
    expect(screen.getAllByText('real').length).toBeGreaterThan(0)
    expect(screen.queryByText('pg-real-glm')).not.toBeInTheDocument()
    expect(screen.queryByText('pg-other-glm')).not.toBeInTheDocument()
  })
})

describe('sidebar group filter', () => {
  it('shows group names without ratio suffixes and puts descriptions on hover', () => {
    render(
      <PricingSidebar
        quotaTypeFilter='all'
        endpointTypeFilter='all'
        vendorFilter='all'
        groupFilter='all'
        tagFilter='all'
        onQuotaTypeChange={vi.fn()}
        onEndpointTypeChange={vi.fn()}
        onVendorChange={vi.fn()}
        onGroupChange={vi.fn()}
        onTagChange={vi.fn()}
        vendors={[]}
        groups={['real', 'pg-real-glm']}
        groupDescriptions={{
          real: '',
          'pg-real-glm': 'Contract price · glm',
        }}
        tags={[]}
        models={[]}
        hasActiveFilters={false}
        onClearFilters={vi.fn()}
      />
    )
    const contract = screen.getByRole('button', { name: 'pg-real-glm' })
    expect(contract).toHaveAttribute(
      'title',
      'pg-real-glm · Contract price · glm'
    )
    const retail = screen.getByRole('button', { name: 'real' })
    expect(retail).toHaveAttribute('title', 'real')
    expect(document.body).not.toHaveTextContent(/x0\.778|x1\b/)
  })
})

describe('per-group performance', () => {
  const perfGroup = (group: string) => ({
    group,
    success_rate: 100,
    avg_latency_ms: 1000,
    avg_ttft_ms: 100,
    avg_tps: 5,
    series: [
      {
        ts: 1789387200,
        avg_ttft_ms: 100,
        avg_latency_ms: 1000,
        success_rate: 100,
        avg_tps: 5,
      },
    ],
  })

  function renderPerformance(usableGroup?: UsableGroups) {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    })
    client.setQueryData(['perf-metrics', model.model_name], {
      success: true,
      data: {
        model_name: model.model_name,
        summary: { success_rate: 100, avg_latency_ms: 1000, avg_tps: 5 },
        series: [],
        window_start: 1789387200,
        window_end: 1789387200 + 3600,
        groups: [perfGroup('real'), perfGroup('pg-other-glm')],
      },
    })
    return render(
      <QueryClientProvider client={client}>
        <ModelDetailsPerformance model={model} usableGroup={usableGroup} />
      </QueryClientProvider>
    )
  }

  it('lists only usable groups', () => {
    renderPerformance(retailViewer)
    expect(screen.getAllByText('real').length).toBeGreaterThan(0)
    expect(screen.queryByText('pg-other-glm')).not.toBeInTheDocument()
  })

  it('shows the no-data state when no usable group has data', () => {
    renderPerformance({ 'pg-real-glm': { desc: '', ratio: 1 } })
    expect(
      screen.getByText('Performance data is not yet available for this model.')
    ).toBeInTheDocument()
  })

  it('lists every group without usable groups', () => {
    renderPerformance()
    expect(screen.getAllByText('real').length).toBeGreaterThan(0)
    expect(screen.getAllByText('pg-other-glm').length).toBeGreaterThan(0)
  })
})
