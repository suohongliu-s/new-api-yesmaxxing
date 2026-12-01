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

/** Model used by the overview's example request when the user can call it. */
export const PREFERRED_EXAMPLE_MODEL = 'claude-sonnet-5-5'

export type ExampleRequestFormat = 'messages' | 'chat-completions'

/**
 * Pick the model for the example request: the preferred model if the user
 * can call it, else the first Claude model, else the first model. While the
 * list is loading or empty, the preferred model is shown.
 */
export function pickExampleModel(models?: readonly string[] | null): string {
  if (!models || models.length === 0) return PREFERRED_EXAMPLE_MODEL
  if (models.includes(PREFERRED_EXAMPLE_MODEL)) return PREFERRED_EXAMPLE_MODEL
  return models.find((model) => model.startsWith('claude-')) ?? models[0]
}

/** Claude models use the Messages format, everything else Chat Completions. */
export function getExampleRequestFormat(model: string): ExampleRequestFormat {
  return model.startsWith('claude') ? 'messages' : 'chat-completions'
}

/**
 * Turn a configured API address into a base URL (no trailing slash, no
 * `/v1` or endpoint path). Falls back to `fallbackOrigin` when unset.
 */
export function normalizeBaseUrl(
  sourceUrl: string | undefined,
  fallbackOrigin: string
): string {
  const trimmed = sourceUrl?.trim()
  if (!trimmed) return fallbackOrigin

  const base = trimmed
    .replace(/\/+$/, '')
    .replace(/\/v1(?:\/chat\/completions|\/messages)?$/, '')
    .replace(/\/+$/, '')
  return base || fallbackOrigin
}

export function buildCurlCommand(args: {
  baseUrl: string
  apiKey: string
  model: string
}): string {
  if (getExampleRequestFormat(args.model) === 'messages') {
    return [
      `curl ${args.baseUrl}/v1/messages \\`,
      `  -H "Authorization: Bearer ${args.apiKey}" \\`,
      '  -H "anthropic-version: 2023-06-01" \\',
      '  -H "content-type: application/json" \\',
      "  -d '{",
      `    "model": "${args.model}",`,
      '    "max_tokens": 1024,',
      '    "messages": [{"role": "user", "content": "Hello"}]',
      "  }'",
    ].join('\n')
  }

  return [
    `curl ${args.baseUrl}/v1/chat/completions \\`,
    `  -H "Authorization: Bearer ${args.apiKey}" \\`,
    '  -H "content-type: application/json" \\',
    "  -d '{",
    `    "model": "${args.model}",`,
    '    "messages": [{"role": "user", "content": "Hello"}]',
    "  }'",
  ].join('\n')
}
