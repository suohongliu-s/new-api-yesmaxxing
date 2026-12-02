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
 * A non-sensitive "signed in" marker shared with the parent domain.
 *
 * When the console runs on a subdomain (`console.example.com`), a site on the
 * parent domain (`example.com`) cannot see the console's login state. This
 * cookie lets it show a link to the dashboard instead of sign-in buttons. It
 * carries no identity and no credential, only `1`, and is never read by the
 * console itself for any authorization decision.
 */
export const SIGNED_IN_MARKER_COOKIE_NAME = 'console_signed_in'

/** Matches the server's login session lifetime (30 days). */
export const SIGNED_IN_MARKER_MAX_AGE_SECONDS = 30 * 24 * 60 * 60

export type SignedInMarkerAction = 'set' | 'clear'

const IPV4_PATTERN = /^\d{1,3}(\.\d{1,3}){3}$/

/**
 * The Domain attribute for the marker, or null for a host-only cookie.
 *
 * Localhost, IP addresses and hosts with fewer than three labels get a
 * host-only cookie; otherwise the first label is dropped
 * (`console.example.com` -> `example.com`).
 */
export function signedInMarkerDomain(hostname: string): string | null {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '')
  if (!host || host === 'localhost') return null
  if (host.includes(':') || host.startsWith('[')) return null
  if (IPV4_PATTERN.test(host)) return null
  const labels = host.split('.')
  if (labels.length < 3 || labels.some((label) => label.length === 0)) {
    return null
  }
  return labels.slice(1).join('.')
}

function buildCookie(
  action: SignedInMarkerAction,
  domain: string | null,
  secure: boolean
): string {
  const parts = [
    action === 'set'
      ? `${SIGNED_IN_MARKER_COOKIE_NAME}=1`
      : `${SIGNED_IN_MARKER_COOKIE_NAME}=`,
    'Path=/',
    `Max-Age=${action === 'set' ? SIGNED_IN_MARKER_MAX_AGE_SECONDS : 0}`,
    'SameSite=Lax',
  ]
  if (domain) parts.push(`Domain=${domain}`)
  if (secure) parts.push('Secure')
  return parts.join('; ')
}

/**
 * Build the `document.cookie` assignments for setting or clearing the marker.
 *
 * Setting yields one cookie. Clearing yields the derived-domain variant plus a
 * host-only variant (when they differ), so a marker written either way is
 * removed.
 */
export function buildSignedInMarkerCookies(
  hostname: string,
  protocol: string,
  action: SignedInMarkerAction
): string[] {
  const domain = signedInMarkerDomain(hostname)
  const secure = protocol === 'https:'
  if (action === 'set') return [buildCookie('set', domain, secure)]
  const cookies = [buildCookie('clear', domain, secure)]
  if (domain) cookies.push(buildCookie('clear', null, secure))
  return cookies
}

function writeMarker(action: SignedInMarkerAction): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  try {
    const { hostname, protocol } = window.location
    for (const cookie of buildSignedInMarkerCookies(
      hostname,
      protocol,
      action
    )) {
      document.cookie = cookie
    }
  } catch {
    // The marker is a convenience for another site; never break the console.
  }
}

/** Set (or refresh) the marker. No-op outside a browser. */
export function markSignedIn(): void {
  writeMarker('set')
}

/** Remove the marker. No-op outside a browser. */
export function clearSignedIn(): void {
  writeMarker('clear')
}
