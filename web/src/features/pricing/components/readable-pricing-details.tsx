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
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useSystemConfigStore } from '@/stores/system-config-store'

import {
  describeReadableNote,
  modelBillingSources,
  type PriceOptions,
} from '../lib/readable-pricing/describe'
import type { PricingModel } from '../types'

/**
 * Fork: the notes that complete the displayed prices (rounding, fallbacks,
 * caps), each stated once, and the billing formula in a collapsed disclosure.
 */
export function ReadablePricingDetails(props: {
  model: PricingModel
  priceOptions: PriceOptions
}) {
  const { t, i18n } = useTranslation()
  // Currency is read indirectly by the price formatter.
  useSystemConfigStore((state) => state.config.currency)
  const sources = modelBillingSources(props.model, t('Base price'))
  if (sources.length === 0) return null

  const seen = new Set<string>()
  const notes: string[] = []
  for (const source of sources) {
    for (const note of source.notes) {
      const text = describeReadableNote(
        note,
        t,
        i18n.language,
        props.priceOptions
      )
      if (!text) continue
      const line =
        source.label && note.kind !== 'rounding'
          ? `${source.label}: ${text}`
          : text
      if (seen.has(line)) continue
      seen.add(line)
      notes.push(line)
    }
  }

  return (
    <div className='space-y-2'>
      {notes.length > 0 && (
        <ul className='text-muted-foreground space-y-1 text-xs'>
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      <details className='group text-xs'>
        <summary className='text-muted-foreground hover:text-foreground flex cursor-pointer list-none items-center gap-1 select-none [&::-webkit-details-marker]:hidden'>
          <ChevronRight className='size-3.5 transition-transform group-open:rotate-90' />
          {t('Billing formula')}
        </summary>
        <div className='mt-2 space-y-2'>
          {sources.map((source) => (
            <div key={source.key}>
              {source.label && (
                <div className='text-muted-foreground mb-1 text-[11px] font-medium'>
                  {source.label}
                </div>
              )}
              <code className='text-muted-foreground bg-muted/30 block max-h-40 overflow-auto rounded-md border px-2 py-1.5 font-mono text-[11px] break-all whitespace-pre-wrap'>
                {source.source}
              </code>
            </div>
          ))}
        </div>
      </details>
    </div>
  )
}
