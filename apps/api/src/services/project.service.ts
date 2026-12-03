import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { VerifiedAuth } from './account.service'

export type ProjectInput = { title: string; description?: string; subject?: string; goal?: string; deadline?: string; status?: string; progress_percent?: number }
export type StudyPlanTopic = { week_number: number; title: string; lesson?: string; exercise?: string; sort_order?: number }
export type StudyPlanInput = {
  title: string
  objective?: string
  subject: string
  learner_level?: string
  estimated_duration?: string
  schedule?: string
  available_time?: string
  deadline?: string
  project_id?: string
  status?: string
  topics: StudyPlanTopic[]
}

function client(auth: VerifiedAuth): SupabaseClient {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) throw new Error('Supabase project storage is not configured')
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${auth.accessToken}` } }
  })
}

function requiredText(value: unknown, field: string) {
  const text = String(value || '').trim()
  if (!text) throw new Error(`${field} is required`)
  return text
}

function projectStatus(value: unknown) {
  const status = String(value || 'active').trim().toLowerCase()
  if (!['active', 'completed', 'archived'].includes(status)) throw new Error('project status is invalid')
  return status
}

function progress(value: unknown) {
  return Math.max(0, Math.min(100, Number(value) || 0))
}

export async function listProjects(auth: VerifiedAuth) {
  const { data, error } = await client(auth).from('projects').select('*').eq('user_id', auth.userId).neq('status', 'archived').order('updated_at', { ascending: false })
  if (error) throw error
  return data || []
}

export async function createProject(auth: VerifiedAuth, input: ProjectInput) {
  const { data, error } = await client(auth).from('projects').insert({
    user_id: auth.userId,
    title: requiredText(input.title, 'title'),
    description: String(input.description || '').trim(),
    subject: String(input.subject || '').trim(),
    goal: String(input.goal || input.description || '').trim(),
    deadline: input.deadline || null,
    status: projectStatus(input.status),
    progress_percent: progress(input.progress_percent)
  }).select('*').single()
  if (error) throw error
  return data
}

export async function updateProject(auth: VerifiedAuth, projectId: string, input: Partial<ProjectInput>) {
  const patch: Record<string, unknown> = {}
  if (input.title !== undefined) patch.title = requiredText(input.title, 'title')
  if (input.description !== undefined) patch.description = String(input.description || '').trim()
  if (input.subject !== undefined) patch.subject = String(input.subject || '').trim()
  if (input.goal !== undefined) patch.goal = String(input.goal || '').trim()
  if (input.deadline !== undefined) patch.deadline = input.deadline || null
  if (input.status !== undefined) patch.status = projectStatus(input.status)
  if (input.progress_percent !== undefined) patch.progress_percent = progress(input.progress_percent)
  const { data, error } = await client(auth).from('projects').update(patch).eq('id', projectId).eq('user_id', auth.userId).select('*').maybeSingle()
  if (error) throw error
  if (!data) throw new Error('project not found')
  return data
}

export async function deleteProject(auth: VerifiedAuth, projectId: string) {
  const { data, error } = await client(auth).from('projects').update({ status: 'archived' }).eq('id', projectId).eq('user_id', auth.userId).select('id').maybeSingle()
  if (error) throw error
  if (!data) throw new Error('project not found')
}

export async function getProject(auth: VerifiedAuth, projectId: string) {
  const { data, error } = await client(auth).from('projects').select('*').eq('id', projectId).eq('user_id', auth.userId).maybeSingle()
  if (error) throw error
  return data
}

export async function listStudyPlans(auth: VerifiedAuth) {
  const { data, error } = await client(auth).from('study_plans').select('*,study_plan_topics(*)').eq('user_id', auth.userId).neq('status', 'archived').order('updated_at', { ascending: false })
  if (error) throw error
  return data || []
}

function normalizeTopics(topics: StudyPlanTopic[]) {
  if (!Array.isArray(topics) || topics.length < 1 || topics.length > 50) throw new Error('study plan must contain 1 to 50 topics')
  return topics.map((topic, index) => ({
    week_number: Math.max(1, Number(topic.week_number) || 1),
    title: requiredText(topic.title, 'topic title').slice(0, 120),
    lesson: String(topic.lesson || '').trim().slice(0, 500),
    exercise: String(topic.exercise || '').trim().slice(0, 500),
    sort_order: index
  }))
}

export async function createStudyPlan(auth: VerifiedAuth, input: StudyPlanInput) {
  const topics = normalizeTopics(input.topics || [])
  const supabase = client(auth)
  const projectId = input.project_id || null
  if (projectId) {
    const { data: project, error: projectError } = await supabase.from('projects')
      .select('id').eq('id', projectId).eq('user_id', auth.userId).maybeSingle()
    if (projectError) throw projectError
    if (!project) throw new Error('project not found')
  }
  const planPayload = {
    user_id: auth.userId,
    project_id: projectId,
    title: requiredText(input.title, 'title'),
    objective: String(input.objective || '').trim(),
    subject: requiredText(input.subject, 'subject'),
    learner_level: String(input.learner_level || 'beginner').trim(),
    estimated_duration: String(input.estimated_duration || '').trim(),
    schedule: String(input.schedule || '').trim(),
    available_time: String(input.available_time || input.schedule || '').trim().slice(0, 80),
    deadline: input.deadline || null,
    status: 'active'
  }
  const { data: plan, error: planError } = await supabase.from('study_plans').insert(planPayload).select('*').single()
  if (planError) throw planError
  const topicRows = topics.map((topic) => ({
    study_plan_id: plan.id,
    week_number: topic.week_number,
    title: topic.title,
    lesson: topic.lesson,
    exercise: topic.exercise,
    sort_order: topic.sort_order
  }))
  if (topicRows.length) {
    const { error: topicsError } = await supabase.from('study_plan_topics').insert(topicRows)
    if (topicsError) throw topicsError
  }
  return getStudyPlan(auth, plan.id)
}

export async function getStudyPlan(auth: VerifiedAuth, planId: string) {
  const { data, error } = await client(auth).from('study_plans').select('*,study_plan_topics(*)').eq('id', planId).eq('user_id', auth.userId).maybeSingle()
  if (error) throw error
  return data
}

export async function updateStudyPlan(auth: VerifiedAuth, planId: string, input: Partial<StudyPlanInput>) {
  const patch: Record<string, unknown> = {}
  if (input.title !== undefined) patch.title = requiredText(input.title, 'title')
  if (input.objective !== undefined) patch.objective = String(input.objective || '').trim()
  if (input.subject !== undefined) patch.subject = requiredText(input.subject, 'subject')
  if (input.learner_level !== undefined) patch.learner_level = String(input.learner_level || 'beginner').trim()
  if (input.available_time !== undefined) patch.available_time = String(input.available_time || '').trim().slice(0, 80)
  if (input.schedule !== undefined) patch.schedule = String(input.schedule || '').trim()
  if (input.deadline !== undefined) patch.deadline = input.deadline || null
  if (input.status !== undefined) patch.status = projectStatus(input.status)
  const { data, error } = await client(auth).from('study_plans').update(patch).eq('id', planId).eq('user_id', auth.userId).select('*').maybeSingle()
  if (error) throw error
  if (!data) throw new Error('study plan not found')
  return getStudyPlan(auth, planId)
}

export async function completeStudyPlanTopic(auth: VerifiedAuth, topicId: string, completed: boolean) {
  const status = completed ? 'completed' : 'in_progress'
  const supabase = client(auth)
  const { data: ownedTopic, error: ownedTopicError } = await supabase.from('study_plan_topics').select('id,study_plan_id,study_plans!inner(user_id)').eq('id', topicId).eq('study_plans.user_id', auth.userId).maybeSingle()
  if (ownedTopicError) throw ownedTopicError
  if (!ownedTopic) throw new Error('topic not found')
  const { data, error } = await supabase.from('study_plan_topics').update({ completed, status, completed_at: completed ? new Date().toISOString() : null }).eq('id', topicId).select('*').single()
  if (error) throw error
  const { data: topics, error: topicError } = await supabase.from('study_plan_topics').select('completed,study_plan_id').eq('study_plan_id', data.study_plan_id)
  if (topicError) throw topicError
  const planStatus = topics?.length && topics.every((topic) => topic.completed) ? 'completed' : 'active'
  const { error: planUpdateError } = await supabase.from('study_plans')
    .update({ status: planStatus, updated_at: new Date().toISOString() })
    .eq('id', data.study_plan_id).eq('user_id', auth.userId)
  if (planUpdateError) throw planUpdateError
  return data
}

export async function deleteStudyPlan(auth: VerifiedAuth, planId: string) {
  const { data, error } = await client(auth).from('study_plans').update({ status: 'archived', updated_at: new Date().toISOString() }).eq('id', planId).eq('user_id', auth.userId).select('id').maybeSingle()
  if (error) throw error
  if (!data) throw new Error('study plan not found')
}

export default { listProjects, createProject, updateProject, deleteProject, getProject, listStudyPlans, createStudyPlan, updateStudyPlan, getStudyPlan, completeStudyPlanTopic, deleteStudyPlan }