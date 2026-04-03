/**
 * Dark energy-themed design tokens.
 */

export const colors = {
  // Backgrounds
  bg:           '#0a0e1a',
  bgCard:       '#111827',
  bgCardAlt:    '#162032',
  bgInput:      '#0f172a',
  bgTab:        '#0d1117',

  // Borders
  border:       '#1e293b',
  borderFocus:  '#00d2ff',

  // Accents
  cyan:         '#00d2ff',
  cyanDim:      '#0c4a6e',
  green:        '#22c55e',
  greenDim:     '#14532d',
  red:          '#ef4444',
  redDim:       '#450a0a',
  amber:        '#f59e0b',
  amberDim:     '#451a03',
  purple:       '#a78bfa',
  purpleDim:    '#2e1065',

  // Text
  textPrimary:  '#f1f5f9',
  textSecondary:'#94a3b8',
  textMuted:    '#64748b',
  textInverse:  '#0a0e1a',

  // Gradients (start, end)
  gradCyan:     ['#00d2ff', '#0891b2'] as [string, string],
  gradGreen:    ['#22c55e', '#15803d'] as [string, string],
  gradRed:      ['#ef4444', '#b91c1c'] as [string, string],
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

export const fonts = {
  mono: 'monospace',
} as const;
