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
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import {
  bootstrapAuthentication,
  clearAuthentication,
  createRefreshRunner,
} from '@/lib/auth-session'
import { readCookie, SESSION_HINT_COOKIE_NAME } from '@/lib/session-hint'
import {
  SIGNED_IN_MARKER_COOKIE_NAME,
  clearSignedIn,
  markSignedIn,
} from '@/lib/signed-in-marker'
import { useAuthStore, type AuthBundle } from '@/stores/auth-store'

const bundle: AuthBundle = {
  access_token: 'access-token',
  token_type: 'Bearer',
  access_expires_at: Math.floor(Date.now() / 1000) + 600,
  user: { id: 7, username: 'test-user', role: 1 },
  session: {
    sid: 'session-a',
    current: true,
    login_method: 'password',
    ip: '127.0.0.1',
    user_agent: 'test',
    created_at: 100,
    last_active_at: 100,
    expires_at: 1000,
  },
}

function marker(): string | null {
  return readCookie(document.cookie, SIGNED_IN_MARKER_COOKIE_NAME)
}

beforeEach(() => {
  clearSignedIn()
})

afterEach(() => {
  useAuthStore.getState().auth.reset('idle')
  clearSignedIn()
  document.cookie = `${SESSION_HINT_COOKIE_NAME}=; Path=/; Max-Age=0`
})

describe('auth store keeps the signed-in marker in step', () => {
  test('setBundle (login, OAuth, refresh on load) sets the marker', () => {
    useAuthStore.getState().auth.setBundle(bundle)
    expect(marker()).toBe('1')
  })

  test('setUser(user) sets and setUser(null) clears', () => {
    useAuthStore.getState().auth.setUser(bundle.user)
    expect(marker()).toBe('1')
    useAuthStore.getState().auth.setUser(null)
    expect(marker()).toBeNull()
  })

  test('reset to a settled state clears the marker', () => {
    useAuthStore.getState().auth.setBundle(bundle)
    useAuthStore.getState().auth.reset()
    expect(marker()).toBeNull()

    useAuthStore.getState().auth.setBundle(bundle)
    clearAuthentication(false)
    expect(marker()).toBeNull()
  })

  test("reset('idle') mid-refresh leaves the marker alone", () => {
    markSignedIn()
    useAuthStore.getState().auth.reset('idle')
    expect(marker()).toBe('1')
  })

  test('a signed-out visitor without a session hint does not get the marker', async () => {
    expect(await bootstrapAuthentication()).toEqual({ kind: 'anonymous' })
    expect(marker()).toBeNull()
  })

  test('reload of a signed-in user: refresh success refreshes the marker', async () => {
    markSignedIn()
    const outcome = await createRefreshRunner({
      request: async () => ({
        status: 200,
        data: { success: true, data: bundle },
      }),
      getExpectedSID: () => undefined,
      parseBundle: (value) => value as AuthBundle,
      acceptBundle: (value) => useAuthStore.getState().auth.setBundle(value),
      clear: (_sync, state) => useAuthStore.getState().auth.reset(state),
      markTransient: () =>
        useAuthStore.getState().auth.setBootstrapState('idle'),
      wait: async () => undefined,
    })()
    expect(outcome.kind).toBe('authenticated')
    expect(marker()).toBe('1')
  })

  test('a session mismatch retry that then succeeds keeps the marker', async () => {
    markSignedIn()
    const responses = [
      { status: 409, data: { success: false, code: 'AUTH_SESSION_MISMATCH' } },
      { status: 200, data: { success: true, data: bundle } },
    ]
    const outcome = await createRefreshRunner({
      request: async () => responses.shift() ?? { status: 0 },
      getExpectedSID: () => undefined,
      parseBundle: (value) => (value ? (value as AuthBundle) : null),
      acceptBundle: (value) => useAuthStore.getState().auth.setBundle(value),
      clear: (_sync, state) => useAuthStore.getState().auth.reset(state),
      markTransient: () =>
        useAuthStore.getState().auth.setBootstrapState('idle'),
      wait: async () => undefined,
    })()
    expect(outcome.kind).toBe('authenticated')
    expect(marker()).toBe('1')
  })

  test('a 401 on refresh clears the marker', async () => {
    markSignedIn()
    const outcome = await createRefreshRunner({
      request: async () => ({ status: 401, data: { success: false } }),
      getExpectedSID: () => undefined,
      parseBundle: () => null,
      acceptBundle: (value) => useAuthStore.getState().auth.setBundle(value),
      clear: (_sync, state) => useAuthStore.getState().auth.reset(state),
      markTransient: () =>
        useAuthStore.getState().auth.setBootstrapState('idle'),
      wait: async () => undefined,
    })()
    expect(outcome.kind).toBe('anonymous')
    expect(marker()).toBeNull()
  })

  test('a transient refresh failure leaves the marker alone', async () => {
    markSignedIn()
    const outcome = await createRefreshRunner({
      request: async () => ({ status: 503 }),
      getExpectedSID: () => undefined,
      parseBundle: () => null,
      acceptBundle: (value) => useAuthStore.getState().auth.setBundle(value),
      clear: (_sync, state) => useAuthStore.getState().auth.reset(state),
      markTransient: () =>
        useAuthStore.getState().auth.setBootstrapState('idle'),
      wait: async () => undefined,
    })()
    expect(outcome.kind).toBe('transient_error')
    expect(marker()).toBe('1')
  })
})
