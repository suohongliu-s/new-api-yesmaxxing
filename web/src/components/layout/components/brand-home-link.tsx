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
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'

import { useExternalHome } from '@/hooks/use-external-home'

type BrandHomeLinkProps = {
  children: ReactNode
  className?: string
  /** In-app target; only `/` is swapped for the external home URL. */
  to?: string
  onClick?: () => void
  'aria-label'?: string
}

/**
 * Brand/logo link (fork addition). Goes to the external home page when
 * `HomePageContent` is an http(s) URL, otherwise behaves like upstream's
 * `<Link to='/'>`.
 */
export function BrandHomeLink(props: BrandHomeLinkProps) {
  const externalHome = useExternalHome()
  const to = props.to ?? '/'

  if (to === '/' && externalHome.url) {
    return (
      <a
        href={externalHome.url}
        className={props.className}
        onClick={props.onClick}
        aria-label={props['aria-label']}
      >
        {props.children}
      </a>
    )
  }

  return (
    <Link
      to={to}
      className={props.className}
      onClick={props.onClick}
      aria-label={props['aria-label']}
    >
      {props.children}
    </Link>
  )
}
