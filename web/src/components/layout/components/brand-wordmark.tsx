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
import type { ReactNode } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/*
 * Public header geometry shared with the brand's marketing site (fork
 * addition), so the logo does not move when visitors cross between the two:
 * 64px row (80px from `md`), max width 1320px, side padding 16/24/40px,
 * 32px logo shown whole, 10px gap, name at 21.6px extra-bold. Pixel values
 * on purpose: the console's density setting rescales rem-based spacing.
 */
export const BRAND_HEADER_ROW_CLASS =
  'mx-auto h-[64px] max-w-[1320px] px-[16px] sm:px-[24px] md:h-[80px] lg:px-[40px]'

/*
 * Console (sidebar layout) top bar. Its height comes from
 * `--app-header-height` (theme.css: 64px, 80px from `md`). The left padding
 * puts the wordmark where the marketing site puts it: 16/24/40px, plus the
 * site's centring offset once the viewport passes its 1320px max width,
 * capped at 40px so wide screens keep a left-aligned app shell (identical up
 * to 1400px). Percentages resolve against the full-width header.
 */
export const APP_HEADER_ROW_CLASS =
  'pr-[12px] pl-[16px] sm:pr-[24px] sm:pl-[24px] lg:pr-[40px] lg:pl-[calc(40px_+_min(40px,_max(0px,_(100%_-_1320px)_/_2)))]'

type BrandWordmarkProps = {
  logo: ReactNode
  name: ReactNode
  loading?: boolean
  className?: string
}

export function BrandWordmark(props: BrandWordmarkProps) {
  return (
    <span
      className={cn(
        'inline-flex min-w-0 items-center gap-[10px]',
        props.className
      )}
    >
      <span className='relative flex size-[32px] shrink-0 items-center justify-center'>
        {props.logo}
      </span>
      <span
        className='font-brand text-foreground max-w-[12rem] truncate text-[21.6px] leading-[1.5] font-extrabold tracking-[-0.02em]'
        title={typeof props.name === 'string' ? props.name : undefined}
      >
        {props.loading ? <Skeleton className='h-5 w-24' /> : props.name}
      </span>
    </span>
  )
}
