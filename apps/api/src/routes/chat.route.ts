import { Router, Request, Response } from 'express'
import cognitaService from '../services/cognita.service'
import authenticateSupabaseRequest, { createOptionalSupabaseAuthMiddleware } from '../middleware/supabase-auth.middleware'
import supabaseChatService from '../services/supabase-chat.service'
import { mapClientMode } from '../services/chat-mode'
import { resolveLearningContext } from '../services/learning-context.service'
import multer from 'multer'
import { normalizeUpload } from '../services/multimodal.service'
import voiceTranscriptionService, { getAudioFileExtension } from '../services/voice-transcription.service'
import { getLearnerPreferenceModel, learnerPreferenceSummary } from '../services/adaptive-neural.service'

const router = Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: 15 * 1024 * 1024 } })
const voiceUpload = multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: 15 * 1024 * 1024 } })

const timingEnabled = process.env.DEBUG_TIMING === 'true'
function logTiming(stage: string, startedAt: number) {
  if (timingEnabled) console.debug('[chat.timing]', { stage, elapsedMs: Math.round(performance.now() - startedAt) })
}

type PublicChatResponse = {
  ok: true
  answer: string
  conversationId?: string
  mode: string
  assistant?: 'nira' | 'elara' | 'solara' | 'lumorax'
  provider?: 'gemini' | 'groq'
  model?: string
  fallbackUsed?: boolean
}

function toPublicChatResponse(result: {
  text?: unknown
  mode?: unknown
  assistant?: unknown
  provider?: unknown
  model?: unknown
  fallbackUsed?: unknown
}, conversationId?: string): PublicChatResponse {
  const assistant = result.assistant === 'nira' || result.assistant === 'elara' || result.assistant === 'solara' || result.assistant === 'lumorax'
    ? result.assistant
    : undefined
  const provider = result.provider === 'gemini' || result.provider === 'groq'
    ? result.provider
    : undefined
  const model = typeof result.model === 'string' && result.model.length <= 120
    ? result.model
    : undefined
  return {
    ok: true,
    answer: typeof result.text === 'string' ? result.text : '',
    ...(conversationId ? { conversationId } : {}),
    mode: typeof result.mode === 'string' ? result.mode : 'standard',
    ...(assistant ? { assistant } : {}),
    ...(provider ? { provider } : {}),
    ...(model ? { model } : {}),
    ...(typeof result.fallbackUsed === 'boolean' ? { fallbackUsed: result.fallbackUsed } : {})
  }
}

router.post('/alternative', createOptionalSupabaseAuthMiddleware(), async (req: Request, res: Response) => {
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : ''
  const responseStyle = req.body?.responseStyle
  if (!message || message.length > 4000) return res.status(400).json({ error: 'A message of 1-4000 characters is required.' })
  if (responseStyle !== 'simpler' && responseStyle !== 'more_detail') {
    return res.status(400).json({ error: 'Choose a supported answer style.' })
  }

  try {
    const userId = req.auth?.userId
    const conversationId = typeof req.body?.conversationId === 'string' ? req.body.conversationId : undefined
    const mode = mapClientMode(typeof req.body?.mode === 'string' ? req.body.mode : undefined)
    const conversationHistory = userId
      ? await supabaseChatService.getHistory({ userId, accessToken: req.auth!.accessToken }, conversationId, 12)
      : null
    const result = await cognitaService.handleMessage({
      userId,
      accessToken: req.auth?.accessToken,
      message,
      conversationId,
      mode,
      conversationHistory: conversationHistory?.history || [],
      responseStyle
    })
    return res.json(toPublicChatResponse(result))
  } catch (error: any) {
    console.error('chat.alternative error', { name: error?.name || 'Error' })
    return res.status(500).json({ error: 'That answer style is unavailable right now. Please try again.' })
  }
})

router.get('/feedback', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  try {
    const userId = req.auth?.userId
    if (!userId) return res.status(401).json({ error: 'authentication required' })
    const model = await getLearnerPreferenceModel(req.auth!)
    return res.json({ ok: true, preference: learnerPreferenceSummary(model) })
  } catch (error: any) {
    console.error('chat.feedback_profile error', {
      name: error?.name || 'Error',
      code: typeof error?.code === 'string' ? error.code : undefined,
      status: typeof error?.status === 'number' ? error.status : undefined
    })
    return res.status(503).json({ error: 'Your learning preferences could not be loaded right now.' })
  }
})

router.post('/feedback', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  const selected = req.body?.selected
  const alternativeStyle = req.body?.alternativeStyle
  if (selected !== 'original' && selected !== 'alternative') {
    return res.status(400).json({ error: 'Choose which answer was more helpful.' })
  }
  if (alternativeStyle !== 'simpler' && alternativeStyle !== 'more_detail') {
    return res.status(400).json({ error: 'Choose a supported answer style.' })
  }
  const feedbackId = req.body?.feedbackId
  if (feedbackId !== undefined && (typeof feedbackId !== 'string' || feedbackId.trim().length === 0 || feedbackId.length > 120)) {
    return res.status(400).json({ error: 'The feedback reference is invalid.' })
  }

  try {
    const userId = req.auth?.userId
    if (!userId) return res.status(401).json({ error: 'authentication required' })
    const result = await cognitaService.recordAnswerPreference({
      userId,
      accessToken: req.auth!.accessToken,
      selected,
      alternativeStyle,
      feedbackId: typeof feedbackId === 'string' ? feedbackId.trim() : undefined
    })
    return res.json({ ok: true, preferredExplanationDepth: result.preferredExplanationDepth, preference: result.preference })
  } catch (error: any) {
    console.error('chat.feedback error', { name: error?.name || 'Error' })
    return res.status(500).json({ error: 'Your answer preference could not be saved right now.' })
  }
})

router.post('/transcribe', createOptionalSupabaseAuthMiddleware(), (req, res, next) => {
  voiceUpload.single('audio')(req, res, (error) => {
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'That voice recording is too large to process.' })
    if (error) return res.status(400).json({ error: 'That voice recording could not be uploaded.' })
    next()
  })
}, async (req: Request, res: Response) => {
  const audioFile = req.file
  if (!audioFile || !audioFile.size) return res.status(400).json({ error: 'Please record a voice message first.' })
  const extension = getAudioFileExtension(audioFile.mimetype)
  if (!extension) return res.status(415).json({ error: 'This audio format is not supported.' })

  try {
    const transcript = await voiceTranscriptionService.transcribe(audioFile.buffer, extension, audioFile.mimetype)
    return res.json({ ok: true, transcript })
  } catch (error: any) {
    console.error('chat.transcribe error', { name: error?.name || 'Error', status: error?.status || error?.statusCode })
    return res.status(503).json({ error: 'Voice transcription is unavailable right now. Please try again.' })
  }
})

router.post('/', createOptionalSupabaseAuthMiddleware(), async (req: Request, res: Response) => {
  const requestStartedAt = performance.now()
  try {
    const { message, conversationId } = req.body
    const clientMessage = typeof req.body?.clientMessage === 'string' && req.body.clientMessage.trim()
      ? req.body.clientMessage.trim().slice(0, 4000)
      : message
    const userId = req.auth?.userId
    if (!message) return res.status(400).json({ error: 'message is required' })
    const bodyMode = req.body?.mode as string | undefined
    const mappedMode = mapClientMode(bodyMode)
    const contextStartedAt = performance.now()
    const submittedContext = typeof req.body?.projectContext === 'string' ? JSON.parse(req.body.projectContext || '{}') : req.body?.projectContext
    const learningContext = userId
      ? await resolveLearningContext({ userId, accessToken: req.auth!.accessToken }, req.body?.learningContext || submittedContext)
      : null
    logTiming('learning_context', contextStartedAt)

    const modelStartedAt = performance.now()
    const conversationHistory = userId
      ? await supabaseChatService.getHistory({ userId, accessToken: req.auth!.accessToken }, conversationId, 12)
      : null
    const result = await cognitaService.handleMessage({ userId, accessToken: req.auth?.accessToken, message, conversationId, mode: mappedMode, learningContext, conversationHistory: conversationHistory?.history || [] })
    logTiming('model_and_adaptation', modelStartedAt)
    if (!userId) {
      logTiming('response', requestStartedAt)
      return res.json(toPublicChatResponse(result))
    }

    const persistenceStartedAt = performance.now()
    const persistedConversationId = await supabaseChatService.persistExchange(
      { userId, accessToken: req.auth!.accessToken },
      conversationId,
      [
        { role: 'user', content: clientMessage, mode: mappedMode },
        { role: 'assistant', content: result.text || '', mode: mappedMode }
      ]
    )
    logTiming('persistence', persistenceStartedAt)
    logTiming('response', requestStartedAt)
    return res.json(toPublicChatResponse(result, persistedConversationId))
  } catch (err: any) {
    console.error('chat.route error', { name: err?.name || 'Error' })
    return res.status(500).json({ error: 'Something went wrong while preparing your response. Please try again.' })
  }
})

router.post('/multimodal', createOptionalSupabaseAuthMiddleware(), (req, res, next) => {
  upload.single('attachment')(req, res, (error) => {
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'That file is too large to process.' })
    if (error) return res.status(400).json({ error: 'That attachment could not be uploaded.' })
    next()
  })
}, async (req: Request, res: Response) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Please choose an attachment first.' })
    const attachment = await normalizeUpload(req.file)
    const userId = req.auth?.userId
    const mappedMode = mapClientMode(req.body?.mode as string | undefined)
    const submittedContext = typeof req.body?.projectContext === 'string' ? JSON.parse(req.body.projectContext || '{}') : req.body?.projectContext
    const learningContext = userId
      ? await resolveLearningContext({ userId, accessToken: req.auth!.accessToken }, req.body?.learningContext || submittedContext)
      : null
    const clientMessage = typeof req.body?.clientMessage === 'string' && req.body.clientMessage.trim()
      ? req.body.clientMessage.trim().slice(0, 4000)
      : `${attachment.filename}${req.body?.message ? `: ${String(req.body.message).slice(0, 4000)}` : ''}`
    const result = await cognitaService.handleMultimodalMessage({
      userId,
      accessToken: req.auth?.accessToken,
      message: typeof req.body?.message === 'string' ? req.body.message.slice(0, 4000) : '',
      conversationId: typeof req.body?.conversationId === 'string' ? req.body.conversationId : undefined,
      mode: mappedMode,
      learningContext,
      attachment
    })
    if (!userId) return res.json(toPublicChatResponse(result))
    const persistedConversationId = await supabaseChatService.persistExchange(
      { userId, accessToken: req.auth!.accessToken },
      req.body?.conversationId,
      [
        { role: 'user', content: clientMessage, mode: mappedMode },
        { role: 'assistant', content: result.text || '', mode: mappedMode }
      ]
    )
    return res.json(toPublicChatResponse(result, persistedConversationId))
  } catch (error: any) {
    const safetyUnavailable = error?.message === 'Image safety checks are temporarily unavailable. Please try again later.'
    const message = safetyUnavailable
      ? error.message
      : error?.message === 'That image contains content that cannot be processed in this learning app.' || error?.message === 'That file type is not supported.' || error?.message === 'That file is too large to process.' || error?.message === 'That document does not contain readable text.' || error?.message === 'That image could not be read.' || error?.message === 'The image could not be analyzed right now.'
      ? error.message
      : 'Something went wrong while analyzing that attachment. Please try again.'
    return res.status(safetyUnavailable ? 503 : error?.message === 'That image contains content that cannot be processed in this learning app.' ? 422 : 400).json({ error: message })
  }
})


router.get('/history', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  try {
    const userId = req.auth?.userId
    const conversationId = req.query.conversationId ? String(req.query.conversationId) : undefined
    if (!userId) return res.status(401).json({ error: 'authentication required' })
    const history = await supabaseChatService.getHistory({ userId, accessToken: req.auth!.accessToken }, conversationId, 200)
    return res.json({ ok: true, ...history })
  } catch (err: any) {
    console.error('history error', err)
    return res.status(500).json({ error: err?.message || 'internal error' })
  }
})

router.get('/conversations', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  try {
    return res.json({ ok: true, conversations: await supabaseChatService.listConversations(req.auth!, String(req.query.search || '')) })
  } catch (err: any) {
    console.error('conversation list error', err)
    return res.status(500).json({ error: 'conversations unavailable' })
  }
})

router.patch('/conversations/:conversationId', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  try {
    const conversation = await supabaseChatService.renameConversation(req.auth!, req.params.conversationId, String(req.body?.title || ''))
    return res.json({ ok: true, conversation })
  } catch (err: any) {
    const status = err?.message === 'conversation not found' ? 404 : 400
    return res.status(status).json({ error: err?.message || 'conversation update failed' })
  }
})

router.delete('/conversations/:conversationId', authenticateSupabaseRequest, async (req: Request, res: Response) => {
  try {
    await supabaseChatService.deleteConversation(req.auth!, req.params.conversationId)
    return res.status(204).send()
  } catch (err: any) {
    return res.status(err?.message === 'conversation not found' ? 404 : 500).json({ error: err?.message || 'conversation deletion failed' })
  }
})

export default router
