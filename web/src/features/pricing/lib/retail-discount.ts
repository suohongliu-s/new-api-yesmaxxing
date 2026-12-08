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
// Fork: retail discount shown on the model square.
//
// A model's price is its list price times a retail discount. The discount is
// published as a model tag such as `10% off`; models without the tag sell at
// list price. Group ratios below 1 (contract pricing) discount further, so the
// viewer's total discount off the list price is
// `1 - (1 - retail discount) × group ratio`. Display only, billing is
// unchanged.

/** A tag shaped like a discount label, valid or not (`10% off`, `0% off`). */
const DISCOUNT_TAG_PATTERN = /^(-?\d+(?:\.\d+)?)\s*%\s*off$/i

/** Separators between tags that may contain spaces. */
const TAG_SEGMENT_SEPARATOR = /[,;|]/

export type RetailDiscount = {
  /** Retail discount from the tag, between 0 and 1 (exclusive). */
  rate: number
  /** Group ratio that turns the model price into its list price. */
  listPriceRatio: number
  /** The viewer's total discount off the list price, in percent. */
  percent: number
  /** `percent` for display: an integer, or at most one decimal place. */
  percentLabel: string
}

export function isRetailDiscountTag(tag: string): boolean {
  return DISCOUNT_TAG_PATTERN.test(tag.trim())
}

/** The tags string without discount labels, so they are not listed as tags. */
export function stripRetailDiscountTags(tagsString?: string | null): string {
  if (!tagsString) return ''
  return tagsString
    .split(TAG_SEGMENT_SEPARATOR)
    .filter((segment) => !isRetailDiscountTag(segment))
    .join(',')
}

/**
 * Retail discount rate from the model tags (`10% off` → 0.1). Missing,
 * malformed or out-of-range labels (0%, 100% or more, negative) mean no
 * discount. The first valid label wins.
 */
export function parseRetailDiscountRate(
  tagsString?: string | null
): number | null {
  if (!tagsString) return null
  for (const segment of tagsString.split(TAG_SEGMENT_SEPARATOR)) {
    const match = DISCOUNT_TAG_PATTERN.exec(segment.trim())
    if (!match) continue
    const percent = Number(match[1])
    if (Number.isFinite(percent) && percent > 0 && percent < 100) {
      return percent / 100
    }
  }
  return null
}

/** Round to one decimal place, absorbing floating-point noise (29.99…→30). */
export function roundDiscountPercent(percent: number): number {
  const rounded = Math.round(percent * 10) / 10
  return Object.is(rounded, -0) ? 0 : rounded
}

/**
 * The discount to show beside a price that was computed with `groupRatio`.
 * Returns null when the model has no retail discount, when the ratio raises
 * the price (> 1) or is invalid, or when the total discount rounds to zero.
 */
export function getRetailDiscount(
  model: { tags?: string | null },
  groupRatio: number
): RetailDiscount | null {
  const rate = parseRetailDiscountRate(model.tags)
  if (rate === null) return null
  if (!Number.isFinite(groupRatio) || groupRatio < 0 || groupRatio > 1) {
    return null
  }
  const percent = roundDiscountPercent((1 - (1 - rate) * groupRatio) * 100)
  if (percent <= 0) return null
  return {
    rate,
    listPriceRatio: 1 / (1 - rate),
    percent,
    percentLabel: String(percent),
  }
}
