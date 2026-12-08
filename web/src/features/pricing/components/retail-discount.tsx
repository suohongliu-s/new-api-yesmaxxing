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
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

import type { RetailDiscount } from '../lib/retail-discount'

/** Fork: the struck-through list price shown before a discounted price. */
export function ListPrice(props: {
  /** Formatted list price; nothing renders when it equals `current`. */
  value?: string | null
  current?: string
  className?: string
}) {
  const { t } = useTranslation()
  if (!props.value || props.value === props.current) return null
  return (
    <s
      data-slot='list-price'
      title={t('List price')}
      className={cn(
        'text-muted-foreground decoration-muted-foreground/70 font-normal',
        props.className
      )}
    >
      <span className='sr-only'>{t('List price')}: </span>
      {props.value}
    </s>
  )
}

/** Fork: the viewer's discount off the list price, e.g. `10% off`. */
export function DiscountBadge(props: {
  discount: RetailDiscount | null
  className?: string
}) {
  const { t } = useTranslation()
  if (!props.discount) return null
  return (
    <Badge
      data-slot='discount-badge'
      variant='outline'
      className={cn(
        'border-success/30 bg-success/10 text-success h-4 rounded-sm px-1.5 font-sans text-[10px] leading-none font-medium',
        props.className
      )}
    >
      {t('{{percent}}% off', { percent: props.discount.percentLabel })}
    </Badge>
  )
}
