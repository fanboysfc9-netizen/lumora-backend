import { LearningProfile } from './types'

export type PreferenceStyle = 'simpler' | 'more_detail'
export type PreferenceExample = { features: number[]; target: 0 | 1 }
export type NeuralPreferenceModelState = {
  version: 1
  samples: number
  inputWeights: number[][]
  hiddenBias: number[]
  outputWeights: number[][]
  outputBias: number[]
  examples: PreferenceExample[]
  feedbackIds: string[]
  updatedAt: number
}

export type NeuralPreferencePrediction = {
  style: PreferenceStyle
  confidence: number
  simplerProbability: number
  trainingExamples: number
}

const INPUT_SIZE = 6
const HIDDEN_SIZE = 5
const OUTPUT_SIZE = 2
const MAX_EXAMPLES = 40
const MAX_FEEDBACK_IDS = 64
const TRAINING_EPOCHS = 8
const LEARNING_RATE = 0.08

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : 0))
}

export function learningPreferenceFeatures(profile: Partial<LearningProfile>): number[] {
  return [
    clamp(profile.confusionScore ?? 0),
    clamp(profile.confidenceScore ?? 0.5),
    clamp(profile.engagementScore ?? 0.5),
    clamp(profile.preferredExplanationDepth ?? 0.6),
    profile.needsFrequentExamples ? 1 : 0,
    clamp(profile.responseTolerance ?? 0.5)
  ]
}

function createInitialState(): NeuralPreferenceModelState {
  return {
    version: 1,
    samples: 0,
    inputWeights: Array.from({ length: HIDDEN_SIZE }, (_, hidden) =>
      Array.from({ length: INPUT_SIZE }, (_, input) => Math.sin((hidden + 1) * (input + 1)) * 0.08)
    ),
    hiddenBias: Array.from({ length: HIDDEN_SIZE }, () => 0),
    outputWeights: Array.from({ length: OUTPUT_SIZE }, (_, output) =>
      Array.from({ length: HIDDEN_SIZE }, (_, hidden) => Math.cos((output + 1) * (hidden + 1)) * 0.08)
    ),
    outputBias: Array.from({ length: OUTPUT_SIZE }, () => 0),
    examples: [],
    feedbackIds: [],
    updatedAt: Date.now()
  }
}

function isFiniteVector(value: unknown, length: number, minimum = -5, maximum = 5): value is number[] {
  return Array.isArray(value) && value.length === length &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item) && item >= minimum && item <= maximum)
}

export function isNeuralPreferenceModelState(value: unknown): value is NeuralPreferenceModelState {
  if (!value || typeof value !== 'object') return false
  const state = value as NeuralPreferenceModelState
  return state.version === 1 &&
    Number.isInteger(state.samples) && state.samples >= 0 && state.samples <= MAX_EXAMPLES &&
    Array.isArray(state.inputWeights) && state.inputWeights.length === HIDDEN_SIZE &&
    state.inputWeights.every((row) => isFiniteVector(row, INPUT_SIZE)) &&
    isFiniteVector(state.hiddenBias, HIDDEN_SIZE) &&
    Array.isArray(state.outputWeights) && state.outputWeights.length === OUTPUT_SIZE &&
    state.outputWeights.every((row) => isFiniteVector(row, HIDDEN_SIZE)) &&
    isFiniteVector(state.outputBias, OUTPUT_SIZE) &&
    Array.isArray(state.examples) && state.examples.length === state.samples &&
    state.examples.every((example) =>
      Boolean(example) && isFiniteVector(example.features, INPUT_SIZE, 0, 1) &&
      (example.target === 0 || example.target === 1)
    ) &&
    Array.isArray(state.feedbackIds) && state.feedbackIds.length <= MAX_FEEDBACK_IDS &&
    state.feedbackIds.every((id) => typeof id === 'string' && id.length <= 120) &&
    Number.isFinite(state.updatedAt)
}

function forward(state: NeuralPreferenceModelState, features: number[]) {
  const hidden = state.inputWeights.map((weights, index) => {
    const sum = weights.reduce((total, weight, input) => total + weight * features[input], state.hiddenBias[index])
    return Math.tanh(sum)
  })
  const logits = state.outputWeights.map((weights, index) =>
    weights.reduce((total, weight, hiddenIndex) => total + weight * hidden[hiddenIndex], state.outputBias[index])
  )
  const maximum = Math.max(...logits)
  const exponentials = logits.map((value) => Math.exp(value - maximum))
  const denominator = exponentials.reduce((total, value) => total + value, 0)
  return { hidden, probabilities: exponentials.map((value) => value / denominator) }
}

function trainExample(state: NeuralPreferenceModelState, example: PreferenceExample) {
  const { hidden, probabilities } = forward(state, example.features)
  const outputGradients = probabilities.map((probability, index) => probability - (index === example.target ? 1 : 0))
  const hiddenGradients = state.hiddenBias.map((_, hiddenIndex) => {
    const downstream = outputGradients.reduce(
      (total, gradient, outputIndex) => total + gradient * state.outputWeights[outputIndex][hiddenIndex],
      0
    )
    return downstream * (1 - hidden[hiddenIndex] * hidden[hiddenIndex])
  })

  for (let output = 0; output < OUTPUT_SIZE; output++) {
    for (let hiddenIndex = 0; hiddenIndex < HIDDEN_SIZE; hiddenIndex++) {
      state.outputWeights[output][hiddenIndex] = clamp(
        state.outputWeights[output][hiddenIndex] - LEARNING_RATE * outputGradients[output] * hidden[hiddenIndex],
        -5,
        5
      )
    }
    state.outputBias[output] = clamp(state.outputBias[output] - LEARNING_RATE * outputGradients[output], -5, 5)
  }

  for (let hiddenIndex = 0; hiddenIndex < HIDDEN_SIZE; hiddenIndex++) {
    for (let input = 0; input < INPUT_SIZE; input++) {
      state.inputWeights[hiddenIndex][input] = clamp(
        state.inputWeights[hiddenIndex][input] - LEARNING_RATE * hiddenGradients[hiddenIndex] * example.features[input],
        -5,
        5
      )
    }
    state.hiddenBias[hiddenIndex] = clamp(state.hiddenBias[hiddenIndex] - LEARNING_RATE * hiddenGradients[hiddenIndex], -5, 5)
  }
}

export function trainNeuralPreferenceModel(
  current: unknown,
  features: number[],
  style: PreferenceStyle,
  feedbackId?: string,
  now = Date.now()
): NeuralPreferenceModelState {
  const state = isNeuralPreferenceModelState(current)
    ? {
        ...current,
        inputWeights: current.inputWeights.map((row) => [...row]),
        hiddenBias: [...current.hiddenBias],
        outputWeights: current.outputWeights.map((row) => [...row]),
        outputBias: [...current.outputBias],
        examples: current.examples.map((example) => ({ features: [...example.features], target: example.target })),
        feedbackIds: [...current.feedbackIds]
      }
    : createInitialState()

  const cleanFeedbackId = feedbackId?.trim().slice(0, 120)
  if (cleanFeedbackId && state.feedbackIds.includes(cleanFeedbackId)) return state

  const example: PreferenceExample = {
    features: Array.from({ length: INPUT_SIZE }, (_, index) => clamp(features[index] ?? 0.5)),
    target: style === 'simpler' ? 0 : 1
  }
  state.examples = [...state.examples, example].slice(-MAX_EXAMPLES)
  state.samples = state.examples.length
  if (cleanFeedbackId) {
    state.feedbackIds = [...state.feedbackIds, cleanFeedbackId].slice(-MAX_FEEDBACK_IDS)
  }

  for (let epoch = 0; epoch < TRAINING_EPOCHS; epoch++) {
    for (const trainingExample of state.examples) trainExample(state, trainingExample)
  }
  state.updatedAt = now
  return state
}

export function predictNeuralPreference(
  current: unknown,
  features: number[]
): NeuralPreferencePrediction | null {
  if (!isNeuralPreferenceModelState(current) || current.samples < 3) return null
  const normalizedFeatures = Array.from({ length: INPUT_SIZE }, (_, index) => clamp(features[index] ?? 0.5))
  const [simplerProbability, detailedProbability] = forward(current, normalizedFeatures).probabilities
  const style = simplerProbability >= detailedProbability ? 'simpler' : 'more_detail'
  const confidence = Math.max(simplerProbability, detailedProbability)
  if (confidence < 0.58) return null
  return {
    style,
    confidence,
    simplerProbability,
    trainingExamples: current.samples
  }
}

export default { learningPreferenceFeatures, trainNeuralPreferenceModel, predictNeuralPreference, isNeuralPreferenceModelState }
