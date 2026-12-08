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
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import fr from '@/i18n/locales/fr.json'
import ja from '@/i18n/locales/ja.json'
import ru from '@/i18n/locales/ru.json'
import viLocale from '@/i18n/locales/vi.json'
import zhTW from '@/i18n/locales/zh-TW.json'
import zhCN from '@/i18n/locales/zh.json'

import { PricingSidebar } from '../components/pricing-sidebar'
import { filterBySearch, filterByVendor } from '../lib/filters'
import {
  VENDOR_LABEL_KEYS,
  vendorDisplayName,
  vendorSearchText,
} from '../lib/vendor-label'
import type { PricingModel } from '../types'

const i18n = i18next.createInstance()
beforeAll(async () => {
  await i18n.init({
    resources: { en, fr, ja, ru, vi: viLocale, zhCN, zhTW },
    fallbackLng: 'en',
    nsSeparator: false,
    interpolation: { escapeValue: false },
  })
})
const tIn = (lng: string) => (key: string) => i18n.t(key, { lng })

const ENGLISH: Record<string, string> = {
  智谱: 'Zhipu AI',
  阿里巴巴: 'Alibaba',
  字节跳动: 'ByteDance',
  快手: 'Kuaishou',
  百度: 'Baidu',
  腾讯: 'Tencent',
  讯飞: 'iFlytek',
  零一万物: '01.AI',
  即梦: 'Jimeng',
}
const TRADITIONAL: Record<string, string> = {
  智谱: '智譜',
  阿里巴巴: '阿里巴巴',
  字节跳动: '字節跳動',
  快手: '快手',
  百度: '百度',
  腾讯: '騰訊',
  讯飞: '訊飛',
  零一万物: '零一萬物',
  即梦: '即夢',
}

describe('vendor display names', () => {
  it('maps every stored vendor name it knows', () => {
    expect(Object.keys(VENDOR_LABEL_KEYS).sort()).toEqual(
      Object.keys(ENGLISH).sort()
    )
  })

  it.each(['en', 'fr', 'ru', 'ja', 'vi'])('uses English names in %s', (lng) => {
    for (const [stored, label] of Object.entries(ENGLISH)) {
      expect(vendorDisplayName(stored, tIn(lng))).toBe(label)
    }
  })

  it('keeps Simplified Chinese names in zh', () => {
    for (const stored of Object.keys(ENGLISH)) {
      expect(vendorDisplayName(stored, tIn('zhCN'))).toBe(stored)
    }
  })

  it('uses Traditional forms in zh-TW', () => {
    for (const [stored, label] of Object.entries(TRADITIONAL)) {
      expect(vendorDisplayName(stored, tIn('zhTW'))).toBe(label)
    }
  })

  it('passes Latin-script and unknown names through', () => {
    for (const name of ['OpenAI', 'Google', 'DeepSeek', '某某科技', '']) {
      expect(vendorDisplayName(name, tIn('en'))).toBe(name)
      expect(vendorDisplayName(name, tIn('zhTW'))).toBe(name)
    }
    expect(vendorDisplayName(undefined, tIn('en'))).toBe('')
  })

  it('searches both the stored and the shown name', () => {
    expect(vendorSearchText('快手', tIn('en'))).toBe('快手 Kuaishou')
    expect(vendorSearchText('OpenAI', tIn('en'))).toBe('OpenAI')
  })
})

describe('vendor filters keep the stored name', () => {
  const models = [
    { model_name: 'a', vendor_name: '快手' },
    { model_name: 'b', vendor_name: 'OpenAI' },
  ] as PricingModel[]

  afterEach(async () => {
    await act(() => i18next.changeLanguage('en'))
  })

  it('filters by the stored vendor value', () => {
    expect(filterByVendor(models, '快手').map((m) => m.model_name)).toEqual([
      'a',
    ])
    expect(filterByVendor(models, 'Kuaishou')).toEqual([])
  })

  it('matches text search on the stored and the translated name', () => {
    i18next.addResourceBundle('en', 'translation', {
      'Vendor name: Kuaishou': 'Kuaishou',
    })
    expect(filterBySearch(models, 'kuaishou').map((m) => m.model_name)).toEqual(
      ['a']
    )
    expect(filterBySearch(models, '快手').map((m) => m.model_name)).toEqual([
      'a',
    ])
  })

  it('labels the sidebar option but selects the stored name', async () => {
    i18next.addResourceBundle('en', 'translation', {
      'Vendor name: Kuaishou': 'Kuaishou',
    })
    const onVendorChange = vi.fn()
    render(
      <PricingSidebar
        quotaTypeFilter='all'
        endpointTypeFilter='all'
        vendorFilter='all'
        groupFilter='all'
        tagFilter='all'
        onQuotaTypeChange={vi.fn()}
        onEndpointTypeChange={vi.fn()}
        onVendorChange={onVendorChange}
        onGroupChange={vi.fn()}
        onTagChange={vi.fn()}
        vendors={[
          { id: 1, name: '快手' },
          { id: 2, name: 'OpenAI' },
        ]}
        groups={[]}
        groupDescriptions={{}}
        tags={[]}
        models={models}
        hasActiveFilters={false}
        onClearFilters={vi.fn()}
      />
    )
    await userEvent.click(
      screen.getByRole('button', { name: /^Kuaishou\s*1$/ })
    )
    expect(onVendorChange).toHaveBeenCalledWith('快手')
    expect(screen.queryByRole('button', { name: /^快手\s*1$/ })).toBeNull()
  })
})
