import Groq, { toFile } from 'groq-sdk'

type TranscriptionClient = {
  audio: {
    transcriptions: {
      create: (options: {
        file: File
        model: 'whisper-large-v3-turbo'
        language: 'en'
        response_format: 'json'
      }) => Promise<{ text?: string }>
    }
  }
}

type VoiceTranscriptionDependencies = {
  apiKey?: string
  client?: TranscriptionClient
}

const AUDIO_EXTENSIONS: Record<string, string> = {
  'audio/flac': 'flac',
  'audio/mp4': 'mp4',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/webm': 'webm',
  'audio/x-wav': 'wav'
}

export function normalizeAudioMimeType(mimeType: string) {
  return mimeType.split(';', 1)[0].trim().toLowerCase()
}

export function getAudioFileExtension(mimeType: string) {
  return AUDIO_EXTENSIONS[normalizeAudioMimeType(mimeType)]
}

export class VoiceTranscriptionService {
  private client: TranscriptionClient | null
  private apiKey?: string

  constructor(dependencies: VoiceTranscriptionDependencies = {}) {
    this.apiKey = dependencies.apiKey
    this.client = dependencies.client || null
  }

  private getClient() {
    if (this.client) return this.client
    const apiKey = this.apiKey ?? process.env.GROQ_API_KEY ?? ''
    if (!apiKey) throw new Error('Voice transcription is not configured.')
    this.client = new Groq({ apiKey, timeout: 20_000, maxRetries: 0 }) as unknown as TranscriptionClient
    return this.client
  }

  async transcribe(buffer: Buffer, extension: string, mimeType: string) {
    if (!buffer.length) throw new Error('The recording is empty.')

    const client = this.getClient()
    const file = await toFile(buffer, `voice.${extension}`, { type: normalizeAudioMimeType(mimeType) })
    const result = await client.audio.transcriptions.create({
      file,
      model: 'whisper-large-v3-turbo',
      language: 'en',
      response_format: 'json'
    })
    const transcript = typeof result.text === 'string' ? result.text.trim() : ''
    if (!transcript) throw new Error('No speech was detected in the recording.')
    return transcript.slice(0, 4000)
  }
}

export default new VoiceTranscriptionService()
