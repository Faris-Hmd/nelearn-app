// Authentic Al-Neelain University logo palette (sampled directly from logo_ar.webp)
export const Colors = {
  primary: '#1B1B1B',       // Crest Charcoal (Headers, Shield Outline)
  primaryDark: '#111111',
  primaryLight: '#F6ECE4',  // Soft Terracotta Tint
  brand: '#C46339',         // Deepened Al-Neelain Terracotta (#D07048 family, high-contrast buttons)
  terracotta: '#D07048',    // Exact Arabic wordmark copper
  gold: '#D08030',          // Exact Shield Ochre Gold
  goldLight: '#E59F52',
  goldBg: '#FDF3E4',
  accent: '#00A450',        // Exact Shield Emerald Green
  bg: '#FAF7F2',            // Warm Paper Surface
  card: '#FFFFFF',
  text: '#1A1A1A',
  textSecondary: '#5F5A54',
  border: '#E6DDD2',
  success: '#00A450',       // Shield Emerald Green
  successBg: '#E6F7EE',
  danger: '#C62828',
  dangerBg: '#FDECEC',
  offline: '#8D5500',
  offlineBg: '#FFF4E0',
} as const;

export const Fonts = {
  regular: 'Cairo_400Regular',
  semiBold: 'Cairo_600SemiBold',
  bold: 'Cairo_700Bold',
  extraBold: 'Cairo_800ExtraBold',
} as const;

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;
