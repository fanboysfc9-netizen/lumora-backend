import { applyExperimentParams, Experiment } from './physics-experiments'

export type ExperimentGraphPoint = { x: number; y: number }

export function sampleExperimentResponse(
  experiment: Experiment,
  values: Record<string, number>,
  parameterKey: string,
  readoutLabel: string,
  sampleCount = 41
): ExperimentGraphPoint[] {
  const parameter = experiment.params.find((item) => item.key === parameterKey)
  if (!parameter || !experiment.readouts(applyExperimentParams(experiment, values)).some((item) => item.label === readoutLabel)) return []

  const count = Math.max(2, Math.min(101, Math.floor(sampleCount)))
  const points: ExperimentGraphPoint[] = []
  for (let index = 0; index < count; index += 1) {
    const x = parameter.min + (parameter.max - parameter.min) * index / (count - 1)
    const state = applyExperimentParams(experiment, { ...values, [parameterKey]: x })
    const readout = experiment.readouts(state).find((item) => item.label === readoutLabel)
    const y = readout ? Number.parseFloat(readout.value) : Number.NaN
    if (Number.isFinite(y)) points.push({ x, y })
  }
  return points
}
