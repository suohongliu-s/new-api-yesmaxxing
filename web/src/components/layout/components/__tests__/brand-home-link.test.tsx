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
import { afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { HOME_PAGE_CONTENT_STORAGE_KEY } from '@/lib/external-home'

import { BrandHomeLink } from '../brand-home-link'

function mockHomeContent(content: string | Promise<never>) {
  vi.spyOn(api, 'get').mockImplementation(async () => {
    if (typeof content !== 'string') return content
    return { data: { success: true, data: content } }
  })
}

function renderBrandLink() {
  const root = createRootRoute()
  const signIn = createRoute({
    getParentRoute: () => root,
    path: '/sign-in',
    component: () => <BrandHomeLink>YesMaxxing</BrandHomeLink>,
  })
  const router = createRouter({
    routeTree: root.addChildren([signIn]),
    history: createMemoryHistory({ initialEntries: ['/sign-in'] }),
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

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

it('points the brand link at the external home when home content is a URL', async () => {
  mockHomeContent('http://localhost:3100/')
  renderBrandLink()

  await waitFor(() =>
    expect(screen.getByRole('link', { name: 'YesMaxxing' })).toHaveAttribute(
      'href',
      'http://localhost:3100/'
    )
  )
})

it('keeps the in-app root link when home content is HTML', async () => {
  mockHomeContent('<h1>Welcome</h1>')
  renderBrandLink()

  const link = await screen.findByRole('link', { name: 'YesMaxxing' })
  await waitFor(() => expect(api.get).toHaveBeenCalled())
  expect(link).toHaveAttribute('href', '/')
})

it('uses the cached external URL before the server answers', async () => {
  localStorage.setItem(HOME_PAGE_CONTENT_STORAGE_KEY, 'https://example.com/')
  mockHomeContent(new Promise<never>(() => undefined))
  renderBrandLink()

  expect(
    await screen.findByRole('link', { name: 'YesMaxxing' })
  ).toHaveAttribute('href', 'https://example.com/')
})
