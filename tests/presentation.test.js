const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'style.css'), 'utf8');
const script = fs.readFileSync(path.join(__dirname, '..', 'script.js'), 'utf8');

test('movie and voting cards keep a consistent 2px border in every state', () => {
  assert.match(css, /\.movie-card,\s*\.voting\s*\{[\s\S]*?border:\s*2px solid var\(--border\)/);
  assert.match(css, /\.movie-card\s*\{[\s\S]*?border:\s*2px solid #e5e5e5/);
  assert.match(css, /\.movie-card\.active\s*\{[\s\S]*?border-color:\s*#f3c74a/);
  assert.match(css, /\.movie-card\.locked\s*\{[\s\S]*?border-color:\s*#48a868/);
  assert.match(css, /\.movie-card\.final-locked\s*\{[\s\S]*?border-color:\s*#d7d7d7/);
});

test('share card uses balanced Instagram portrait layout and closer medal/title spacing', () => {
  assert.match(script, /width="1080" height="1350" viewBox="0 0 1080 1350"/);
  assert.match(script, /МОЙ ТОП-3/);
  assert.match(script, /КИНОДЕГУСТАЦИЯ<\/text>\s*<text[^>]*>ВЫПУСК №/);
  assert.match(script, /const medalX = 292/);
  assert.match(script, /const titleX = 382/);
  assert.match(script, /cy="1035"/);
  assert.match(script, /instagram\.com\/six_stars_space/);
});
