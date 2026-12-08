import { createCanvas, PDFDocument } from '@napi-rs/canvas';
import { resumeBlocks } from '../shared/resume-document.mjs';

import { defaultResumeTemplate, resumePage as page, resumeTemplates } from '../shared/resume-templates.mjs';

function lineFont(type, template) {
  return (type === 'text' ? '' : 'bold ') + template.styles[type].size + 'px ' + template.family;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function wrap(ctx, text, width) {
  const lines = [];
  let line = '';
  const fits = value => ctx.measureText(value).width <= width;

  for (const word of text.split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    if (fits(word)) continue;

    // Long URLs and identifiers can wrap without inserting or deleting characters.
    line = '';
    for (const { segment } of graphemes.segment(word)) {
      if (line && !fits(line + segment)) {
        lines.push(line);
        line = '';
      }
      line += segment;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function paginate(text, template) {
  const { margin, styles } = template;
  const bodyWidth = page.width - margin * 2;
  const contentBottom = page.height - margin - 8;
  const measure = createCanvas(1, 1).getContext('2d');
  const pages = [[]];
  let y = margin;

  const nextPage = () => {
    pages.push([]);
    y = margin;
  };

  for (const block of resumeBlocks(text)) {
    if (block.type === 'space') {
      y += template.gap;
      continue;
    }
    const style = styles[block.type];
    measure.font = lineFont(block.type, template);
    const bullet = block.type === 'text' && /^(?:[-*•◦▪]|\d{1,3}[.)])\s/.exec(block.text);
    const indent = bullet ? measure.measureText(bullet[0]).width : 0;
    const lines = wrap(measure, block.text, bodyWidth - indent);
    const keepWithNext = block.type === 'section' ? styles.text.height : 0;
    if (pages.at(-1).length && y + style.before + style.height + style.after + keepWithNext > contentBottom) {
      nextPage();
    }
    if (pages.at(-1).length) y += style.before;
    for (const [index, line] of lines.entries()) {
      if (y + style.height > contentBottom) nextPage();
      pages.at(-1).push({
        type: block.type, text: line, x: margin + (index ? indent : 0), y,
        last: index === lines.length - 1,
      });
      y += style.height;
    }
    y += style.after;
  }
  return pages;
}

export function renderResumePdf(text, templateId = defaultResumeTemplate) {
  const template = resumeTemplates[templateId];
  const { margin, styles } = template;
  const bodyWidth = page.width - margin * 2;
  const pages = paginate(text, template);
  const pdf = new PDFDocument({ title: 'Revised resume', creator: 'Honu' });

  for (const [index, lines] of pages.entries()) {
    const ctx = pdf.beginPage(page.width, page.height);
    ctx.textBaseline = 'top';
    if (index === 0 && template.topRule) {
      ctx.fillStyle = template.topRule;
      ctx.fillRect(margin, margin - 11, 35, 2);
    }
    for (const line of lines) {
      const { color, height } = styles[line.type];
      const centered = line.type === 'name' && template.nameAlign === 'center';
      ctx.font = lineFont(line.type, template);
      ctx.fillStyle = color;
      ctx.textAlign = centered ? 'center' : 'left';
      ctx.fillText(line.text, centered ? page.width / 2 : line.x, line.y);
      if (line.type === 'section' && line.last && template.sectionRule) {
        ctx.fillStyle = template.sectionRule;
        ctx.fillRect(margin, line.y + height + 1, bodyWidth, 0.5);
      }
    }
    if (pages.length > 1) {
      ctx.fillStyle = '#CAD5D8';
      ctx.fillRect(margin, page.height - 30, bodyWidth, 0.7);
      ctx.fillStyle = '#435E66';
      ctx.font = '9px ' + template.family;
      ctx.textAlign = 'right';
      ctx.fillText((index + 1) + ' / ' + pages.length, page.width - margin, page.height - 23);
    }
    pdf.endPage();
  }

  return pdf.close();
}
