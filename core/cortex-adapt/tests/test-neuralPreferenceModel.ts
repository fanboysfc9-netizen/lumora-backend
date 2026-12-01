import {
  learningPreferenceFeatures,
  NeuralPreferenceModelState,
  predictNeuralPreference,
  trainNeuralPreferenceModel
} from '../neuralPreferenceModel'
import { predictBeforeResponse, adjustDecisionWithPrediction } from '../predictiveEngine'
import { LearningProfile } from '../types'

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message)
}

const profile: LearningProfile = {
  userId: 'learner-test',
  learningStyle: 'example_driven',
  difficultyPreference: 'moderate',
  pacingPreference: 'balanced',
  confidenceScore: 0.6,
  confusionScore: 0.2,
  engagementScore: 0.7,
  responseTolerance: 0.5,
  strongestSubjects: [],
  weakestSubjects: [],
  preferredExplanationDepth: 0.6,
  needsFrequentExamples: true,
  adaptationHistory: []
}

export async function run() {
  const features = learningPreferenceFeatures(profile)
  let simplerModel: NeuralPreferenceModelState | null = null
  for (let index = 0; index < 6; index++) {
    simplerModel = trainNeuralPreferenceModel(simplerModel, features, 'simpler', `simple-${index}`, index + 1)
  }
  const simpler = predictNeuralPreference(simplerModel, features)
  assert(simpler?.style === 'simpler', 'Repeated simpler-answer feedback must train a simpler preference')
  assert((simpler?.confidence || 0) >= 0.58, 'A learned preference must meet the confidence threshold')

  const duplicate = trainNeuralPreferenceModel(simplerModel, features, 'more_detail', 'simple-5', 99)
  assert(duplicate.samples === 6, 'A retried feedback event must not train the model twice')

  let detailedModel: NeuralPreferenceModelState | null = null
  for (let index = 0; index < 6; index++) {
    detailedModel = trainNeuralPreferenceModel(detailedModel, features, 'more_detail', `detail-${index}`, index + 1)
  }
  const detailed = predictNeuralPreference(detailedModel, features)
  assert(detailed?.style === 'more_detail', 'Repeated detailed-answer feedback must train a detailed preference')

  const prediction = await predictBeforeResponse('Explain this idea.', profile, undefined, simplerModel)
  assert(prediction.learnedPreference === 'simpler', 'A trained learner preference must be considered before a response')
  assert(prediction.recommendation === 'simplify', 'A learned simpler preference should influence the response recommendation')
  const adjusted = adjustDecisionWithPrediction({
    teachingMode: 'conceptual_teaching',
    explanationDepth: 0.7,
    pacing: 'balanced',
    exampleDensity: 0.4,
    challengeLevel: 0.4,
    simplificationIntensity: 0.2
  }, prediction)
  assert(adjusted.explanationDepth <= 0.5, 'The learned preference must affect prompt depth')

  const insufficient = trainNeuralPreferenceModel(null, features, 'simpler', 'one-sample')
  assert(predictNeuralPreference(insufficient, features) === null, 'Sparse feedback must not produce a confident preference')

  console.log('[PASS] neural preference model')
}

if (require.main === module) {
  run().then(() => process.exit(0)).catch((error) => { console.error('[FAIL] neural preference model', error); process.exit(1) })
}
