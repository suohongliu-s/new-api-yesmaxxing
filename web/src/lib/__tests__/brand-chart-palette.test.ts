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
import { describe, expect, it, vi } from 'vitest'

import { getDashboardChartColors } from '@/features/dashboard/lib/charts'
import {
  BRAND_CHART_PALETTE,
  applyBrandChartThemes,
} from '@/lib/brand-chart-palette'

/** HSL hue in degrees of a #RRGGBB colour. */
function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(
    (i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255
  )
  const max = Math.max(r, g, b)
  const d = max - Math.min(r, g, b)
  if (d === 0) return 0
  let h = 0
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  return (h * 60 + 360) % 360
}

describe('brand chart palette', () => {
  it('starts with coral and contains no blue, indigo or violet hue', () => {
    expect(BRAND_CHART_PALETTE[0]).toBe('#FF574F')
    for (const color of BRAND_CHART_PALETTE) {
      const h = hue(color)
      expect(h < 190 || h > 290, `${color} hue ${h}`).toBe(true)
    }
  })

  it('feeds the dashboard chart colour ranges', () => {
    expect(getDashboardChartColors(3)).toEqual([...BRAND_CHART_PALETTE])
  })

  it('registers the palette on both VChart base themes once', () => {
    const registerTheme = vi.fn()
    applyBrandChartThemes({ registerTheme })
    applyBrandChartThemes({ registerTheme })

    expect(registerTheme).toHaveBeenCalledTimes(2)
    expect(registerTheme.mock.calls.map((call) => call[0])).toEqual([
      'light',
      'dark',
    ])
    expect(registerTheme.mock.calls[0][1]).toMatchObject({
      type: 'light',
      colorScheme: { default: { dataScheme: [...BRAND_CHART_PALETTE] } },
    })
  })
})
