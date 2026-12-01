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
 * Brand chart palette (fork addition) for canvas charts (VChart), which
 * cannot read CSS variables. Coral first, then warm companions that stay
 * readable on both the light canvas and the dark charcoal background. The
 * first five mirror `--chart-1..5` in theme.css.
 */
export const BRAND_CHART_PALETTE = [
  '#FF574F', // coral
  '#A39C94', // warm grey
  '#E0A030', // amber
  '#D63A32', // coral deep
  '#4AA397', // muted teal
  '#FF9A8F', // light coral
  '#C9B79C', // sand
  '#F2C46D', // light amber
  '#9C6B5A', // clay
  '#7FB8AE', // light teal
] as const

type ThemeManagerLike = {
  registerTheme?: (name: string, theme: Record<string, unknown>) => void
}

let registered = false

/**
 * Re-register VChart's built-in `light` and `dark` themes with the brand
 * data scheme, so every chart that calls `setCurrentTheme('light' | 'dark')`
 * picks it up. Safe to call more than once.
 */
export function applyBrandChartThemes(themeManager: ThemeManagerLike): void {
  // Partial ThemeManager stand-ins (tests) may not offer registerTheme.
  if (registered || typeof themeManager.registerTheme !== 'function') return
  for (const name of ['light', 'dark']) {
    themeManager.registerTheme(name, {
      type: name,
      colorScheme: { default: { dataScheme: [...BRAND_CHART_PALETTE] } },
    })
  }
  registered = true
}
