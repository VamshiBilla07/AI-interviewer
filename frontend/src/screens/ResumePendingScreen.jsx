import React from 'react';
import { resumeBlocks } from '../../../shared/resume-document.mjs';
import './ResumePendingScreen.css';

const flame = [
  '........#........',
  '........##.......',
  '.......#rr#......',
  '.......#rrr#.....',
  '...#...#rrrr#....',
  '...##.#rrroor#...',
  '...#r##rroooor#..',
  '..#rrrrrooyoor#..',
  '..#rrrooooyyoor#.',
  '.#rroooooyyyoor#.',
  '.#roooooyywyyoor#',
  '.#rooyoyywyyyoor#',
  '.#rooyyyywyyyor#.',
  '..#rooyywwwyor#..',
  '...##ooyyyy###...',
  '.....#######.....',
];
const sparkle = [
  '........#........',
  '.......#y#.......',
  '.......#y#.......',
  '......#ywy#......',
  '......#ywy#......',
  '.....#yywyy#.....',
  '...##yywwwyy##...',
  '.##yyywwwwwyyy##.',
  '#yyywwwwwwwwwyyy#',
  '.##yyywwwwwyyy##.',
  '...##yywwwyy##...',
  '.....#yywyy#.....',
  '......#ywy#......',
  '......#ywy#......',
  '.......#y#.......',
  '........#........',
];
const colors = { '#': '#111111', r: '#FF4A1C', o: '#FF8C36', y: '#FFD23F', w: '#FFF3C6' };

const copy = {
  roast: {
    heading: 'Your roast is cooking.',
    detail: 'Honu is finding the weak spots and writing a fix for each one.',
    status: 'Preparing your roast',
    error: 'The roast couldn’t finish.',
  },
  improve: {
    heading: 'Time for a sharper resume.',
    detail: 'Honu is drafting rewrites you can review one by one.',
    status: 'Preparing your rewrites',
    error: 'The rewrites couldn’t finish.',
  },
};

const commonWords = new Set([
  'about', 'across', 'after', 'also', 'among', 'another', 'been', 'before', 'both',
  'during', 'each', 'from', 'have', 'into', 'more', 'other', 'over', 'such', 'than',
  'that', 'their', 'them', 'these', 'they', 'this', 'those', 'through', 'using', 'were',
  'which', 'while', 'will', 'with', 'within', 'would', 'years', 'email', 'mobile',
  'present', 'resume', 'phone', 'contact', 'linkedin', 'github',
]);
const contactTokens = /\S+@\S+|(?:https?:\/\/|www\.)\S+|\b[\w.-]+\.(?:com|org|net|io|dev|in|me|edu)\/\S*/gi;
const wordPattern = /\p{L}[\p{L}\p{M}\p{N}+#]*(?:[./-][\p{L}\p{M}\p{N}+#]+)*/gu;

function resumeWords(text) {
  const found = new Map();
  let skills = false;
  for (const block of resumeBlocks(text)) {
    if (block.type === 'section') skills = /skills/i.test(block.text);
    if (block.type !== 'text') continue;
    const line = block.text.replace(contactTokens, '');
    for (const [word] of line.matchAll(wordPattern)) {
      const key = word.toLowerCase();
      if (word.length < 2 || word.length > 17 || (word.length < 4 && !/^[A-Z]{2,3}$|[+#]/.test(word)) ||
          commonWords.has(key) || /\.(?:com|org|net|io|dev|edu)$/i.test(word)) continue;
      const previous = found.get(key);
      found.set(key, { word: previous?.word ?? word, rank: (previous?.rank ?? 0) + (skills ? 3 : 1) });
    }
  }
  return [...found.values()].sort((a, b) => b.rank - a.rank).slice(0, 6).map(entry => entry.word);
}

export default function ResumePendingScreen({ resume, text = '', kind, error, retry }) {
  const content = copy[kind];
  const pixels = kind === 'roast' ? flame : sparkle;
  const words = error ? [] : resumeWords(text);
  return (
    <main className="resume-pending" data-kind={kind}>
      <div className="resume-pending__shell">
        <header className="resume-pending__header">
          <a href="#/" className="resume-pending__brand" aria-label="Honu home">honu<span>.</span></a>
          <a href="#/" className="resume-pending__back">Back to upload</a>
        </header>

        <section className="resume-pending__card" aria-labelledby="resume-pending-heading">
          <div className="resume-pending__content">
            <h1 id="resume-pending-heading">{error ? content.error : content.heading}</h1>
            {error ? <p role="alert">{error}</p> : <p>{content.detail}</p>}

            <div className="resume-pending__status">
              <div className="resume-pending__file">
                <span aria-hidden="true">{resume.extension.toUpperCase()}</span>
                <bdi>{resume.name}</bdi>
              </div>
              {error ? <button type="button" onClick={retry}>Try again</button> : (
                <div role="status" className="resume-pending__progress">
                  <div className="resume-pending__track" aria-hidden="true" />
                  <span>{content.status}…</span>
                </div>
              )}
            </div>
          </div>

          <div className="resume-pending__art" aria-hidden="true" data-resume-words={words.length > 0}>
            <div className="resume-pending__art-grid" />
            <div className="resume-pending__spark resume-pending__spark--top" />
            <div className="resume-pending__spark resume-pending__spark--bottom" />
            <div className="resume-pending__pixels">
              {pixels.flatMap((row, y) => Array.from(row, (cell, x) => cell !== '.' && <span key={y * 17 + x}
                style={{ gridColumn: x + 1, gridRow: y + 1, background: colors[cell] }} />))}
            </div>
            {words.length > 0 && <div className="resume-pending__words">
              {words.map(word => <span className="resume-pending__word" key={word}>{word}</span>)}
            </div>}
          </div>
        </section>
      </div>
    </main>
  );
}
