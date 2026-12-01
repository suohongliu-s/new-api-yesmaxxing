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
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { api } from '@/lib/api'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import { OverviewDashboard } from '../overview-dashboard'

vi.mock('@/lib/copy-to-clipboard', () => ({
  copyToClipboard: vi.fn(async () => true),
}))

const storageKey = 'dashboard_overview_setup_guide_expanded'
const maskedKey = 'abcd1234efgh5678'
const realKey = 'realsecretvalue0000'
let client: QueryClient
let keyLookupError: Error | null
let apiKeys: Array<Record<string, unknown>>
let userModels: string[]
let extraStatus: Record<string, unknown>

// The API info panel's scroll area calls getAnimations, which jsdom lacks.
const getAnimationsDescriptor = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'getAnimations'
)

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
})

afterAll(() => {
  if (getAnimationsDescriptor) {
    Object.defineProperty(
      HTMLElement.prototype,
      'getAnimations',
      getAnimationsDescriptor
    )
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
  }
})

beforeEach(() => {
  window.localStorage.clear()
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  useAuthStore.getState().auth.setUser({
    id: 1,
    username: 'dashboard-user',
    role: 1,
    quota: 1000000,
    used_quota: 1000,
    request_count: 1,
  })
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  keyLookupError = null
  apiKeys = [{ id: 1, name: 'App key', key: maskedKey, status: 1 }]
  userModels = ['claude-haiku-4-5', 'claude-sonnet-5-5', 'gemini-x']
  extraStatus = {}
  vi.mocked(copyToClipboard).mockClear()
  vi.spyOn(api, 'post').mockImplementation(async (url) => {
    if (url === '/api/token/1/key') {
      return { data: { success: true, data: { key: realKey } } }
    }
    throw new Error(`Unexpected dashboard request: ${url}`)
  })
  vi.spyOn(api, 'get').mockImplementation(async (url) => {
    switch (url) {
      case '/api/token/?p=1&size=10':
        if (keyLookupError) throw keyLookupError
        return {
          data: {
            success: true,
            data: { items: apiKeys },
          },
        }
      case '/api/status':
        return {
          data: {
            data: {
              api_info_enabled: false,
              announcements_enabled: false,
              faq_enabled: false,
              uptime_kuma_enabled: false,
              ...extraStatus,
            },
          },
        }
      case '/api/user/models':
        return { data: { success: true, data: userModels } }
      case '/api/data/self':
        return { data: { success: true, data: [] } }
      default:
        throw new Error(`Unexpected dashboard request: ${url}`)
    }
  })
})

afterEach(() => {
  cleanup()
  client.clear()
  useAuthStore.setState(useAuthStore.getInitialState(), true)
  useSystemConfigStore.setState(useSystemConfigStore.getInitialState(), true)
  window.localStorage.clear()
})

async function renderOverview() {
  const router = createRouter({
    routeTree: createRootRoute({ component: OverviewDashboard }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await router.load()
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

describe('overview setup guide', () => {
  it('shows usage first and only a header entry when setup is complete', async () => {
    await renderOverview()

    const toggle = await screen.findByRole('button', { name: 'Setup guide' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(
      screen.getAllByRole('heading').map((heading) => heading.textContent)
    ).toEqual(['Overview', 'Usage at a glance'])
    expect(screen.queryByText('Setup guide complete')).not.toBeInTheDocument()
    expect(screen.queryByText('Setup progress: 3/3')).not.toBeInTheDocument()
    for (const name of [
      'API Keys',
      'Channels',
      'Usage Logs',
      'Model Square',
      'Docs',
    ]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    const panel = document.getElementById(
      toggle.getAttribute('aria-controls') ?? ''
    )
    expect(panel).toBeInTheDocument()
    expect(panel).not.toBeVisible()
  })

  it('toggles the completed guide with the keyboard and restores focus after hiding it', async () => {
    const user = userEvent.setup()
    await renderOverview()
    const toggle = await screen.findByRole('button', { name: 'Setup guide' })

    await user.tab()
    expect(toggle).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(
      document.getElementById(toggle.getAttribute('aria-controls') ?? '')
    ).toBeVisible()
    expect(
      screen.getByRole('heading', {
        name: 'From key to first response in three steps',
      })
    ).toBeVisible()
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^API Keys/ })).toBeVisible()
    )

    await user.keyboard(' ')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
    await user.click(toggle)
    await user.click(screen.getByRole('button', { name: 'Hide setup guide' }))
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveFocus()
  })

  it('restores the completed guide preference after remounting', async () => {
    const user = userEvent.setup()
    const first = await renderOverview()
    await user.click(await screen.findByRole('button', { name: 'Setup guide' }))
    first.unmount()

    const second = await renderOverview()
    expect(
      await screen.findByRole('button', { name: 'Setup guide' })
    ).toHaveAttribute('aria-expanded', 'true')
    await user.click(screen.getByRole('button', { name: 'Hide setup guide' }))
    second.unmount()

    await renderOverview()
    expect(
      await screen.findByRole('button', { name: 'Setup guide' })
    ).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Setup guide complete')).not.toBeInTheDocument()
  })

  it('keeps the existing progress banner when an incomplete guide is manually collapsed', async () => {
    const user = userEvent.setup()
    useAuthStore
      .getState()
      .auth.setUser({ id: 1, username: 'new-user', role: 1 })
    await renderOverview()

    await user.click(
      await screen.findByRole('button', { name: 'Hide setup guide' })
    )
    expect(screen.getByText('Setup progress: 1/3')).toBeVisible()
    expect(
      screen.getByText('Setup guide is collapsed. Expand it anytime.')
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'API Keys' })).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Setup guide' })
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show setup guide' }))
    expect(
      screen.getByRole('button', { name: 'Hide setup guide' })
    ).toBeVisible()
  })

  it('removes the collapsed progress banner when the remaining setup step completes', async () => {
    useAuthStore.getState().auth.setUser({
      id: 1,
      username: 'dashboard-user',
      role: 1,
      quota: 1000000,
    })
    window.localStorage.setItem(storageKey, 'collapsed')
    await renderOverview()
    expect(await screen.findByText('Setup progress: 2/3')).toBeVisible()

    act(() => {
      useAuthStore.getState().auth.setUser({
        id: 1,
        username: 'dashboard-user',
        role: 1,
        quota: 1000000,
        request_count: 1,
      })
    })
    expect(
      await screen.findByRole('button', { name: 'Setup guide' })
    ).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/Setup progress:/)).not.toBeInTheDocument()
  })

  it('does not show a completed setup entry when the key lookup fails', async () => {
    keyLookupError = new Error('Key lookup unavailable')
    await renderOverview()

    expect(
      await screen.findByRole('button', { name: 'Hide setup guide' })
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Setup guide' })
    ).not.toBeInTheDocument()
  })
})

function setNewUser() {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'new-user', role: 1 })
}

function getPreviewText() {
  return [...document.querySelectorAll('code')]
    .map((line) => line.textContent)
    .join('\n')
}

function getStatusRow(label: string) {
  const row = screen.getByText(label, { selector: 'span' }).closest('div')
  if (!row) throw new Error(`Missing status row: ${label}`)
  return row
}

async function waitForModel(model: string) {
  await waitFor(() =>
    expect(getStatusRow('Model')).toHaveTextContent(`Model${model}`)
  )
}

describe('overview setup guide content', () => {
  it('shows the quick start copy, shortcuts and the three status rows', async () => {
    setNewUser()
    await renderOverview()

    expect(
      await screen.findByRole('heading', {
        name: 'From key to first response in three steps',
      })
    ).toBeVisible()
    expect(
      screen.getByText(
        'Your SDKs and tools work as they are. Change the base URL and use your key.'
      )
    ).toBeVisible()
    for (const text of [
      'Create a key for your app or tool',
      'Top up your balance to start sending requests',
      'Try the Playground, or copy the request on this page',
      'Shortcuts',
      'Where things are',
      'Create and manage your keys',
      'Every request and what it cost',
      'Models you can call and their prices',
    ]) {
      expect(screen.getByText(text)).toBeVisible()
    }
    expect(
      screen.getByRole('button', { name: /^Model Square/ })
    ).toHaveAttribute('href', '/pricing')
    expect(
      screen.queryByRole('button', { name: /^Channels/ })
    ).not.toBeInTheDocument()

    await waitForModel('claude-sonnet-5-5')
    const baseRow = getStatusRow('Base URL')
    expect(baseRow).toHaveTextContent(`Base URL${window.location.origin}`)
    expect(
      screen.getByTitle(window.location.origin, { exact: true })
    ).toHaveClass('min-w-0', 'truncate')
    await waitFor(() =>
      expect(getStatusRow('API key')).toHaveTextContent('API keyApp key')
    )
    expect(
      screen.queryByText(/Route active|Auth configured|Model selected/)
    ).not.toBeInTheDocument()
  })

  it('previews a Messages request with the masked key and copies the real one', async () => {
    const user = userEvent.setup()
    setNewUser()
    await renderOverview()
    await waitForModel('claude-sonnet-5-5')

    const origin = window.location.origin
    const masked = 'sk-abcd...5678'
    expect(getPreviewText()).toBe(
      [
        `curl ${origin}/v1/messages \\`,
        `  -H "Authorization: Bearer ${masked}" \\`,
        '  -H "anthropic-version: 2023-06-01" \\',
        '  -H "content-type: application/json" \\',
        "  -d '{",
        '    "model": "claude-sonnet-5-5",',
        '    "max_tokens": 1024,',
        '    "messages": [{"role": "user", "content": "Hello"}]',
        "  }'",
      ].join('\n')
    )
    expect(getPreviewText()).not.toContain(realKey)

    await user.click(
      await screen.findByRole('button', { name: 'Copy ready-to-run curl' })
    )
    await waitFor(() => expect(copyToClipboard).toHaveBeenCalledTimes(1))
    const copied = vi.mocked(copyToClipboard).mock.calls[0][0]
    expect(copied).toContain(`curl ${origin}/v1/messages \\`)
    expect(copied).toContain(`-H "Authorization: Bearer sk-${realKey}"`)
    expect(copied).not.toContain(masked)
    expect(getPreviewText()).not.toContain(realKey)
  })

  it('falls back to another Claude model, then to a Chat Completions request', async () => {
    userModels = ['gemini-x', 'claude-haiku-4-5']
    setNewUser()
    const first = await renderOverview()
    await waitForModel('claude-haiku-4-5')
    expect(getPreviewText()).toContain('/v1/messages')
    first.unmount()
    client.clear()

    userModels = ['gemini-x', 'gpt-x']
    await renderOverview()
    await waitForModel('gemini-x')
    const preview = getPreviewText()
    expect(preview).toContain(
      `curl ${window.location.origin}/v1/chat/completions`
    )
    expect(preview).toContain('"model": "gemini-x",')
    expect(preview).not.toContain('anthropic-version')
    expect(preview).not.toContain('max_tokens')
  })

  it('uses the preferred model when the user has no models', async () => {
    userModels = []
    setNewUser()
    await renderOverview()
    await waitForModel('claude-sonnet-5-5')
    expect(getPreviewText()).toContain('"model": "claude-sonnet-5-5",')
  })

  it('derives the base URL from the configured API address', async () => {
    extraStatus = {
      api_info_enabled: true,
      api_info: [
        {
          url: 'https://api.example.test/v1/chat/completions/',
          route: 'main',
          description: 'Main',
          color: 'grey',
        },
      ],
    }
    setNewUser()
    await renderOverview()

    await waitFor(() =>
      expect(getStatusRow('Base URL')).toHaveTextContent(
        'Base URLhttps://api.example.test'
      )
    )
    expect(getStatusRow('Base URL')).not.toHaveTextContent('/v1')
    expect(getPreviewText()).toContain(
      'curl https://api.example.test/v1/messages \\'
    )
  })

  it('asks for a key when the user has none', async () => {
    apiKeys = []
    setNewUser()
    await renderOverview()

    expect(
      await screen.findByText(
        'Create an API key to copy a ready-to-run request'
      )
    ).toBeVisible()
    await waitFor(() =>
      expect(getStatusRow('API key')).toHaveTextContent(
        'API keyNot created yet'
      )
    )
    expect(getPreviewText()).toContain('Bearer sk-...')
    expect(
      screen.queryByRole('button', { name: 'Copy ready-to-run curl' })
    ).not.toBeInTheDocument()
  })

  it('shows the Docs shortcut only when a docs link is configured', async () => {
    const user = userEvent.setup()
    setNewUser()
    const first = await renderOverview()
    await screen.findByText('Where things are')
    await waitForModel('claude-sonnet-5-5')
    expect(
      screen.queryByRole('button', { name: /^Docs/ })
    ).not.toBeInTheDocument()
    first.unmount()
    client.clear()

    extraStatus = { docs_link: 'https://docs.example.test/quick-start' }
    await renderOverview()
    const docs = await screen.findByRole('button', { name: /^Docs/ })
    expect(docs.tagName).toBe('A')
    expect(docs).toHaveAttribute(
      'href',
      'https://docs.example.test/quick-start'
    )
    expect(docs).toHaveAttribute('target', '_blank')
    expect(docs).toHaveAttribute('rel', 'noopener noreferrer')
    expect(
      screen.getByText('Python, TypeScript and Claude Code examples')
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Hide setup guide' }))
    const compactDocs = screen.getByRole('button', { name: 'Docs' })
    expect(compactDocs).toHaveAttribute(
      'href',
      'https://docs.example.test/quick-start'
    )
    expect(compactDocs).toHaveAttribute('target', '_blank')
    expect(compactDocs).toHaveAttribute('rel', 'noopener noreferrer')
  })
})
