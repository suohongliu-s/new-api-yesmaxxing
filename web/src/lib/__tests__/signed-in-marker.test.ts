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
import { afterEach, describe, expect, test } from 'vitest'

import { readCookie } from '../session-hint'
import {
  SIGNED_IN_MARKER_COOKIE_NAME,
  buildSignedInMarkerCookies,
  clearSignedIn,
  markSignedIn,
  signedInMarkerDomain,
} from '../signed-in-marker'

describe('signedInMarkerDomain', () => {
  test.each([
    ['localhost', null],
    ['LOCALHOST', null],
    ['127.0.0.1', null],
    ['10.0.0.12', null],
    ['[::1]', null],
    ['::1', null],
    ['[2001:db8::1]', null],
    ['example.com', null],
    ['intranet', null],
    ['console.example.com', 'example.com'],
    ['Console.Example.COM', 'example.com'],
    ['console.example.com.', 'example.com'],
    ['a.b.example.com', 'b.example.com'],
    ['console.example.co.uk', 'example.co.uk'],
  ])('%s -> %s', (hostname, expected) => {
    expect(signedInMarkerDomain(hostname)).toBe(expected)
  })
})

describe('buildSignedInMarkerCookies', () => {
  test('https subdomain: set uses parent Domain and Secure', () => {
    expect(
      buildSignedInMarkerCookies('console.example.com', 'https:', 'set')
    ).toEqual([
      'console_signed_in=1; Path=/; Max-Age=2592000; SameSite=Lax; Domain=example.com; Secure',
    ])
  })

  test('https subdomain: clear removes the parent-domain and host-only variants', () => {
    expect(
      buildSignedInMarkerCookies('console.example.com', 'https:', 'clear')
    ).toEqual([
      'console_signed_in=; Path=/; Max-Age=0; SameSite=Lax; Domain=example.com; Secure',
      'console_signed_in=; Path=/; Max-Age=0; SameSite=Lax; Secure',
    ])
  })

  test('http localhost: host-only, not Secure', () => {
    expect(buildSignedInMarkerCookies('localhost', 'http:', 'set')).toEqual([
      'console_signed_in=1; Path=/; Max-Age=2592000; SameSite=Lax',
    ])
    expect(buildSignedInMarkerCookies('localhost', 'http:', 'clear')).toEqual([
      'console_signed_in=; Path=/; Max-Age=0; SameSite=Lax',
    ])
  })

  test('http subdomain keeps Domain but omits Secure', () => {
    expect(
      buildSignedInMarkerCookies('console.example.com', 'http:', 'set')
    ).toEqual([
      'console_signed_in=1; Path=/; Max-Age=2592000; SameSite=Lax; Domain=example.com',
    ])
  })
})

describe('markSignedIn / clearSignedIn in the browser', () => {
  afterEach(() => {
    clearSignedIn()
  })

  test('writes and removes the marker on the current page', () => {
    expect(readCookie(document.cookie, SIGNED_IN_MARKER_COOKIE_NAME)).toBeNull()
    markSignedIn()
    expect(readCookie(document.cookie, SIGNED_IN_MARKER_COOKIE_NAME)).toBe('1')
    clearSignedIn()
    expect(readCookie(document.cookie, SIGNED_IN_MARKER_COOKIE_NAME)).toBeNull()
  })
})
