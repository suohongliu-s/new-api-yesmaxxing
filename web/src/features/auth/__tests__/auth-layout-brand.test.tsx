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
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { AuthLayout } from '../auth-layout'

beforeEach(() => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: 'https://example.com/' },
  })
  useSystemConfigStore.getState().setLoading(false)
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

function renderSignInLayout() {
  const root = createRootRoute()
  const signIn = createRoute({
    getParentRoute: () => root,
    path: '/sign-in',
    component: () => (
      <AuthLayout>
        <h2>Sign in</h2>
      </AuthLayout>
    ),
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

it('shows the brand logo whole at 32px instead of cropping it into a circle', async () => {
  renderSignInLayout()

  const logo = await screen.findByRole('img', { name: 'Logo' })
  expect(logo).toHaveClass('object-contain')
  expect(logo).not.toHaveClass('rounded-full')
  expect(logo).not.toHaveClass('object-cover')
  expect(logo.parentElement).toHaveClass('size-[32px]')
})

it('shows the New API attribution notice and project link on the sign-in page', async () => {
  renderSignInLayout()

  expect(
    await screen.findByText(
      /Frontend design and development by New API contributors\./
    )
  ).toBeVisible()
  expect(
    screen.getByRole('link', { name: 'https://github.com/QuantumNous/new-api' })
  ).toHaveAttribute('href', 'https://github.com/QuantumNous/new-api')
})
