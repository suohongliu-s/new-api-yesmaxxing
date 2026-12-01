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
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'

import { APP_HEADER_ROW_CLASS, BRAND_HEADER_ROW_CLASS } from '../brand-wordmark'
import { Header } from '../header'

function renderHeader(brandAligned: boolean) {
  render(
    <SidebarProvider>
      <Header brandAligned={brandAligned}>
        <a href='/'>YesMaxxing</a>
      </Header>
    </SidebarProvider>
  )
  return screen.getByRole('banner')
}

describe('console header geometry', () => {
  it('uses the marketing site paddings and caps the wide-screen offset at 40px', () => {
    for (const token of [
      'pl-[16px]',
      'sm:pl-[24px]',
      'lg:pl-[calc(40px_+_min(40px,_max(0px,_(100%_-_1320px)_/_2)))]',
    ]) {
      expect(APP_HEADER_ROW_CLASS.split(' ')).toContain(token)
    }
  })

  it('keeps the public header row at the site height, width and padding', () => {
    for (const token of [
      'h-[64px]',
      'md:h-[80px]',
      'max-w-[1320px]',
      'px-[16px]',
      'sm:px-[24px]',
      'lg:px-[40px]',
    ]) {
      expect(BRAND_HEADER_ROW_CLASS.split(' ')).toContain(token)
    }
  })

  it('puts the brand first when brand-aligned, leaving the trigger to the caller', () => {
    const header = renderHeader(true)
    const row = header.firstElementChild as HTMLElement

    expect(row).toHaveClass('pl-[16px]')
    expect(row.firstElementChild).toHaveTextContent('YesMaxxing')
    expect(
      screen.queryByRole('button', { name: 'Toggle Sidebar' })
    ).not.toBeInTheDocument()
  })

  it('keeps the upstream leading sidebar trigger when not brand-aligned', () => {
    const header = renderHeader(false)
    const row = header.firstElementChild as HTMLElement

    expect(row.firstElementChild).toBe(
      screen.getByRole('button', { name: 'Toggle Sidebar' })
    )
  })
})
