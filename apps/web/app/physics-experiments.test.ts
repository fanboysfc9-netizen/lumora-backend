import assert from 'assert'
import { applyExperimentParams, experimentById } from './physics-experiments'

export function run() {
  const lens = experimentById('thin-lens')
  const lensState = applyExperimentParams(lens, { focalLength: 10, objectDistance: 30 })
  const lensReadouts = Object.fromEntries(lens.readouts(lensState).map((item) => [item.label, item.value]))
  assert.strictEqual(lensReadouts['Image distance'], '15.00 cm')
  assert.strictEqual(lensReadouts.Magnification, '-0.50')
  assert.strictEqual(lensReadouts.Image, 'Real and inverted')

  const doppler = experimentById('doppler-effect')
  const dopplerState = applyExperimentParams(doppler, { frequency: 440, sourceSpeed: 25, observerSpeed: 0 })
  const dopplerReadouts = Object.fromEntries(doppler.readouts(dopplerState).map((item) => [item.label, item.value]))
  assert.strictEqual(dopplerReadouts['Observed frequency'], '474.6 Hz')
  assert.strictEqual(dopplerReadouts['Wavelength ahead'], '0.72 m')

  const extremeDopplerState = applyExperimentParams(doppler, { frequency: 100, sourceSpeed: 80, observerSpeed: 80 })
  assert.ok(doppler.readouts(extremeDopplerState).every((item) => !item.value.includes('NaN') && !item.value.includes('Infinity')))
}

if (require.main === module) run()
