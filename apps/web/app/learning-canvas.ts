export function learningCanvasExperimentForPrompt(prompt: string): string | null {
  const text = prompt.toLowerCase()

  if (/\b(integrat(?:e|es|ed|ing|ion)|antiderivative|area under (?:the )?curve)\b/.test(text)) return 'calculus-integral'
  if (/\b(calculus|limit|limits|derivative|differentiat(?:e|ion|ing)|tangent slope|rate of change)\b/.test(text)) return 'calculus-derivative'
  if (/\b(chemical bonds?|bonding|covalent|ionic|electronegativity|valence electrons?|lewis structure)\b/.test(text)) return 'bonding'
  if (/\b(thin lens|focal length|optics|refraction)\b/.test(text)) return 'thin-lens'
  if (/\b(doppler|frequency shift|moving sound source|pitch shift)\b/.test(text) || /\bsound\b.{0,40}\bsource\b.{0,20}\b(?:moves?|approaches|recedes)\b/.test(text)) return 'doppler-effect'
  if (/\b(wave|wavelength|interference|amplitude)\b/.test(text)) return 'waves'
  if (/\b(circuit|ohm'?s law|electricity|electric current|voltage|resistance)\b/.test(text)) return 'electricity'
  if (/\b(magnetism|magnetic field|magnetic force)\b/.test(text)) return 'magnetism-fields'
  if (/\b(projectile|trajectory|free fall|gravity)\b/.test(text)) return 'projectile'
  if (/\b(newton'?s second law|force|acceleration|inertia)\b/.test(text)) return 'force-mass-acceleration'
  if (/\b(stoichiometry|limiting reactant|mole ratio)\b/.test(text)) return 'stoichiometry'
  if (/\b(ideal gas|gas law|boyle'?s law|charles'? law)\b/.test(text)) return 'gas-laws'
  if (/\b(titration|acid.base|neutralization)\b/.test(text)) return 'titration'
  if (/\b(le chatelier|chemical equilibrium|equilibrium constant)\b/.test(text)) return 'equilibrium'
  if (/\b(reaction rate|chemical reaction|reactants and products)\b/.test(text)) return 'chemical-reactions'
  if (/\b(bohr model|electron shells|atomic model)\b/.test(text)) return 'bohr-model'
  if (/\b(osmosis|osmotic)\b/.test(text)) return 'biology-osmosis'
  if (/\b(diffusion)\b/.test(text)) return 'biology-diffusion'
  if (/\b(mitosis|cell cycle)\b/.test(text)) return 'biology-cycles'
  if (/\b(endocytosis)\b/.test(text)) return 'biology-endocytosis'
  if (/\b(exocytosis)\b/.test(text)) return 'biology-exocytosis'
  if (/\b(cell membrane|cell structure|organelles)\b/.test(text)) return 'biology-cells'

  return null
}
