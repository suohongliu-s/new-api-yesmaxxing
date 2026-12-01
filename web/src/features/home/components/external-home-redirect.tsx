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
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

type ExternalHomeRedirectProps = {
  /** Target URL; while null the neutral loading state stays on screen. */
  url: string | null
}

/**
 * `/` when the home page lives elsewhere (fork addition): a neutral loading
 * state, then `location.replace` so the console's `/` never stays in history.
 */
export function ExternalHomeRedirect(props: ExternalHomeRedirectProps) {
  const { t } = useTranslation()

  useEffect(() => {
    if (props.url) window.location.replace(props.url)
  }, [props.url])

  return (
    <main
      className='bg-background flex min-h-svh items-center justify-center'
      aria-busy='true'
    >
      <div role='status' className='text-muted-foreground text-sm'>
        {t('Loading...')}
      </div>
    </main>
  )
}
