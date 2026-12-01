import assert from 'assert'
import {
  getAudioFileExtension,
  normalizeAudioMimeType,
  VoiceTranscriptionService
} from '../services/voice-transcription.service'

async function run() {
  assert.equal(normalizeAudioMimeType('audio/webm;codecs=opus'), 'audio/webm')
  assert.equal(getAudioFileExtension('audio/webm;codecs=opus'), 'webm')
  assert.equal(getAudioFileExtension('text/plain'), undefined)

  let called = false
  const service = new VoiceTranscriptionService({
    apiKey: 'test-key',
    client: {
      audio: {
        transcriptions: {
          create: async (request) => {
            called = true
            assert.equal(request.model, 'whisper-large-v3-turbo')
            assert.equal(request.language, 'en')
            assert.equal(request.response_format, 'json')
            assert.equal(request.file.type, 'audio/webm')
            return { text: '  Hello, Cognita.  ' }
          }
        }
      }
    }
  })
  assert.equal(await service.transcribe(Buffer.from('audio'), 'webm', 'audio/webm;codecs=opus'), 'Hello, Cognita.')
  assert.equal(called, true)

  const noKey = new VoiceTranscriptionService({ apiKey: '' })
  await assert.rejects(() => noKey.transcribe(Buffer.from('audio'), 'webm', 'audio/webm'), /not configured/)

  const noSpeech = new VoiceTranscriptionService({
    client: { audio: { transcriptions: { create: async () => ({ text: '  ' }) } } }
  })
  await assert.rejects(() => noSpeech.transcribe(Buffer.from('audio'), 'webm', 'audio/webm'), /No speech/)

  console.log('[PASS] Voice transcription service contracts')
}

if (require.main === module) run().catch((error) => { console.error(error); process.exitCode = 1 })
