const sectionHeading = /^(professional summary|summary|professional profile|profile|career objective|objective|professional experience|work experience|relevant experience|employment history|work history|experience|education|technical skills|skills|selected projects|personal projects|projects|certifications|professional development|publications|awards|achievements|volunteer experience|volunteering|languages|interests)(:|(?=\s|$))/i;

export function composeResume(source, suggestions, indexes) {
  const edits = indexes.map(index => {
    const { before, after } = suggestions[index];
    return { index, before, after, offset: source.indexOf(before) };
  }).sort((left, right) => left.offset - right.offset);

  let cursor = 0;
  let text = '';
  const changes = [];
  for (const { index, before, after, offset } of edits) {
    if (offset < cursor || source.lastIndexOf(before) !== offset) {
      throw new RangeError('The selected rewrite no longer has a unique position in the resume.');
    }
    text += source.slice(cursor, offset);
    const start = text.length;
    text += after;
    changes.push({ index, start, end: text.length });
    cursor = offset + before.length;
  }

  return { text: text + source.slice(cursor), changes };
}

export function resumeBlocks(text) {
  const blocks = [];
  let position = 0;
  for (const [index, line] of text.split('\n').entries()) {
    const trimmed = line.trim();
    const start = position + line.length - line.trimStart().length;
    position += line.length + 1;

    if (!trimmed) {
      if (blocks.length && blocks.at(-1).type !== 'space') blocks.push({ type: 'space', start });
      continue;
    }

    const heading = sectionHeading.exec(trimmed);
    if (heading) {
      blocks.push({ type: 'section', text: heading[0], start });
      const remainder = trimmed.slice(heading[0].length);
      const rest = remainder.trimStart();
      if (rest) blocks.push({ type: 'text', text: rest, start: start + trimmed.length - rest.length });
      continue;
    }

    const looksLikeName = index === 0 && /^[\p{L}\p{M}.’' -]{1,64}$/u.test(trimmed) &&
      trimmed.split(/\s+/).length <= 7 && !trimmed.endsWith('.');
    blocks.push({ type: looksLikeName ? 'name' : 'text', text: trimmed, start });
  }
  return blocks;
}
