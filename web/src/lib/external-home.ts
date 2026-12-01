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
import { isHttpUrl } from '@/lib/content-format'

/**
 * External home page (fork addition).
 *
 * When the admin sets the `HomePageContent` option to an absolute http(s)
 * URL, the site's home page lives elsewhere: brand/logo links point at that
 * URL and the `/` route redirects to it instead of rendering an iframe.
 * Empty, HTML or Markdown content keeps upstream behaviour.
 */

/** Same localStorage key the home page hook uses to cache the content. */
export const HOME_PAGE_CONTENT_STORAGE_KEY = 'home_page_content'

/** Return the external home URL for a `HomePageContent` value, else null. */
export function getExternalHomeUrl(
  content: string | null | undefined
): string | null {
  const value = (content ?? '').trim()
  if (!value || !isHttpUrl(value)) return null
  return value
}

/** Read the cached `HomePageContent` and return its external URL, if any. */
export function readCachedExternalHomeUrl(): string | null {
  try {
    return getExternalHomeUrl(
      window.localStorage.getItem(HOME_PAGE_CONTENT_STORAGE_KEY)
    )
  } catch {
    return null
  }
}

/** Keep the cache in the same shape the home page hook writes it. */
export function writeCachedHomePageContent(content: string): void {
  try {
    if (content) {
      window.localStorage.setItem(HOME_PAGE_CONTENT_STORAGE_KEY, content)
    } else {
      window.localStorage.removeItem(HOME_PAGE_CONTENT_STORAGE_KEY)
    }
  } catch {
    // Storage may be unavailable (private mode); the network value still wins.
  }
}
