import { createClient, SupabaseClient } from '@supabase/supabase-js'
import {
  isNeuralPreferenceModelState,
  NeuralPreferenceModelState,
  PreferenceStyle,
  predictNeuralPreference
} from 'core/cortex-adapt/neuralPreferenceModel'

export type AdaptiveAuth = { userId: string; accessToken: string }
type LearnerProfileRow = { neuro_state?: unknown } | null

function createUserClient(auth: AdaptiveAuth): SupabaseClient {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error('Adaptive learning storage is not configured')
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${auth.accessToken}` } }
  })
}

function readModel(row: LearnerProfileRow): NeuralPreferenceModelState | null {
  const neuroState = row?.neuro_state
  if (!neuroState || typeof neuroState !== 'object' || Array.isArray(neuroState)) return null
  const model = (neuroState as Record<string, unknown>).answerPreferenceModel
  return isNeuralPreferenceModelState(model) ? model : null
}

export async function getLearnerPreferenceModel(auth: AdaptiveAuth): Promise<NeuralPreferenceModelState | null> {
  const { data, error } = await createUserClient(auth)
    .from('learning_profiles')
    .select('neuro_state')
    .eq('user_id', auth.userId)
    .maybeSingle()
  if (error) throw error
  return readModel(data as LearnerProfileRow)
}

export async function saveLearnerPreferenceModel(auth: AdaptiveAuth, model: NeuralPreferenceModelState) {
  const client = createUserClient(auth)
  const { data, error: readError } = await client
    .from('learning_profiles')
    .select('neuro_state')
    .eq('user_id', auth.userId)
    .maybeSingle()
  if (readError) throw readError

  const existingNeuroState = data?.neuro_state && typeof data.neuro_state === 'object' && !Array.isArray(data.neuro_state)
    ? data.neuro_state as Record<string, unknown>
    : {}
  const neuroState = { ...existingNeuroState, answerPreferenceModel: model }

  if (data) {
    const { error } = await client
      .from('learning_profiles')
      .update({ neuro_state: neuroState })
      .eq('user_id', auth.userId)
    if (error) throw error
    return
  }

  const { error } = await client
    .from('learning_profiles')
    .insert({ user_id: auth.userId, neuro_state: neuroState })
  if (error?.code === '23505') {
    const { error: retryError } = await client
      .from('learning_profiles')
      .update({ neuro_state: neuroState })
      .eq('user_id', auth.userId)
    if (retryError) throw retryError
    return
  }
  if (error) throw error
}

export function learnerPreferenceSummary(model: NeuralPreferenceModelState | null) {
  const latestFeatures = model?.examples[model.examples.length - 1]?.features || []
  const prediction = predictNeuralPreference(model, latestFeatures)
  return {
    style: prediction?.style || null,
    confidence: prediction?.confidence || 0,
    trainingExamples: model?.samples || 0
  }
}

export function selectedPreferenceStyle(selected: 'original' | 'alternative', alternativeStyle: PreferenceStyle): PreferenceStyle {
  if (selected === 'alternative') return alternativeStyle
  return alternativeStyle === 'simpler' ? 'more_detail' : 'simpler'
}
