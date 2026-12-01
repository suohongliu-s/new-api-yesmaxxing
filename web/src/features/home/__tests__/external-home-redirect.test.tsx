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
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { HOME_PAGE_CONTENT_STORAGE_KEY } from '@/lib/external-home'

import { Home } from '..'

const replace = vi.fn()
const realLocation = window.location

function mockApi(homeContent: string | Promise<never>) {
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/home_page_content') {
      if (typeof homeContent !== 'string') return homeContent
      return { data: { success: true, data: homeContent } }
    }
    // Other public endpoints (status, notice): empty but well-formed.
    return { data: { success: true, data: url === '/api/status' ? {} : '' } }
  })
}

function renderHomeRoute() {
  const root = createRootRoute()
  const index = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: Home,
  })
  const router = createRouter({
    routeTree: root.addChildren([index]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const { container } = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return container
}

beforeEach(() => {
  // jsdom cannot navigate; stand in for the browser's Location boundary.
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...realLocation, replace },
  })
})

afterEach(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: realLocation,
  })
  replace.mockReset()
  vi.restoreAllMocks()
  localStorage.clear()
})

it('redirects / to the external home without rendering an iframe', async () => {
  mockApi('http://localhost:3100/')
  const container = renderHomeRoute()

  await waitFor(() =>
    expect(replace).toHaveBeenCalledWith('http://localhost:3100/')
  )
  expect(replace).toHaveBeenCalledTimes(1)
  expect(container.querySelector('iframe')).toBeNull()
  expect(screen.getByRole('status')).toBeInTheDocument()
})

it('keeps a neutral loading state while a cached external home is revalidated', async () => {
  localStorage.setItem(HOME_PAGE_CONTENT_STORAGE_KEY, 'https://example.com/')
  mockApi(new Promise<never>(() => undefined))
  const container = renderHomeRoute()

  expect(await screen.findByRole('status')).toBeInTheDocument()
  expect(container.querySelector('header')).toBeNull()
  expect(replace).not.toHaveBeenCalled()
})

it('renders the upstream home page when home content is Markdown', async () => {
  mockApi('# Custom welcome')
  renderHomeRoute()

  expect(
    await screen.findByRole('heading', { name: 'Custom welcome' })
  ).toBeInTheDocument()
  expect(replace).not.toHaveBeenCalled()
})
