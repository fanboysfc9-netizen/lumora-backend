import { processInteractionOutcome, recordAnswerPreference } from '../feedbackLoop'
import { getOrCreateProfile } from '../learningProfile'
import memoryService from '../../memory/memory.service'

function assert(cond: boolean, msg?: string) {
  if (!cond) throw new Error(msg || 'Assertion failed')
}

export async function run() {
  console.log('[TEST] feedbackLoop')
  const userId = `unit-feedback-${Date.now()}`

  // ensure profile exists
  await getOrCreateProfile(userId)

  // simulate confusion messages
  await memoryService.addUserMessage(userId, undefined, "I still don't understand this concept", 'standard')
  await memoryService.addUserMessage(userId, undefined, "Can you explain step-by-step? I still don't get it", 'standard')

  const res = await processInteractionOutcome(userId, undefined, { test: true })
  const updated = await memoryService.getUserProfile(userId)

  assert(updated && Array.isArray(updated.adaptationHistory) && updated.adaptationHistory.length > 0, 'adaptationHistory should be appended')

  const initialDepth = updated.preferredExplanationDepth
  await recordAnswerPreference({
    userId,
    selected: 'alternative',
    alternativeStyle: 'simpler'
  })
  const preferenceUpdated = await memoryService.getUserProfile(userId)
  assert(preferenceUpdated.preferredExplanationDepth < initialDepth, 'choosing a simpler answer should gently lower preferred explanation depth')
  assert(
    preferenceUpdated.adaptationHistory.some((event: any) => event.reason === 'answer-preference:alternative:simpler'),
    'answer preference should be recorded without answer content'
  )

  const deduplicatedDepth = preferenceUpdated.preferredExplanationDepth
  await recordAnswerPreference({
    userId,
    selected: 'alternative',
    alternativeStyle: 'simpler',
    feedbackId: 'answer-choice-retry'
  })
  const afterFirstIdentifiedChoice = await memoryService.getUserProfile(userId)
  await recordAnswerPreference({
    userId,
    selected: 'alternative',
    alternativeStyle: 'simpler',
    feedbackId: 'answer-choice-retry'
  })
  const afterDuplicateChoice = await memoryService.getUserProfile(userId)
  assert(Math.abs(afterFirstIdentifiedChoice.preferredExplanationDepth - (deduplicatedDepth - 0.04)) < 1e-8, 'A new identified answer choice should update depth once')
  assert(afterDuplicateChoice.preferredExplanationDepth === afterFirstIdentifiedChoice.preferredExplanationDepth, 'Retrying a choice must not apply its learning update twice')

  console.log('[PASS] feedbackLoop')
}
