/**
 * sync-projects.test.mjs
 *
 * node:test suite for scripts/sync-projects.mjs. Run with:
 *   node --test tests/*.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  LANE_ROOT,
  MANIFEST_PATH,
  SITE_PATH,
  applyPage,
  checkPage,
  computeUpdated,
  parseFrontmatter,
  renderCounts,
  renderDonate,
  renderProjects,
  replaceMarkers,
  scanPrivacyText,
  validateManifest,
  validateSite,
} from '../scripts/sync-projects.mjs';

const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
const site = JSON.parse(readFileSync(SITE_PATH, 'utf8'));
const clone = (value) => JSON.parse(JSON.stringify(value));
const freshManifest = () => clone(manifest);
const errorsFor = (mutate) => {
  const candidate = freshManifest();
  mutate(candidate);
  return validateManifest(candidate);
};
const hasError = (errors, pattern) => errors.some((error) => pattern.test(error));

/* ------------------------------------------------------------------ */
/* validator                                                           */
/* ------------------------------------------------------------------ */

test('the shipped manifest is valid', () => {
  assert.deepEqual(validateManifest(manifest), []);
});

test('validator rejects a private entry carrying a stack field', () => {
  const errors = errorsFor((candidate) => {
    const aime = candidate.projects.find((project) => project.slug === 'aime');
    aime.stack = ['Next.js'];
  });
  assert.ok(hasError(errors, /aime.*stack/i), errors.join('\n'));
});

test('validator rejects a private entry carrying a github.com link', () => {
  const errors = errorsFor((candidate) => {
    const aime = candidate.projects.find((project) => project.slug === 'aime');
    aime.links = [{ labelPt: 'Repositório', labelEn: 'Repository', url: 'https://github.com/texugo7badger/aime' }];
  });
  assert.ok(hasError(errors, /github\.com/i), errors.join('\n'));
});

test('validator rejects a private text containing "Next.js 16"', () => {
  const errors = errorsFor((candidate) => {
    const aime = candidate.projects.find((project) => project.slug === 'aime');
    aime.note.pt = 'Reescrito com Next.js 16 por dentro.';
  });
  assert.ok(hasError(errors, /Next\.js/i), errors.join('\n'));
});

test('validator rejects a non-https URL', () => {
  const errors = errorsFor((candidate) => {
    candidate.projects[0].links[0].url = 'http://olympus.7badger.com';
  });
  assert.ok(hasError(errors, /https/i), errors.join('\n'));
});

test('validator rejects a private entry linking outside the allowlist', () => {
  const errors = errorsFor((candidate) => {
    const holyflip = candidate.projects.find((project) => project.slug === 'holyflip');
    holyflip.links = [{ labelPt: 'Site', labelEn: 'Site', url: 'https://example.com/holyflip' }];
  });
  assert.ok(hasError(errors, /private entries may only link to/i), errors.join('\n'));
});

test('validator rejects a private entry naming Three.js or WASM', () => {
  const errors = errorsFor((candidate) => {
    const chamber = candidate.projects.find((project) => project.slug === 'digital-spiral-chamber');
    chamber.summary.en = 'A room built with Three.js and WASM.';
  });
  assert.ok(hasError(errors, /Three\.js/i), errors.join('\n'));
  assert.ok(hasError(errors, /WASM/i), errors.join('\n'));
});

/* ------------------------------------------------------------------ */
/* rendering                                                           */
/* ------------------------------------------------------------------ */

test('renderProjects is deterministic (two runs are byte-equal)', () => {
  assert.equal(renderProjects(manifest.projects, 'pt'), renderProjects(manifest.projects, 'pt'));
  assert.equal(renderProjects(manifest.projects, 'en'), renderProjects(manifest.projects, 'en'));
});

test('PT and EN renderings carry the same names in the same order', () => {
  const names = (html) => [...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/g)].map((match) => match[1]);
  const pt = names(renderProjects(manifest.projects, 'pt'));
  const en = names(renderProjects(manifest.projects, 'en'));
  assert.deepEqual(pt, en);
  assert.equal(pt.length, 7);
});

test('counts are 7 total / 2 public', () => {
  assert.equal(renderCounts(manifest.projects, 'pt'), '7, sendo 2 com código público');
  assert.equal(renderCounts(manifest.projects, 'en'), '7, 2 with public code');
});

/* ------------------------------------------------------------------ */
/* marker plumbing                                                     */
/* ------------------------------------------------------------------ */

test('marker replacement leaves surrounding HTML untouched', () => {
  const html = '<main><p>keep</p><!-- demo:start -->old<!-- demo:end --><p>tail</p></main>';
  const out = replaceMarkers(html, 'demo', 'new');
  assert.equal(out, '<main><p>keep</p><!-- demo:start -->new<!-- demo:end --><p>tail</p></main>');
  assert.ok(out.startsWith('<main><p>keep</p>'));
  assert.ok(out.endsWith('<p>tail</p></main>'));
});

test('marker replacement throws when a marker is missing', () => {
  assert.throws(() => replaceMarkers('<p>no markers here</p>', 'demo', 'x'), /marker "demo" not found/);
  assert.throws(() => replaceMarkers('<!-- demo:start -->only the start', 'demo', 'x'), /marker "demo" not found/);
});

/* ------------------------------------------------------------------ */
/* donate (data/site.json)                                             */
/* ------------------------------------------------------------------ */

const freshSite = () => JSON.parse(JSON.stringify(site));
const donateErrorsFor = (mutate) => {
  const candidate = freshSite();
  mutate(candidate);
  return validateSite(candidate);
};
const hrefs = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);

test('the shipped site.json is valid', () => {
  assert.deepEqual(validateSite(site), []);
});

test('site validator rejects a non-allowlisted donation host', () => {
  const errors = donateErrorsFor((candidate) => {
    candidate.donate.channels[0].url = 'https://example.com/pay';
  });
  assert.ok(errors.some((error) => /host must be one of/i.test(error)), errors.join('\n'));
});

test('site validator rejects a non-https donation URL', () => {
  const errors = donateErrorsFor((candidate) => {
    candidate.donate.channels[1].url = 'http://ko-fi.com/texugo7badger';
  });
  assert.ok(errors.some((error) => /https/i.test(error)), errors.join('\n'));
});

test('site validator requires exactly one primary channel', () => {
  const none = donateErrorsFor((candidate) => {
    candidate.donate.channels.forEach((channel) => { channel.primary = false; });
  });
  assert.ok(none.some((error) => /exactly one/i.test(error)), none.join('\n'));

  const two = donateErrorsFor((candidate) => {
    candidate.donate.channels.forEach((channel) => { channel.primary = true; });
  });
  assert.ok(two.some((error) => /exactly one/i.test(error)), two.join('\n'));
});

test('renderDonate is deterministic and adds no form or script', () => {
  assert.equal(renderDonate(site, 'pt'), renderDonate(site, 'pt'));
  assert.equal(renderDonate(site, 'en'), renderDonate(site, 'en'));
  assert.ok(!/<form/i.test(renderDonate(site, 'pt')));
  assert.ok(!/<script/i.test(renderDonate(site, 'en')));
});

test('PT and EN donate blocks carry the same two external URLs', () => {
  const pt = hrefs(renderDonate(site, 'pt'));
  const en = hrefs(renderDonate(site, 'en'));
  assert.deepEqual(pt, en);
  assert.equal(pt.length, 2);
  assert.deepEqual(
    [...pt].sort(),
    ['https://ko-fi.com/texugo7badger', 'https://livepix.gg/texugo7badger'],
  );
});

test('the primary channel renders first with btn-primary', () => {
  const html = renderDonate(site, 'pt');
  const primary = html.indexOf('btn btn-primary');
  const ghost = html.indexOf('btn btn-ghost');
  assert.ok(primary !== -1 && ghost !== -1 && primary < ghost);
});

test('--check accepts a page that matches the generated output', () => {
  const page = [
    '<main>',
    '<!-- projects:start -->',
    '<!-- projects:end -->',
    '<!-- count:start -->',
    '<!-- count:end -->',
    '<!-- donate:start -->',
    '<!-- donate:end -->',
    '<section id="trabalho">',
    '</section>',
    '</main>',
  ].join('\n');
  const synced = applyPage(page, manifest, 'pt', '2026-12-22', 'trabalho', site);
  assert.deepEqual(checkPage(synced, manifest, site, 'pt', '2026-12-22', 'trabalho'), []);
});

test('--check reports a missing donate marker', () => {
  const page = [
    '<main>',
    '<!-- projects:start -->',
    '<!-- projects:end -->',
    '<!-- count:start -->',
    '<!-- count:end -->',
    '<section id="trabalho">',
    '</section>',
    '</main>',
  ].join('\n');
  const problems = checkPage(page, manifest, site, 'pt', '2026-12-22', 'trabalho');
  assert.ok(problems.some((problem) => /donate/.test(problem)), problems.join('\n'));
});

/* ------------------------------------------------------------------ */
/* privacy scan                                                        */
/* ------------------------------------------------------------------ */

test('privacy scan passes clean private cards and public hosts', () => {
  const sample = [
    '<p class="project-meta">privado · produto próprio</p>',
    '<aside>7badger · estúdio</aside>',
    '<a href="https://7badger.com">site</a>',
    'TypeScript at https://texugo.7badger.com/ and https://github.com/texugo7badger/OLYMPUS',
  ].join('\n');
  assert.deepEqual(scanPrivacyText(sample, 'clean.html'), []);
});

test('privacy scan flags a private project next to a stack token', () => {
  const findings = scanPrivacyText('<p>aime+ rebuilt with Next.js 16.1</p>', 'leak.html');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].file, 'leak.html');
  assert.equal(findings[0].line, 1);
  assert.match(findings[0].message, /aime/);
  assert.match(findings[0].message, /Next\.js/);
  assert.match(findings[0].message, /version/);
});

test('privacy scan flags the studio next to an architecture token', () => {
  const findings = scanPrivacyText('7badger runs Traefik in front of the dynamic lane', 'leak.md');
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /7badger/);
  assert.match(findings[0].message, /Traefik/);
});

test('privacy scan carries a markdown heading into its section', () => {
  const sample = '### mirante — private repo\n\nAn AI suite for teachers. TypeScript, local-first.';
  const findings = scanPrivacyText(sample, 'sample.md');
  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 3);
  assert.match(findings[0].message, /mirante/);
  assert.match(findings[0].message, /TypeScript/);
});

test('privacy scan flags a private repository link', () => {
  const findings = scanPrivacyText('[repo](https://github.com/texugo7badger/mirante)', 'leak.md');
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /repository link/);
});

test('privacy scan flags HOLY FLIP (spaced) next to a stack token', () => {
  const sample = '### HOLY FLIP — private repo\n\nThe portal runs on Rust and WASM.';
  const findings = scanPrivacyText(sample, 'sample.md');
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /holyflip/);
  assert.match(findings[0].message, /Rust/);
});

test('privacy scan flags Digital Spiral Chamber next to WebGL or Three.js', () => {
  const sample = '<p>Digital Spiral Chamber renders the room with WebGL and Three.js</p>';
  const findings = scanPrivacyText(sample, 'leak.html');
  assert.equal(findings.length, 1);
  assert.match(findings[0].message, /digital-spiral-chamber/);
  assert.match(findings[0].message, /WebGL/);
  assert.match(findings[0].message, /Three\.js/);
});

test('privacy scan accepts the allowlisted public site links', () => {
  const sample = [
    '<a href="https://holyflip.7badger.com">Site</a>',
    '<a href="https://digital-spiral-chamber.7badger.com">Site</a>',
  ].join('\n');
  assert.deepEqual(scanPrivacyText(sample, 'clean.html'), []);
});

test('--privacy-scan on the shipped tree is clean', () => {
  const out = execFileSync(process.execPath, ['scripts/sync-projects.mjs', '--privacy-scan'], {
    cwd: LANE_ROOT,
    encoding: 'utf8',
  });
  assert.match(out, /privacy scan: 0 findings across 4 files/);
});

/* ------------------------------------------------------------------ */
/* vault helpers (pure parsing, no vault dependency)                   */
/* ------------------------------------------------------------------ */

test('parseFrontmatter extracts only the requested keys', () => {
  const markdown = '---\nslug: aime\nstacks: [nextjs, react]\nlast_active: 2026-12-22T03:20:32.535Z\n---\nbody';
  const full = parseFrontmatter(markdown);
  assert.equal(full.slug, 'aime');
  assert.deepEqual(full.stacks, ['nextjs', 'react']);
  assert.equal(full.last_active, '2026-12-22T03:20:32.535Z');

  const limited = parseFrontmatter(markdown, new Set(['last_active']));
  assert.equal(limited.last_active, '2026-12-22T03:20:32.535Z');
  assert.equal(Object.hasOwn(limited, 'stacks'), false);
});

test('computeUpdated takes the newest date', () => {
  const lastActive = new Map([['olympus', '2026-12-22'], ['aime', '2026-12-18']]);
  assert.equal(computeUpdated({ updated: '2026-12-15' }, lastActive), '2026-12-22');
  assert.equal(computeUpdated({ updated: '2026-12-30' }, lastActive), '2026-12-30');
  assert.equal(computeUpdated({ updated: '2026-12-15' }), '2026-12-15');
});

/* ------------------------------------------------------------------ */
/* entry-point guard                                                   */
/* ------------------------------------------------------------------ */

test('importing the module never writes files', () => {
  const indexPath = path.join(LANE_ROOT, 'index.html');
  const before = readFileSync(indexPath, 'utf8');
  const scriptUrl = new URL('../scripts/sync-projects.mjs', import.meta.url).href;
  execFileSync(
    process.execPath,
    ['--input-type=module', '-e', `await import(${JSON.stringify(scriptUrl)});`],
    { cwd: LANE_ROOT, stdio: 'pipe' },
  );
  assert.equal(readFileSync(indexPath, 'utf8'), before);
});
