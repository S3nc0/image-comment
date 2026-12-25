const oneLine = s => String(s).replace(/[\r\n]+/g, ' ');

/** The note an AI reads. `d` is what the viewer reports about the box, in image pixels. */
function commentMarkdown(comment, file, d, crop) {
  const { x, y, w, h } = d.box;
  const lines = ['# Comment on an image', '', comment.trim(), '', '## Where', '',
    `- Image: ${oneLine(file)}`,
    `- Image size: ${d.width} × ${d.height} pixels`,
    `- Boxed area: x ${x} to ${x + w}, y ${y} to ${y + h} (${w} × ${h} pixels, measured from the top left of the image as displayed)`];
  if (crop) lines.push(`- Picture of the boxed area: ${oneLine(crop)}${d.enlarged > 1 ? ` (enlarged ${d.enlarged} times)` : ''}`);
  return lines.join('\n') + '\n';
}

module.exports = { commentMarkdown };
