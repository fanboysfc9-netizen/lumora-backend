import assert from 'assert'
import { learningCanvasExperimentForPrompt } from './learning-canvas'
import { EXPERIMENTS } from './physics-experiments'

export function run() {
  assert.strictEqual(learningCanvasExperimentForPrompt('Can you explain calculus derivatives?'), 'calculus-derivative')
  assert.strictEqual(learningCanvasExperimentForPrompt('Show me the area under this curve using integration'), 'calculus-integral')
  assert.strictEqual(learningCanvasExperimentForPrompt('How do covalent and ionic bonds differ?'), 'bonding')
  assert.strictEqual(learningCanvasExperimentForPrompt('What happens to sound when the source moves?'), 'doppler-effect')
  assert.strictEqual(learningCanvasExperimentForPrompt('Explain the Doppler effect for a moving sound source'), 'doppler-effect')
  assert.strictEqual(learningCanvasExperimentForPrompt('Explain Le Chatelier’s principle'), 'equilibrium')
  for (const prompt of ['Explain limits in calculus', 'What is chemical equilibrium?', 'How does osmosis work?', 'Explain Bohr’s atomic model']) {
    const experimentId = learningCanvasExperimentForPrompt(prompt)
    assert.ok(EXPERIMENTS.some((experiment) => experiment.id === experimentId), `Unknown canvas experiment for "${prompt}"`)
  }
}

if (require.main === module) run()
