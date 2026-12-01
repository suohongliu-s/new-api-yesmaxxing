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
import { afterEach, describe, expect, it } from 'vitest'

import {
  HOME_PAGE_CONTENT_STORAGE_KEY,
  getExternalHomeUrl,
  readCachedExternalHomeUrl,
  writeCachedHomePageContent,
} from '@/lib/external-home'

afterEach(() => {
  localStorage.clear()
})

describe('getExternalHomeUrl', () => {
  it('returns absolute http and https URLs as the external home', () => {
    expect(getExternalHomeUrl('https://example.com/')).toBe(
      'https://example.com/'
    )
    expect(getExternalHomeUrl('http://localhost:3100/')).toBe(
      'http://localhost:3100/'
    )
  })

  it('trims surrounding whitespace from a URL value', () => {
    expect(getExternalHomeUrl('  https://example.com/  \n')).toBe(
      'https://example.com/'
    )
  })

  it('returns null for empty, HTML and Markdown content', () => {
    expect(getExternalHomeUrl('')).toBeNull()
    expect(getExternalHomeUrl(null)).toBeNull()
    expect(getExternalHomeUrl(undefined)).toBeNull()
    expect(getExternalHomeUrl('<div>Welcome</div>')).toBeNull()
    expect(
      getExternalHomeUrl('# Welcome\n\nSee https://example.com')
    ).toBeNull()
  })

  it('returns null for relative paths and non-http schemes', () => {
    expect(getExternalHomeUrl('/dashboard')).toBeNull()
    expect(getExternalHomeUrl('javascript:alert(1)')).toBeNull()
    expect(getExternalHomeUrl('ftp://example.com/')).toBeNull()
  })
})

describe('home page content cache', () => {
  it('reads the external URL from the cache the home page hook writes', () => {
    localStorage.setItem(HOME_PAGE_CONTENT_STORAGE_KEY, 'https://example.com/')
    expect(readCachedExternalHomeUrl()).toBe('https://example.com/')
  })

  it('reads null when the cached content is HTML or missing', () => {
    expect(readCachedExternalHomeUrl()).toBeNull()
    localStorage.setItem(HOME_PAGE_CONTENT_STORAGE_KEY, '<p>hi</p>')
    expect(readCachedExternalHomeUrl()).toBeNull()
  })

  it('removes the cache entry when the server content is empty', () => {
    writeCachedHomePageContent('https://example.com/')
    expect(localStorage.getItem(HOME_PAGE_CONTENT_STORAGE_KEY)).toBe(
      'https://example.com/'
    )
    writeCachedHomePageContent('')
    expect(localStorage.getItem(HOME_PAGE_CONTENT_STORAGE_KEY)).toBeNull()
  })
})
