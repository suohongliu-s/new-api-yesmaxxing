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

import {
  ProjectAttributionNotice,
  SOURCE_CODE_URL,
} from '@/components/layout/components/project-attribution-notice'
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

function renderSignInLayout(showAttribution = true) {
  const root = createRootRoute()
  const signIn = createRoute({
    getParentRoute: () => root,
    path: '/sign-in',
    component: () => (
      <AuthLayout showAttribution={showAttribution}>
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

it('shows the attribution sentence intact with New API linking to the project', async () => {
  renderSignInLayout()

  const link = await screen.findByRole('link', { name: 'New API' })
  expect(link).toHaveAttribute('href', 'https://github.com/QuantumNous/new-api')
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveClass('underline')
  const sentence = link.closest('[data-slot=project-attribution-notice]')
  expect(sentence).toHaveTextContent(
    /^Frontend design and development by New API contributors\.$/
  )
  expect(sentence).toBeVisible()
  expect(link.closest('p')).not.toHaveTextContent('https://')
})

it('offers the source code of this modified version next to the notice', async () => {
  renderSignInLayout()

  const source = await screen.findByRole('link', { name: 'Source code' })
  expect(source).toHaveAttribute('href', SOURCE_CODE_URL)
  expect(source).toHaveAttribute('target', '_blank')
  expect(source.closest('p')).toHaveTextContent(
    /^Frontend design and development by New API contributors\. · Source code$/
  )
})

it('hides the source code link when no repository is configured', () => {
  render(<ProjectAttributionNotice sourceCodeUrl='' />)

  expect(screen.getByRole('link', { name: 'New API' })).toBeVisible()
  expect(
    screen.queryByRole('link', { name: 'Source code' })
  ).not.toBeInTheDocument()
})

it('leaves the attribution off auth screens that do not ask for it', async () => {
  renderSignInLayout(false)

  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeVisible()
  expect(
    screen.queryByRole('link', { name: 'New API' })
  ).not.toBeInTheDocument()
})
