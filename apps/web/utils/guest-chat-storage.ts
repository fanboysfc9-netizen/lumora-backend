export type GuestChatMessage = {
  role: 'user' | 'assistant' | 'system'
  text: string
  id?: string
}

export type GuestConversationRecord = {
  id: string
  title: string
  created_at: string
  updated_at: string
  messages: GuestChatMessage[]
}

export const GUEST_CONVERSATIONS_STORAGE_KEY = 'lumora_guest_conversations_v1'

export const MAX_GUEST_CONVERSATIONS = 30
const MAX_MESSAGES_PER_CONVERSATION = 120

function isGuestChatMessage(value: unknown): value is GuestChatMessage {
  if (!value || typeof value !== 'object') return false
  const message = value as Record<string, unknown>
  return (message.role === 'user' || message.role === 'assistant' || message.role === 'system')
    && typeof message.text === 'string'
    && (message.id === undefined || typeof message.id === 'string')
}

function isGuestConversation(value: unknown): value is GuestConversationRecord {
  if (!value || typeof value !== 'object') return false
  const conversation = value as Record<string, unknown>
  return typeof conversation.id === 'string'
    && typeof conversation.title === 'string'
    && typeof conversation.created_at === 'string'
    && typeof conversation.updated_at === 'string'
    && Array.isArray(conversation.messages)
    && conversation.messages.every(isGuestChatMessage)
}

export function parseGuestConversations(serialized: string | null) {
  if (!serialized) return { conversations: [] as GuestConversationRecord[], hasInvalidData: false }

  let parsed: unknown
  try {
    parsed = JSON.parse(serialized)
  } catch {
    return { conversations: [] as GuestConversationRecord[], hasInvalidData: true }
  }

  if (!Array.isArray(parsed)) {
    return { conversations: [] as GuestConversationRecord[], hasInvalidData: true }
  }

  const conversations = parsed.filter(isGuestConversation)
  return {
    conversations: conversations.slice(0, MAX_GUEST_CONVERSATIONS),
    hasInvalidData: conversations.length !== parsed.length || parsed.length > MAX_GUEST_CONVERSATIONS
  }
}

export function serializeGuestConversations(conversations: GuestConversationRecord[]) {
  return JSON.stringify(conversations.slice(0, MAX_GUEST_CONVERSATIONS).map((conversation) => ({
    ...conversation,
    messages: conversation.messages.slice(-MAX_MESSAGES_PER_CONVERSATION)
  })))
}
