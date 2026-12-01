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
import { cn } from '@/lib/utils'

/*
 * Attribution required by the AGPLv3 section 7 additional terms in NOTICE.
 * Upstream shows it in the default home page footer, which a site with an
 * external home page never renders, so this fork also shows it on the
 * sign-in / sign-up pages and in the console sidebar. The sentence is a
 * legal notice quoted verbatim from NOTICE and is intentionally not
 * translated.
 */
export const NEW_API_ATTRIBUTION_NOTICE =
  'Frontend design and development by New API contributors.'
export const NEW_API_PROJECT_URL = 'https://github.com/QuantumNous/new-api'

type ProjectAttributionNoticeProps = {
  className?: string
}

export function ProjectAttributionNotice(props: ProjectAttributionNoticeProps) {
  return (
    <p
      data-slot='project-attribution'
      className={cn(
        'text-muted-foreground text-xs leading-relaxed',
        props.className
      )}
    >
      {NEW_API_ATTRIBUTION_NOTICE}{' '}
      <a
        href={NEW_API_PROJECT_URL}
        target='_blank'
        rel='noopener noreferrer'
        className='hover:text-foreground break-words underline underline-offset-2'
      >
        {NEW_API_PROJECT_URL}
      </a>
    </p>
  )
}
