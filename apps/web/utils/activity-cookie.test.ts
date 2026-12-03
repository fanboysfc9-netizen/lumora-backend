import assert from 'assert'
import {
  activityCookie,
  consentCookie,
  readActivityTracking,
  recordActivity
} from './activity-cookie'

export function run() {
  const consent = consentCookie(true, true).split(';')[0]
  const snapshot = recordActivity({
    chats: 0,
    studySessions: 0,
    simulations: 0
  }, 'study')
  const activity = activityCookie(snapshot, true).split(';')[0]
  const tracking = readActivityTracking(`${consent}; ${activity}`)
  assert.strictEqual(tracking.enabled, true)
  assert.deepStrictEqual(tracking.snapshot, {
    chats: 0,
    studySessions: 1,
    simulations: 0
  })

  assert.strictEqual(readActivityTracking(activity).enabled, false, 'Activity must remain off without consent')
  assert.deepStrictEqual(readActivityTracking(`${consent}; lumora_activity=invalid`).snapshot, {
    chats: 0,
    studySessions: 0,
    simulations: 0
  })
  assert.deepStrictEqual(recordActivity({ chats: 1_000_000, studySessions: 0, simulations: 0 }, 'chat').chats, 1_000_000)
  assert.deepStrictEqual(Object.keys(tracking.snapshot).sort(), ['chats', 'simulations', 'studySessions'].sort())
}

if (require.main === module) run()
