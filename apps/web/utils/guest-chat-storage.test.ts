import test from 'node:test'
import * as assert from 'assert'
import { parseGuestConversations, serializeGuestConversations } from './guest-chat-storage'

test('guest chat storage accepts valid conversations and reports malformed records', () => {
  const valid = {
    id: 'guest-1',
    title: 'Algebra',
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:01:00.000Z',
    messages: [{ role: 'user', text: 'Explain factoring', id: 'user-1' }]
  }

  const result = parseGuestConversations(JSON.stringify([valid, { id: 'broken' }]))
  assert.equal(result.conversations.length, 1)
  assert.equal(result.conversations[0].messages[0].text, 'Explain factoring')
  assert.equal(result.hasInvalidData, true)
})

test('guest chat storage recovers cleanly from malformed JSON', () => {
  const result = parseGuestConversations('{not json')
  assert.deepEqual(result.conversations, [])
  assert.equal(result.hasInvalidData, true)
})

test('guest chat serialization keeps only the newest chats and messages', () => {
  const messages = Array.from({ length: 125 }, (_, index) => ({ role: 'user' as const, text: `Message ${index}` }))
  const conversations = Array.from({ length: 32 }, (_, index) => ({
    id: `guest-${index}`,
    title: `Chat ${index}`,
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:01:00.000Z',
    messages
  }))

  const serialized = serializeGuestConversations(conversations)
  const stored = JSON.parse(serialized)
  assert.equal(stored.length, 30)
  assert.equal(stored[0].messages.length, 120)
  assert.equal(stored[0].messages[0].text, 'Message 5')
})
