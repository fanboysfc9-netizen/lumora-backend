export type WelcomeStats = {
  totalMessages?: number
  responses?: number
  understood?: number
  lastSubject?: string | null
  subjects?: Record<string, { messages?: number; understood?: number }>
  answerPreferences?: { simpler?: number; more_detail?: number }
}

export type WelcomeConversation = { title?: string }
export type AdaptivePreferenceSummary = {
  style: 'simpler' | 'more_detail' | null
  confidence: number
  trainingExamples: number
}

export type WelcomeRecommendation = {
  personalized: boolean
  source: string
  message: string
  actions: string[]
}

function count(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0
}

function cleanLabel(value: unknown, maxLength = 72): string | null {
  if (typeof value !== 'string') return null
  const cleaned = value.replace(/\s+/g, ' ').trim()
  if (!cleaned || /^(new chat|new conversation|untitled|conversation|chat)$/i.test(cleaned)) return null
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1).trimEnd()}…` : cleaned
}

export function buildWelcomeRecommendation(
  stats: WelcomeStats,
  conversations: WelcomeConversation[] = [],
  adaptivePreference?: AdaptivePreferenceSummary | null
): WelcomeRecommendation {
  const subjects = Object.entries(stats.subjects || {})
    .map(([name, value]) => ({
      name: cleanLabel(name, 48),
      messages: count(value?.messages),
      understood: count(value?.understood)
    }))
    .filter((item): item is { name: string; messages: number; understood: number } => Boolean(item.name) && item.messages > 0)
    .sort((left, right) => right.messages - left.messages)

  const lastSubject = cleanLabel(stats.lastSubject, 48)
  const subject = lastSubject
  const recentTitle = cleanLabel(conversations[0]?.title)
  const simplerChoices = count(stats.answerPreferences?.simpler)
  const detailedChoices = count(stats.answerPreferences?.more_detail)
  const preferenceCount = simplerChoices + detailedChoices

  if (
    adaptivePreference &&
    adaptivePreference.trainingExamples >= 3 &&
    adaptivePreference.confidence >= 0.58 &&
    adaptivePreference.style
  ) {
    const topicContext = subject ? ` in ${subject}` : ''
    const simpler = adaptivePreference.style === 'simpler'
    return {
      personalized: true,
      source: 'patterns in your answer feedback',
      message: simpler
        ? `Your past choices suggest that clear, simpler explanations help${topicContext}. We can start with an example and build from there.`
        : `Your past choices suggest you value a little more depth${topicContext}. Let's explore the idea with useful context and an example.`,
      actions: subject
        ? simpler
          ? [`Explain ${subject} simply with an example`, `Give me a short ${subject} recap`, `Ask me one ${subject} practice question`]
          : [`Explore ${subject} in more depth`, `Show a worked example of ${subject}`, `Give me an application question about ${subject}`]
        : simpler
          ? ['Explain a recent idea simply with an example', 'Give me a short recap', 'Ask me one practice question']
          : ['Explore a recent idea in more depth', 'Show a worked example', 'Give me an application question']
    }
  }

  if (preferenceCount >= 3) {
    if (simplerChoices > detailedChoices) {
      return {
        personalized: true,
        source: 'your answer preferences',
        message: `You often choose simpler explanations. I’ll start with a clear example${subject ? ` in ${subject}` : ''}, then add complexity at your pace.`,
        actions: subject
          ? [
              `Explain ${subject} in simpler terms with an example`,
              `Give me a quick ${subject} practice question`,
              `Connect ${subject} to a real-world situation`
            ]
          : [
              'Explain a recent idea in simpler terms with an example',
              'Give me a short practice question',
              'Connect what I’m learning to a real-world situation'
            ]
      }
    }

    if (detailedChoices > simplerChoices) {
      return {
        personalized: true,
        source: 'your answer preferences',
        message: `You often ask for more detail. Let’s take your recent learning${subject ? ` in ${subject}` : ''} a step further.`,
        actions: subject
          ? [
              `Give me a deeper explanation of ${subject}`,
              `Show me a challenging ${subject} problem`,
              `Connect ${subject} to a more advanced idea`
            ]
          : [
              'Give me a deeper explanation of a recent idea',
              'Show me a challenging practice problem',
              'Connect what I’m learning to a more advanced idea'
            ]
      }
    }
  }

  if (recentTitle) {
    return {
      personalized: true,
      source: 'your recent chats',
      message: `Pick up from your recent chat, “${recentTitle},” or take the idea in a new direction.`,
      actions: [
        `Continue our discussion about ${recentTitle}`,
        `Explain the key idea from ${recentTitle} another way`,
        `Give me a practice question about ${recentTitle}`
      ]
    }
  }

  if (subject) {
    const subjectActivity = subjects.find((item) => item.name.toLowerCase() === subject.toLowerCase())
    const hasRepeatedUnderstanding = Boolean(
      subjectActivity && subjectActivity.messages >= 3 && subjectActivity.understood >= 2
    )

    if (hasRepeatedUnderstanding) {
      return {
        personalized: true,
        source: 'your learning progress',
        message: `You’ve marked ${subject} clear in several sessions. Ready to apply it with a harder challenge?`,
        actions: [
          `Challenge me with a harder ${subject} problem`,
          `Show how ${subject} connects to another topic`,
          `Quiz me on what I’ve learned about ${subject}`
        ]
      }
    }

    return {
      personalized: true,
      source: 'your recent learning activity',
      message: `You’ve been exploring ${subject}. A short recap or practice question can help make the ideas stick.`,
      actions: [
        `Give me a quick ${subject} recap`,
        `Ask me a practice question about ${subject}`,
        `Explain ${subject} with a concrete example`
      ]
    }
  }

  const interactionCount = count(stats.totalMessages) || count(stats.responses)
  if (interactionCount > 0) {
    return {
      personalized: true,
      source: 'your recent activity',
      message: `You’ve sent ${interactionCount} ${interactionCount === 1 ? 'message' : 'messages'} so far. A short practice question can help turn your conversations into lasting learning.`,
      actions: [
        'Help me continue learning from our chats',
        'Explain a recent idea in a different way',
        'Give me a short practice question'
      ]
    }
  }

  return {
    personalized: false,
    source: 'getting started',
    message: 'What would you like to explore today?',
    actions: [
      'Explain a concept',
      'Help me study',
      'Build a learning plan',
      'Analyze a document'
    ]
  }
}
