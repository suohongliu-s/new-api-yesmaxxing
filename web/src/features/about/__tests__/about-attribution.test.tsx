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
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

import { SOURCE_CODE_URL } from '@/components/layout/components/project-attribution-notice'
import { api } from '@/lib/api'

import { About } from '..'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

function renderAbout(aboutContent: string) {
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/about') {
      return { data: { success: true, data: aboutContent } }
    }
    return { data: { success: true, data: url === '/api/status' ? {} : '' } }
  })
  const root = createRootRoute()
  const about = createRoute({
    getParentRoute: () => root,
    path: '/about',
    component: About,
  })
  const router = createRouter({
    routeTree: root.addChildren([about]),
    history: createMemoryHistory({ initialEntries: ['/about'] }),
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

it('shows the attribution footer line under custom About content', async () => {
  renderAbout('# About us')

  expect(
    await screen.findByRole('heading', { name: 'About us' })
  ).toBeInTheDocument()
  const newApi = screen.getByRole('link', { name: 'New API' })
  expect(newApi).toHaveAttribute(
    'href',
    'https://github.com/QuantumNous/new-api'
  )
  expect(screen.getByRole('link', { name: 'Source code' })).toHaveAttribute(
    'href',
    SOURCE_CODE_URL
  )
  expect(newApi.closest('footer')).toBeInTheDocument()
})
