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
import { describe, expect, it } from 'vitest'

import {
  extractAllTags,
  filterBySearch,
  filterByTag,
  parseTags,
} from '../lib/filters'
import {
  getRetailDiscount,
  isRetailDiscountTag,
  parseRetailDiscountRate,
  roundDiscountPercent,
  stripRetailDiscountTags,
} from '../lib/retail-discount'
import type { PricingModel } from '../types'

const CONTRACT_RATIO = 0.7777777777777778

describe('retail discount tag', () => {
  it.each([
    ['10% off', 0.1],
    [' 5% OFF ', 0.05],
    ['12.5% off', 0.125],
    ['10 % off', 0.1],
    ['fast,10% off,hd', 0.1],
    ['fast; 5% off', 0.05],
    ['0% off, 10% off', 0.1],
  ])('reads %j as %d', (tags, rate) => {
    expect(parseRetailDiscountRate(tags)).toBeCloseTo(rate, 12)
  })

  it.each([
    undefined,
    null,
    '',
    'fast,hd',
    '10%',
    'off',
    '10 off',
    '10% discount',
    'abc% off',
    '0% off',
    '100% off',
    '150% off',
    '-5% off',
    '10%off-peak',
  ])('treats %j as no discount', (tags) => {
    expect(parseRetailDiscountRate(tags)).toBeNull()
    expect(getRetailDiscount({ tags }, 1)).toBeNull()
  })

  it('recognises discount-shaped labels, valid or not, so they are never listed as tags', () => {
    expect(isRetailDiscountTag(' 10% off ')).toBe(true)
    expect(isRetailDiscountTag('0% off')).toBe(true)
    expect(isRetailDiscountTag('-5% off')).toBe(true)
    expect(isRetailDiscountTag('offline')).toBe(false)
    expect(stripRetailDiscountTags('fast, 10% off ,hd')).toBe('fast,hd')
    expect(stripRetailDiscountTags(undefined)).toBe('')
  })
})

describe('getRetailDiscount', () => {
  it('shows the retail discount to an ordinary viewer', () => {
    const discount = getRetailDiscount({ tags: '10% off' }, 1)
    expect(discount).toMatchObject({ rate: 0.1, percent: 10 })
    expect(discount?.percentLabel).toBe('10')
    // The model price times this ratio is the list price.
    expect(9 * (discount?.listPriceRatio ?? 0)).toBeCloseTo(10, 12)
  })

  it('shows a contract viewer their total discount without float noise', () => {
    const discount = getRetailDiscount({ tags: '10% off' }, CONTRACT_RATIO)
    expect(discount?.percentLabel).toBe('30')
    expect(discount?.percent).toBe(30)
    // The list price does not depend on the viewer's group ratio.
    expect(discount?.listPriceRatio).toBeCloseTo(1 / 0.9, 12)
  })

  it('shows a 5% retail discount as 5%', () => {
    expect(getRetailDiscount({ tags: '5% off' }, 1)?.percentLabel).toBe('5')
  })

  it('keeps at most one decimal place', () => {
    expect(getRetailDiscount({ tags: '12.5% off' }, 1)?.percentLabel).toBe(
      '12.5'
    )
    expect(getRetailDiscount({ tags: '10% off' }, 0.777)?.percentLabel).toBe(
      '30.1'
    )
    expect(roundDiscountPercent(29.999999999999993)).toBe(30)
    expect(roundDiscountPercent(-0.00001)).toBe(0)
  })

  it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, -1])(
    'shows no discount for group ratio %d',
    (ratio) => {
      expect(getRetailDiscount({ tags: '10% off' }, ratio)).toBeNull()
    }
  )

  it('shows no discount when the total rounds to zero', () => {
    expect(getRetailDiscount({ tags: '0.01% off' }, 1)).toBeNull()
  })
})

describe('tags without the discount label', () => {
  const model = (name: string, tags: string): PricingModel => ({
    id: 1,
    model_name: name,
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    enable_groups: ['default'],
    tags,
  })
  const models = [
    model('a', 'video,10% off'),
    model('b', '5% OFF, fast'),
    model('c', 'fast'),
  ]

  it('parses tags without discount labels or their fragments', () => {
    expect(parseTags('video,10% off')).toEqual(['video'])
    expect(parseTags('5% OFF, fast hd')).toEqual(['fast', 'hd'])
    expect(parseTags('10% off')).toEqual([])
  })

  it('keeps discount labels out of the tag filter', () => {
    expect(extractAllTags(models)).toEqual(['fast', 'video'])
    expect(filterByTag(models, 'off').map((m) => m.model_name)).toEqual([])
    expect(filterByTag(models, 'fast').map((m) => m.model_name)).toEqual([
      'b',
      'c',
    ])
  })

  it('leaves the search behaviour unchanged', () => {
    expect(filterBySearch(models, 'fast').map((m) => m.model_name)).toEqual([
      'b',
      'c',
    ])
  })
})
