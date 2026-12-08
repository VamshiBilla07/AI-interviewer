export const resumePage = { width: 595.28, height: 841.89 };
export const defaultResumeTemplate = 'modern';

const fallback = '"Noto Sans Devanagari", "Kohinoor Devanagari", "Noto Sans CJK SC", "Hiragino Sans GB"';
const sans = '"Arial", "DejaVu Sans", ' + fallback + ', sans-serif';
const serif = '"Times New Roman", "Liberation Serif", "DejaVu Serif", ' + fallback + ', serif';

export const resumeTemplates = {
  modern: {
    label: 'Modern', family: sans, margin: 46, gap: 4, topRule: '#258678',
    styles: {
      name: { size: 27, height: 34, color: '#142932', before: 0, after: 7 },
      section: { size: 12, height: 17, color: '#173d48', before: 12, after: 5 },
      text: { size: 11, height: 15, color: '#18282d', before: 0, after: 3 },
    },
  },
  classic: {
    label: 'Classic', family: serif, margin: 54, gap: 3, nameAlign: 'center', sectionRule: '#a6a39a',
    styles: {
      name: { size: 29, height: 35, color: '#191919', before: 0, after: 9 },
      section: { size: 13, height: 17, color: '#242424', before: 10, after: 6 },
      text: { size: 11.5, height: 15.5, color: '#252525', before: 0, after: 3 },
    },
  },
  compact: {
    label: 'Compact', family: sans, margin: 34, gap: 2,
    styles: {
      name: { size: 22, height: 26, color: '#202e50', before: 0, after: 4 },
      section: { size: 11, height: 14, color: '#263863', before: 7, after: 2.5 },
      text: { size: 10.5, height: 13, color: '#21252d', before: 0, after: 1.5 },
    },
  },
};
