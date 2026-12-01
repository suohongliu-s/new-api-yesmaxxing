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
import { useQuery } from '@tanstack/react-query'

import { getHomePageContent } from '@/features/home/api'
import {
  getExternalHomeUrl,
  readCachedExternalHomeUrl,
  writeCachedHomePageContent,
} from '@/lib/external-home'

export const HOME_PAGE_CONTENT_QUERY_KEY = ['home-page-content'] as const

export type ExternalHomeState = {
  /** Best known external home URL: the server's answer, else the cache. */
  url: string | null
  /**
   * 'external': the server (or, if it is unreachable, the cache) says the
   * home page lives at `url`; 'internal': render upstream's home page;
   * 'pending': no answer from the server yet.
   */
  status: 'external' | 'internal' | 'pending'
}

/**
 * External home page configured through `HomePageContent` (fork addition).
 *
 * The first render already uses the localStorage cache that the home page
 * hook maintains, so brand links point at the external URL from first paint
 * for returning visitors; the network answer then refreshes the cache.
 */
export function useExternalHome(): ExternalHomeState {
  const cachedUrl = readCachedExternalHomeUrl()
  const query = useQuery({
    queryKey: HOME_PAGE_CONTENT_QUERY_KEY,
    queryFn: async () => {
      const response = await getHomePageContent()
      const content = response.success ? (response.data ?? '') : ''
      writeCachedHomePageContent(content)
      return content
    },
    staleTime: 5 * 60 * 1000,
    retry: 1,
    meta: { errorToast: false },
  })

  if (query.isSuccess) {
    const url = getExternalHomeUrl(query.data)
    return { url, status: url ? 'external' : 'internal' }
  }
  if (query.isError) {
    return {
      url: cachedUrl,
      status: cachedUrl ? 'external' : 'internal',
    }
  }
  return { url: cachedUrl, status: 'pending' }
}
