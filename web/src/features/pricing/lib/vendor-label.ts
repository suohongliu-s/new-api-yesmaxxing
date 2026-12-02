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
/**
 * Vendor names follow the interface language on customer pages. Vendors are
 * stored under one name (often Chinese); the stored name stays the filter
 * value, URL parameter and admin value, only the label is translated.
 */
type Translate = (key: string) => string

/** Stored vendor name to its translation key; the en locale holds the English name. */
export const VENDOR_LABEL_KEYS: Readonly<Record<string, string>> = {
  智谱: 'Vendor name: Zhipu AI',
  阿里巴巴: 'Vendor name: Alibaba',
  字节跳动: 'Vendor name: ByteDance',
  快手: 'Vendor name: Kuaishou',
  百度: 'Vendor name: Baidu',
  腾讯: 'Vendor name: Tencent',
  讯飞: 'Vendor name: iFlytek',
  零一万物: 'Vendor name: 01.AI',
  即梦: 'Vendor name: Jimeng',
}

/** The vendor name to show in the current language; unknown names pass through. */
export function vendorDisplayName(
  name: string | null | undefined,
  t: Translate
): string {
  if (!name) return ''
  const key = VENDOR_LABEL_KEYS[name.trim()]
  if (!key) return name
  const label = t(key)
  return label && label !== key ? label : name
}

/** Text a search should match: the stored name and its shown label. */
export function vendorSearchText(
  name: string | null | undefined,
  t: Translate
): string {
  if (!name) return ''
  const label = vendorDisplayName(name, t)
  return label === name ? name : `${name} ${label}`
}
