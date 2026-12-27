import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('PT and EN pages expose an active Immersion button to /immersion/', () => {
  for (const [file, label] of [['index.html', 'Imersão'], ['en/index.html', 'Immersion']]) {
    const html = readFileSync(file, 'utf8');
    assert.match(html, /<a class="btn btn-ghost" href="\/immersion\/" aria-label="[^"]+">/, file);
    assert.ok(html.includes(`>${label} <span aria-hidden="true">→</span></a>`), `${file}: label ${label}`);
    assert.equal((html.match(/href="\/immersion\/"/g) || []).length, 1, `${file}: one immersion link`);
    assert.doesNotMatch(html, /<a[^>]+href="\/immersion\/"[^>]+target="_blank"/, `${file}: internal link stays in-tab`);
  }
});

test('published immersion is the current single-file page and CSP allows embedded fonts', () => {
  const html = readFileSync('immersion/index.html', 'utf8');
  assert.match(html, /data-texugo-canvas[^>]*data-immersion/);
  assert.match(html, /Texugo Immersion/);
  assert.match(html, /<script type="application\/json" id="imm-manifest">/);
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  const csp = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
  assert.match(csp, /font-src 'self' data:/);
});
