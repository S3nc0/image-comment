import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { commentMarkdown } = createRequire(import.meta.url)('../src/comment.js');
const details = { box: { x: 10, y: 20, w: 30, h: 40 }, width: 800, height: 600, enlarged: 6 };
test('note gives the exact area', () => {
  const note = commentMarkdown(' bigger ', '/a.png', details, '/c.png');
  assert.match(note, /\n\nbigger\n\n/);
  assert.match(note, /x 10 to 40, y 20 to 60 \(30 × 40 pixels/);
  assert.match(note, /c\.png \(enlarged 6 times\)/);
});
test('a file name cannot add lines to the note', () => assert.match(commentMarkdown('x', '/a\n# b.png', details), /Image: \/a # b\.png/));
