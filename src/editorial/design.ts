/** JS-PUB-061 / PA-BS-18 design-spec.json, verified asset. Keep source asset untouched. */
export type EditorialDesign = 'PA-BS-18' | 'classic';
export type EditorialProfile = 'reading' | 'commentary' | 'publication';

export const EDITORIAL_DESIGNS = [
  { id: 'PA-BS-18', label: 'Modern Commentary · PA-BS-18' },
  { id: 'classic', label: 'BibleNote 기존 지면' },
] as const;

export const MODERN_COMMENTARY = {
  paper: '#FCFDFD', ink: '#16202A', muted: '#526373',
  accent: '#1B4965', accentBg: '#E8F1F6', line: '#CFDCE4',
  head: "'Noto Sans KR', system-ui, sans-serif",
  body: "'Noto Serif KR', Georgia, serif",
  script: 'Georgia, serif',
} as const;
