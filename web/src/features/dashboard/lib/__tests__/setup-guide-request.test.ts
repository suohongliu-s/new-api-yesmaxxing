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
import { describe, expect, it } from 'vitest'

import {
  buildCurlCommand,
  getExampleRequestFormat,
  normalizeBaseUrl,
  pickExampleModel,
  PREFERRED_EXAMPLE_MODEL,
} from '../setup-guide-request'

describe('pickExampleModel', () => {
  it('uses the preferred model when the user can call it', () => {
    expect(PREFERRED_EXAMPLE_MODEL).toBe('claude-sonnet-5-5')
    expect(
      pickExampleModel(['gpt-x', 'claude-haiku-4-5', 'claude-sonnet-5-5'])
    ).toBe('claude-sonnet-5-5')
  })

  it('falls back to the first Claude model', () => {
    expect(
      pickExampleModel(['gpt-x', 'claude-haiku-4-5', 'claude-opus-4-5'])
    ).toBe('claude-haiku-4-5')
  })

  it('falls back to the first model when there is no Claude model', () => {
    expect(pickExampleModel(['gemini-x', 'gpt-x'])).toBe('gemini-x')
  })

  it('uses the preferred model while the list is loading or empty', () => {
    expect(pickExampleModel(undefined)).toBe('claude-sonnet-5-5')
    expect(pickExampleModel(null)).toBe('claude-sonnet-5-5')
    expect(pickExampleModel([])).toBe('claude-sonnet-5-5')
  })
})

describe('getExampleRequestFormat', () => {
  it('uses Messages for Claude models and Chat Completions otherwise', () => {
    expect(getExampleRequestFormat('claude-sonnet-5-5')).toBe('messages')
    expect(getExampleRequestFormat('claude-haiku-4-5')).toBe('messages')
    expect(getExampleRequestFormat('gemini-x')).toBe('chat-completions')
    expect(getExampleRequestFormat('gpt-x')).toBe('chat-completions')
  })
})

describe('normalizeBaseUrl', () => {
  const origin = 'https://console.example.test'

  it('falls back to the given origin when no address is configured', () => {
    expect(normalizeBaseUrl(undefined, origin)).toBe(origin)
    expect(normalizeBaseUrl('', origin)).toBe(origin)
    expect(normalizeBaseUrl('   ', origin)).toBe(origin)
  })

  it('strips trailing slashes and API paths', () => {
    const base = 'https://api.example.test'
    for (const url of [
      base,
      `${base}/`,
      `${base}///`,
      `${base}/v1`,
      `${base}/v1/`,
      `${base}/v1/chat/completions`,
      `${base}/v1/chat/completions/`,
      `${base}/v1/messages`,
      ` ${base}/v1/messages/ `,
    ]) {
      expect(normalizeBaseUrl(url, origin)).toBe(base)
    }
  })

  it('keeps a path prefix in front of /v1', () => {
    expect(normalizeBaseUrl('https://api.example.test/relay/v1', origin)).toBe(
      'https://api.example.test/relay'
    )
  })
})

describe('buildCurlCommand', () => {
  it('builds a Messages request for Claude models', () => {
    expect(
      buildCurlCommand({
        baseUrl: 'https://api.example.test',
        apiKey: 'sk-test',
        model: 'claude-sonnet-5-5',
      })
    ).toBe(
      [
        'curl https://api.example.test/v1/messages \\',
        '  -H "Authorization: Bearer sk-test" \\',
        '  -H "anthropic-version: 2023-06-01" \\',
        '  -H "content-type: application/json" \\',
        "  -d '{",
        '    "model": "claude-sonnet-5-5",',
        '    "max_tokens": 1024,',
        '    "messages": [{"role": "user", "content": "Hello"}]',
        "  }'",
      ].join('\n')
    )
  })

  it('builds a Chat Completions request for other models', () => {
    expect(
      buildCurlCommand({
        baseUrl: 'https://api.example.test',
        apiKey: 'sk-test',
        model: 'gemini-x',
      })
    ).toBe(
      [
        'curl https://api.example.test/v1/chat/completions \\',
        '  -H "Authorization: Bearer sk-test" \\',
        '  -H "content-type: application/json" \\',
        "  -d '{",
        '    "model": "gemini-x",',
        '    "messages": [{"role": "user", "content": "Hello"}]',
        "  }'",
      ].join('\n')
    )
  })
})
