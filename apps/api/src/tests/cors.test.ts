import assert from 'assert'
import { getAllowedOrigins, isOriginAllowed, parseAllowedOrigins } from '../cors'

const originalFrontendUrl = process.env.FRONTEND_URL
const originalAllowedOrigins = process.env.ALLOWED_ORIGINS
const originalFirebaseProject = process.env.FIREBASE_PROJECT
const originalFirebaseProjectId = process.env.FIREBASE_PROJECT_ID

function restoreEnv() {
  if (originalFrontendUrl === undefined) delete process.env.FRONTEND_URL
  else process.env.FRONTEND_URL = originalFrontendUrl

  if (originalAllowedOrigins === undefined) delete process.env.ALLOWED_ORIGINS
  else process.env.ALLOWED_ORIGINS = originalAllowedOrigins

  if (originalFirebaseProject === undefined) delete process.env.FIREBASE_PROJECT
  else process.env.FIREBASE_PROJECT = originalFirebaseProject

  if (originalFirebaseProjectId === undefined) delete process.env.FIREBASE_PROJECT_ID
  else process.env.FIREBASE_PROJECT_ID = originalFirebaseProjectId
}

function assertAllowedProductionOrigin() {
  process.env.FRONTEND_URL = 'https://lumora-web.vercel.app'
  delete process.env.ALLOWED_ORIGINS
  delete process.env.FIREBASE_PROJECT

  const allowed = getAllowedOrigins()
  assert.ok(isOriginAllowed('https://lumora-web.vercel.app', allowed), 'Configured production origin should be allowed')
}

function assertRejectsUntrustedOrigin() {
  delete process.env.FRONTEND_URL
  delete process.env.ALLOWED_ORIGINS
  delete process.env.FIREBASE_PROJECT
  delete process.env.FIREBASE_PROJECT_ID

  const allowed = getAllowedOrigins()
  assert.strictEqual(isOriginAllowed('https://evil.example', allowed), false, 'Untrusted origin should be rejected')
}

function assertAllowsProductionFirebaseHosting() {
  delete process.env.FRONTEND_URL
  delete process.env.ALLOWED_ORIGINS
  delete process.env.FIREBASE_PROJECT
  delete process.env.FIREBASE_PROJECT_ID

  const allowed = getAllowedOrigins()
  assert.ok(isOriginAllowed('https://lumora-cognita.web.app', allowed), 'Production Firebase Hosting origin should be allowed')
  assert.ok(isOriginAllowed('https://lumora-cognita.firebaseapp.com', allowed), 'Production Firebase app origin should be allowed')
}

function assertPreservesExistingOrigins() {
  process.env.FIREBASE_PROJECT = 'demoapp'
  delete process.env.FIREBASE_PROJECT_ID
  delete process.env.FRONTEND_URL
  delete process.env.ALLOWED_ORIGINS

  const allowed = getAllowedOrigins()
  assert.ok(isOriginAllowed('http://localhost:3000', allowed), 'Development localhost origin must remain allowed')
  assert.ok(isOriginAllowed('http://127.0.0.1:4000', allowed), '127.0.0.1 localhost origin must remain allowed')
  assert.ok(isOriginAllowed('https://demoapp.web.app', allowed), 'Firebase web origin must remain allowed')
  assert.ok(isOriginAllowed('https://demoapp.firebaseapp.com', allowed), 'Firebase app origin must remain allowed')
}

function assertSupportsDocumentedFirebaseProjectId() {
  delete process.env.FIREBASE_PROJECT
  process.env.FIREBASE_PROJECT_ID = 'documented-project'
  delete process.env.FRONTEND_URL
  delete process.env.ALLOWED_ORIGINS

  const allowed = getAllowedOrigins()
  assert.ok(isOriginAllowed('https://documented-project.web.app', allowed), 'Documented Firebase project ID should determine its Hosting origin')
}

function assertParsesConfiguredOrigins() {
  process.env.ALLOWED_ORIGINS = 'https://one.example.com, https://two.example.com ,https://three.example.com/'
  assert.deepStrictEqual(parseAllowedOrigins(process.env.ALLOWED_ORIGINS), [
    'https://one.example.com',
    'https://two.example.com',
    'https://three.example.com'
  ])
}

try {
  assertAllowedProductionOrigin()
  assertRejectsUntrustedOrigin()
  assertAllowsProductionFirebaseHosting()
  assertPreservesExistingOrigins()
  assertSupportsDocumentedFirebaseProjectId()
  assertParsesConfiguredOrigins()
  console.log('CORS assertions passed')
} finally {
  restoreEnv()
}
