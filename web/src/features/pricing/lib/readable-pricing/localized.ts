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
import i18next from 'i18next'

import { INTERFACE_LANGUAGE_OPTIONS } from '@/i18n/languages'

// Usage-schema labels are LocalizedText maps keyed by BCP-47 tags; the
// interface codes zhCN / zhTW resolve through zh-CN / zh-TW.
const TAGS: Record<string, string> = { zhCN: 'zh-CN', zhTW: 'zh-TW' }

function interpolate(key: string, options: Record<string, unknown>): string {
  return key.replaceAll(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) =>
    Object.hasOwn(options, name) ? String(options[name]) : match
  )
}

/**
 * A LocalizedText map for a translation key in every interface language, so
 * labels built outside React (synthesized usage schemas) still follow the
 * language the viewer picks later. The key is the English text, as elsewhere.
 */
export function localized(
  key: string,
  options: Record<string, unknown> = {}
): Record<string, string> {
  const result: Record<string, string> = {}
  for (const { code } of INTERFACE_LANGUAGE_OPTIONS) {
    const text = i18next.isInitialized
      ? i18next.t(key, {
          ...options,
          lng: code,
          interpolation: { escapeValue: false },
        })
      : interpolate(key, options)
    result[TAGS[code] ?? code] =
      typeof text === 'string' && text ? text : interpolate(key, options)
  }
  return result
}
