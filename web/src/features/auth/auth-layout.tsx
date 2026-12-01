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

import { BrandHomeLink } from '@/components/layout/components/brand-home-link'
import {
  BRAND_HEADER_ROW_CLASS,
  BrandWordmark,
} from '@/components/layout/components/brand-wordmark'
import { ProjectAttributionNotice } from '@/components/layout/components/project-attribution-notice'
import { Skeleton } from '@/components/ui/skeleton'
import { useSystemConfig } from '@/hooks/use-system-config'
import { cn } from '@/lib/utils'

type AuthLayoutProps = {
  children: React.ReactNode
  /** Fork: show the New API attribution footer line (sign-in, sign-up, forgot password). */
  showAttribution?: boolean
}

export function AuthLayout({ children, showAttribution }: AuthLayoutProps) {
  const { t } = useTranslation()
  const { systemName, logo, loading } = useSystemConfig()

  return (
    <div className='relative grid h-svh max-w-none'>
      <header className='absolute inset-x-0 top-0 z-10'>
        <div className={cn('flex items-center', BRAND_HEADER_ROW_CLASS)}>
          <BrandHomeLink className='min-w-0 rounded-lg transition-opacity hover:opacity-80'>
            <BrandWordmark
              loading={loading}
              name={systemName}
              logo={
                loading ? (
                  <Skeleton className='absolute inset-0 rounded-lg' />
                ) : (
                  <img
                    src={logo}
                    alt={t('Logo')}
                    className='size-full object-contain'
                  />
                )
              }
            />
          </BrandHomeLink>
        </div>
      </header>
      <div className='container flex items-center pt-16 sm:pt-0'>
        <div className='mx-auto flex w-full flex-col justify-center space-y-2 px-4 py-8 sm:w-[480px] sm:p-8'>
          {children}
          {showAttribution && (
            <ProjectAttributionNotice className='pt-6 text-center' />
          )}
        </div>
      </div>
    </div>
  )
}
