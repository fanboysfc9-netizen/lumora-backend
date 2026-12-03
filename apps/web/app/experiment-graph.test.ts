import assert from 'assert'
import { sampleExperimentResponse } from './experiment-graph'
import { experimentById } from './physics-experiments'

export function run() {
  const lens = experimentById('thin-lens')
  const points = sampleExperimentResponse(
    lens,
    { focalLength: 10, objectDistance: 30 },
    'objectDistance',
    'Image distance'
  )

  assert.strictEqual(points.length, 41)
  assert.ok(points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)))
  assert.ok(points[0].y > points[points.length - 1].y)
  assert.deepStrictEqual(sampleExperimentResponse(lens, {}, 'missing', 'Image distance'), [])
  assert.deepStrictEqual(sampleExperimentResponse(lens, {}, 'objectDistance', 'Image'), [])
}

if (require.main === module) run()
