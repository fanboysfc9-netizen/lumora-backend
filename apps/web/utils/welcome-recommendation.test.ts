import test from 'node:test'
import * as assert from 'assert'
import { buildWelcomeRecommendation } from './welcome-recommendation'

test('new learners receive starter suggestions without a false personalization claim', () => {
  const recommendation = buildWelcomeRecommendation({})

  assert.equal(recommendation.personalized, false)
  assert.equal(recommendation.source, 'getting started')
  assert.equal(recommendation.actions.length, 4)
})

test('welcome suggestions use the learner’s recent conversation title', () => {
  const recommendation = buildWelcomeRecommendation(
    { totalMessages: 4 },
    [{ title: 'Quadratic equations and factoring' }]
  )

  assert.equal(recommendation.personalized, true)
  assert.match(recommendation.message, /Quadratic equations and factoring/)
  assert.match(recommendation.actions[0], /Quadratic equations and factoring/)
})

test('repeated simpler-answer choices guide the next recommendation', () => {
  const recommendation = buildWelcomeRecommendation({
    totalMessages: 8,
    lastSubject: 'biology',
    subjects: { biology: { messages: 4, understood: 1 } },
    answerPreferences: { simpler: 3, more_detail: 1 }
  })

  assert.equal(recommendation.source, 'your answer preferences')
  assert.match(recommendation.message, /simpler explanations/)
  assert.match(recommendation.actions[0], /biology/)
})

test('learned answer patterns personalize recommendations across signed-in devices', () => {
  const recommendation = buildWelcomeRecommendation(
    { lastSubject: 'biology' },
    [],
    { style: 'simpler', confidence: 0.74, trainingExamples: 5 }
  )

  assert.equal(recommendation.source, 'patterns in your answer feedback')
  assert.match(recommendation.message, /simpler explanations help in biology/)
  assert.match(recommendation.actions[0], /biology/)
})

test('neural preference recommendations require enough confident feedback', () => {
  const recommendation = buildWelcomeRecommendation(
    {},
    [],
    { style: 'more_detail', confidence: 0.57, trainingExamples: 10 }
  )

  assert.equal(recommendation.personalized, false)
  assert.equal(recommendation.source, 'getting started')
})

test('default chat analytics do not invent a topic the learner did not choose', () => {
  const recommendation = buildWelcomeRecommendation({
    totalMessages: 2,
    subjects: { mathematics: { messages: 2, understood: 0 } }
  })

  assert.equal(recommendation.source, 'your recent activity')
  assert.doesNotMatch(recommendation.message, /mathematics/)
})

test('repeated understanding signals recommend a harder application', () => {
  const recommendation = buildWelcomeRecommendation({
    totalMessages: 10,
    lastSubject: 'mathematics',
    subjects: { mathematics: { messages: 4, understood: 3 } }
  })

  assert.equal(recommendation.source, 'your learning progress')
  assert.match(recommendation.actions[0], /harder mathematics problem/)
})
