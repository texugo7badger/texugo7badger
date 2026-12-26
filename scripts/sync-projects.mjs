#!/usr/bin/env node
/**
 * sync-projects.mjs
 *
 * Single source of truth for the project summary on texugo-profile:
 * data/projects.json -> the project grid and hero counts in index.html and en/index.html.
 * data/site.json -> the donate block in the same two pages.
 *
 * Usage:
 *   node scripts/sync-projects.mjs                 # --write (default)
 *   node scripts/sync-projects.mjs --check         # validate + compare pages, exit 1 on drift
 *   node scripts/sync-projects.mjs --privacy-scan  # scan the published files for private-project leaks
 *
 * Node 22, ESM, zero dependencies. Writes only inside the lane root.
 *
 * Privacy: private entries are never asked for their stack. The vault scan
 * requests only `last_active` for private manifest slugs, so their stacks are
 * not even parsed out of project.md.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const LANE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MANIFEST_PATH = path.join(LANE_ROOT, 'data', 'projects.json');
export const SITE_PATH = path.join(LANE_ROOT, 'data', 'site.json');
export const DEFAULT_VAULT_ROOT = '/home/texugo/OLYMPUS-VAULT';

/** The only hosts a donation channel may point at (canonical channels). */
export const DONATE_HOSTS = ['livepix.gg', 'ko-fi.com'];

/** The pages the generator owns, one per language. */
export const PAGES = [
  { lang: 'pt', file: 'index.html', sectionId: 'trabalho' },
  { lang: 'en', file: 'en/index.html', sectionId: 'work' },
];

export const PRIVATE_LINK_ALLOWLIST = [
  'https://7badger.com',
  'https://holyflip.7badger.com',
  'https://digital-spiral-chamber.7badger.com',
];
export const PUBLIC_REPO_PREFIX = 'https://github.com/texugo7badger/';
export const ARROW = ' <span aria-hidden="true">↗</span>';

const VISIBILITIES = ['public', 'private'];
const KINDS = ['project', 'studio'];
const VERSION_TOKEN = /\bv?\d+\.\d+(?:\.\d+)?\b/;
/** Names that would leak a private project's stack even without a version number. */
const PRIVATE_STACK_NAMES = [
  'next.js', 'nextjs', 'react', 'vue', 'svelte', 'angular', 'node.js', 'nodejs',
  'electron', 'typescript', 'javascript', 'postgres', 'postgresql', 'sqlite',
  'mysql', 'redis', 'bun', 'deno', 'expo', 'flutter', 'django', 'rails',
  'laravel', 'spring boot', 'tailwind', 'prisma', 'supabase', 'firebase',
  'kubernetes', 'docker', 'rust', 'wasm', 'three.js', 'threejs', 'vite',
  'fastify', 'webgl',
];

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

const pad = (count) => ' '.repeat(count);
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== '';
const isPositiveInt = (value) => Number.isInteger(value) && value > 0;

export function escapeText(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeAttr(value) {
  return escapeText(value).replace(/"/g, '&quot;');
}

/** Indent every non-empty line of a block by `spaces`. */
export function indentBlock(text, spaces) {
  const prefix = pad(spaces);
  return text
    .split('\n')
    .map((line) => (line === '' ? line : prefix + line))
    .join('\n');
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* ------------------------------------------------------------------ */
/* validation                                                          */
/* ------------------------------------------------------------------ */

/**
 * Validate data/projects.json. Returns a list of human-readable violations
 * (empty list = valid). Never throws on bad data.
 */
export function validateManifest(manifest) {
  const errors = [];

  if (!isObject(manifest)) {
    return ['manifest: must be a JSON object'];
  }
  if (!isNonEmptyString(manifest.updated) || !/^\d{4}-\d{2}-\d{2}$/.test(manifest.updated)) {
    errors.push('manifest.updated: required, must be a YYYY-MM-DD string');
  }
  if (!Array.isArray(manifest.projects) || manifest.projects.length === 0) {
    errors.push('manifest.projects: required, must be a non-empty array');
    return errors;
  }

  const orders = new Map();
  const slugs = new Map();

  manifest.projects.forEach((entry, index) => {
    const label = isObject(entry) && isNonEmptyString(entry.slug) ? entry.slug : `#${index}`;
    const where = `projects[${index}] (${label})`;
    const err = (message) => errors.push(`${where}: ${message}`);

    if (!isObject(entry)) {
      err('must be an object');
      return;
    }

    if (!isNonEmptyString(entry.slug) || !/^[a-z0-9][a-z0-9-]*$/.test(entry.slug)) {
      err('slug: required, lowercase letters/digits/hyphens');
    } else if (slugs.has(entry.slug)) {
      err(`slug "${entry.slug}" is duplicated (also projects[${slugs.get(entry.slug)}])`);
    } else {
      slugs.set(entry.slug, index);
    }

    if (!isNonEmptyString(entry.name)) err('name: required, non-empty string');

    if (!VISIBILITIES.includes(entry.visibility)) {
      err(`visibility: must be one of ${VISIBILITIES.join('|')}`);
    }
    if (!KINDS.includes(entry.kind)) {
      err(`kind: must be one of ${KINDS.join('|')}`);
    }

    if (!isPositiveInt(entry.order)) {
      err('order: required, positive integer');
    } else if (orders.has(entry.order)) {
      err(`order ${entry.order} is not unique (also projects[${orders.get(entry.order)}])`);
    } else {
      orders.set(entry.order, index);
    }

    for (const field of ['meta', 'summary']) {
      if (!isObject(entry[field])) {
        err(`${field}: required object with pt/en strings`);
        continue;
      }
      for (const lang of ['pt', 'en']) {
        if (!isNonEmptyString(entry[field][lang])) err(`${field}.${lang}: required, non-empty string`);
      }
    }

    if (entry.note !== undefined) {
      if (!isObject(entry.note)) {
        err('note: when present must be an object with pt/en strings');
      } else {
        for (const lang of ['pt', 'en']) {
          if (!isNonEmptyString(entry.note[lang])) err(`note.${lang}: required, non-empty string`);
        }
      }
    }

    if (!Array.isArray(entry.links)) {
      err('links: required array (may be empty)');
    } else {
      entry.links.forEach((link, linkIndex) => {
        const linkWhere = `links[${linkIndex}]`;
        if (!isObject(link)) {
          err(`${linkWhere}: must be an object`);
          return;
        }
        for (const key of ['labelPt', 'labelEn', 'url']) {
          if (!isNonEmptyString(link[key])) err(`${linkWhere}.${key}: required, non-empty string`);
        }
        if (isNonEmptyString(link.url)) {
          if (!link.url.startsWith('https://')) err(`${linkWhere}.url: only https URLs are allowed ("${link.url}")`);
          if (entry.visibility === 'private' && !PRIVATE_LINK_ALLOWLIST.includes(link.url)) {
            err(`${linkWhere}.url: private entries may only link to ${PRIVATE_LINK_ALLOWLIST.join(', ')} ("${link.url}")`);
          }
          if (entry.visibility === 'public' && /github\.com/i.test(link.url) && !link.url.startsWith(PUBLIC_REPO_PREFIX)) {
            err(`${linkWhere}.url: public repo links must live under ${PUBLIC_REPO_PREFIX} ("${link.url}")`);
          }
        }
      });
    }

    if (entry.stack !== undefined) {
      if (!Array.isArray(entry.stack) || entry.stack.some((item) => !isNonEmptyString(item))) {
        err('stack: when present must be an array of non-empty strings');
      }
    }

    if (entry.kind === 'studio') {
      if (!Array.isArray(entry.services) || entry.services.length === 0) {
        err('services: required non-empty array for kind "studio"');
      } else {
        entry.services.forEach((service, serviceIndex) => {
          if (!isObject(service)) {
            err(`services[${serviceIndex}]: must be an object`);
            return;
          }
          for (const key of ['name', 'pt', 'en']) {
            if (!isNonEmptyString(service[key])) err(`services[${serviceIndex}].${key}: required, non-empty string`);
          }
        });
      }
    } else if (entry.services !== undefined && !Array.isArray(entry.services)) {
      err('services: when present must be an array');
    }

    if (entry.kind === 'project') {
      if (!isObject(entry.figure)) {
        err('figure: required object for kind "project"');
      }
    }

    if (entry.figure !== undefined) {
      if (!isObject(entry.figure)) {
        err('figure: must be an object');
      } else {
        for (const lang of ['pt', 'en']) {
          if (!isNonEmptyString(entry.figure.src?.[lang]) || !entry.figure.src[lang].startsWith('/')) {
            err(`figure.src.${lang}: required, must be a local path starting with "/"`);
          }
          if (!isNonEmptyString(entry.figure.alt?.[lang])) err(`figure.alt.${lang}: required, non-empty string`);
        }
        if (!isPositiveInt(entry.figure.width)) err('figure.width: required positive integer');
        if (!isPositiveInt(entry.figure.height)) err('figure.height: required positive integer');
      }
    }

    if (entry.visibility === 'private') {
      if (Object.hasOwn(entry, 'stack')) {
        err('private entry must not have a "stack" field');
      }
      const strings = [];
      collectStrings(entry, [], strings);
      for (const [textPath, text] of strings) {
        if (/github\.com/i.test(text)) err(`${textPath}: private entry leaks a github.com reference ("${text}")`);
        const version = VERSION_TOKEN.exec(text);
        if (version) err(`${textPath}: private entry contains a version-like token "${version[0]}" ("${text}")`);
        for (const name of PRIVATE_STACK_NAMES) {
          if (new RegExp(`\\b${escapeRegExp(name)}\\b`, 'i').test(text)) {
            err(`${textPath}: private entry names a framework/stack "${name}" ("${text}")`);
          }
        }
      }
    }
  });

  return errors;
}

/** Collect every string leaf of a value with its dotted path. */
function collectStrings(value, pathParts, out) {
  if (typeof value === 'string') {
    out.push([pathParts.join('.') || '(root)', value]);
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => collectStrings(item, [...pathParts, String(index)], out));
  } else if (isObject(value)) {
    for (const [key, child] of Object.entries(value)) collectStrings(child, [...pathParts, key], out);
  }
  return out;
}

/**
 * Validate data/site.json. Returns a list of human-readable violations
 * (empty list = valid): https-only channel URLs on the canonical hosts,
 * exactly one primary channel, and pt/en copy for every rendered string.
 */
export function validateSite(site) {
  const errors = [];
  if (!isObject(site)) return ['site: must be a JSON object'];

  const donate = site.donate;
  if (!isObject(donate)) return ['site.donate: required object'];

  for (const field of ['title', 'body', 'fineprint']) {
    if (!isObject(donate[field])) {
      errors.push(`donate.${field}: required object with pt/en strings`);
      continue;
    }
    for (const lang of ['pt', 'en']) {
      if (!isNonEmptyString(donate[field][lang])) errors.push(`donate.${field}.${lang}: required, non-empty string`);
    }
  }

  const channels = donate.channels;
  if (!Array.isArray(channels) || channels.length === 0) {
    errors.push('donate.channels: required, must be a non-empty array');
    return errors;
  }

  const ids = new Map();
  let primaries = 0;

  channels.forEach((channel, index) => {
    const where = `donate.channels[${index}]`;
    if (!isObject(channel)) {
      errors.push(`${where}: must be an object`);
      return;
    }
    for (const key of ['id', 'labelPt', 'labelEn', 'url']) {
      if (!isNonEmptyString(channel[key])) errors.push(`${where}.${key}: required, non-empty string`);
    }
    if (isNonEmptyString(channel.id)) {
      if (ids.has(channel.id)) {
        errors.push(`${where}.id: "${channel.id}" is duplicated (also channels[${ids.get(channel.id)}])`);
      } else {
        ids.set(channel.id, index);
      }
    }
    if (channel.primary === true) primaries += 1;
    else if (channel.primary !== false) errors.push(`${where}.primary: required boolean`);

    if (isNonEmptyString(channel.url)) {
      if (!channel.url.startsWith('https://')) {
        errors.push(`${where}.url: only https URLs are allowed ("${channel.url}")`);
      } else {
        let host = null;
        try {
          host = new URL(channel.url).host;
        } catch {
          errors.push(`${where}.url: not a valid URL ("${channel.url}")`);
        }
        if (host && !DONATE_HOSTS.includes(host)) {
          errors.push(`${where}.url: host must be one of ${DONATE_HOSTS.join(', ')} (found "${host}")`);
        }
      }
    }
  });

  if (primaries !== 1) errors.push(`donate.channels: exactly one channel must have primary=true (found ${primaries})`);

  return errors;
}

/* ------------------------------------------------------------------ */
/* vault drift scan (read-only)                                        */
/* ------------------------------------------------------------------ */

function unquote(value) {
  return value.replace(/^['"]|['"]$/g, '');
}

/**
 * Minimal frontmatter parser. `wanted` limits which keys are extracted at all,
 * so private slugs never get their stacks parsed. Values may be scalars,
 * inline arrays (`[a, b]`) or block lists (`- a` on following lines).
 */
export function parseFrontmatter(markdown, wanted = null) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown);
  if (!match) return {};

  const out = {};
  let currentKey = null;

  for (const line of match[1].split(/\r?\n/)) {
    if (line.trim() === '' || line.trim().startsWith('#')) continue;

    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && currentKey) {
      if (wanted && !wanted.has(currentKey)) continue;
      if (!Array.isArray(out[currentKey])) out[currentKey] = [];
      out[currentKey].push(unquote(item[1].trim()));
      continue;
    }

    const pair = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!pair) {
      currentKey = null;
      continue;
    }

    currentKey = pair[1];
    if (wanted && !wanted.has(currentKey)) continue;

    const raw = pair[2].trim();
    if (raw === '') {
      out[currentKey] = [];
    } else if (raw.startsWith('[') && raw.endsWith(']')) {
      out[currentKey] = raw
        .slice(1, -1)
        .split(',')
        .map((part) => unquote(part.trim()))
        .filter(Boolean);
    } else {
      out[currentKey] = unquote(raw);
    }
  }

  return out;
}

function toDateOnly(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim());
  return match ? match[1] : null;
}

/**
 * Read 02_Projects/xxx/project.md frontmatter, read-only.
 * - manifest slugs: last_active always; stacks only for PUBLIC entries
 * - vault projects absent from the manifest: advisory note only
 * - manifest slugs missing from the vault: warning only
 */
export function scanVault(vaultRoot, manifest) {
  const notes = [];
  const warnings = [];
  const lastActive = new Map();
  const projectsDir = path.join(vaultRoot, '02_Projects');

  if (!existsSync(projectsDir)) {
    return { notes: [`vault: ${projectsDir} not found - skipping drift scan`], warnings, lastActive };
  }

  const projects = Array.isArray(manifest.projects) ? manifest.projects : [];
  const manifestSlugs = new Set(projects.map((project) => project.slug));

  const vaultProjects = new Map();
  const dirents = readdirSync(projectsDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const dirent of dirents) {
    if (!dirent.isDirectory()) continue;
    const markdownPath = path.join(projectsDir, dirent.name, 'project.md');
    if (!existsSync(markdownPath)) continue;
    const frontmatter = parseFrontmatter(readFileSync(markdownPath, 'utf8'), new Set(['slug']));
    const slug = isNonEmptyString(frontmatter.slug) ? frontmatter.slug : dirent.name;
    vaultProjects.set(slug, { dir: dirent.name, markdownPath });
  }

  for (const project of projects) {
    const vault = vaultProjects.get(project.slug);
    if (!vault) {
      warnings.push(`vault: "${project.slug}" is in the manifest but has no project.md under ${projectsDir}`);
      continue;
    }

    const isPublic = project.visibility === 'public';
    const wanted = isPublic ? new Set(['last_active', 'stacks']) : new Set(['last_active']);
    const frontmatter = parseFrontmatter(readFileSync(vault.markdownPath, 'utf8'), wanted);

    const date = toDateOnly(frontmatter.last_active);
    if (date) lastActive.set(project.slug, date);

    if (isPublic) {
      const vaultStacks = Array.isArray(frontmatter.stacks) ? frontmatter.stacks : [];
      const manifestStacks = Array.isArray(project.stack) ? project.stack : [];
      if (vaultStacks.join('|') !== manifestStacks.join('|')) {
        notes.push(
          `vault: "${project.slug}" stacks [${vaultStacks.join(', ')}] differ from manifest [${manifestStacks.join(', ')}]`,
        );
      }
    }
  }

  for (const slug of vaultProjects.keys()) {
    if (!manifestSlugs.has(slug)) {
      notes.push(`vault: "${slug}" exists in the vault but is not in the manifest - advisory only, never auto-published`);
    }
  }

  return { notes, warnings, lastActive };
}

/** Newest date across the manifest's `updated` and the vault last_active dates. */
export function computeUpdated(manifest, lastActive = new Map()) {
  const dates = [manifest.updated, ...lastActive.values()].filter((date) => typeof date === 'string' && date);
  return dates.sort().at(-1) ?? null;
}

/* ------------------------------------------------------------------ */
/* rendering                                                           */
/* ------------------------------------------------------------------ */

function renderAnchor(link, lang) {
  const label = lang === 'pt' ? link.labelPt : link.labelEn;
  return `<a href="${escapeAttr(link.url)}" target="_blank" rel="noopener">${escapeText(label)}${ARROW}</a>`;
}

function renderArticle(entry, lang) {
  const lines = [
    `<article class="project project-${entry.slug}">`,
    `${pad(2)}<div class="project-top">`,
    `${pad(4)}<p class="project-meta">${escapeText(entry.meta[lang])}</p>`,
    `${pad(4)}<h3>${escapeText(entry.name)}</h3>`,
    `${pad(4)}<p class="project-desc">${escapeText(entry.summary[lang])}</p>`,
  ];
  if (entry.note) {
    lines.push(`${pad(4)}<p class="project-note">${escapeText(entry.note[lang])}</p>`);
  }
  if (Array.isArray(entry.links) && entry.links.length > 0) {
    lines.push(`${pad(4)}<p class="project-links">`);
    for (const link of entry.links) lines.push(`${pad(6)}${renderAnchor(link, lang)}`);
    lines.push(`${pad(4)}</p>`);
  }
  lines.push(`${pad(2)}</div>`);
  lines.push(`${pad(2)}<figure>`);
  lines.push(
    `${pad(4)}<img src="${escapeAttr(entry.figure.src[lang])}" width="${entry.figure.width}" height="${entry.figure.height}" loading="lazy" alt="${escapeAttr(entry.figure.alt[lang])}">`,
  );
  lines.push(`${pad(2)}</figure>`);
  lines.push('</article>');
  return lines.join('\n');
}

function renderStudio(entry, lang) {
  const lines = [
    `<aside class="studio-card" aria-labelledby="studio-title">`,
    `${pad(2)}<p class="project-meta">${escapeText(entry.meta[lang])}</p>`,
    `${pad(2)}<h3 id="studio-title">${escapeText(entry.name)}</h3>`,
    `${pad(2)}<p class="project-desc">${escapeText(entry.summary[lang])}</p>`,
    `${pad(2)}<ul class="service-list">`,
  ];
  for (const service of entry.services) {
    lines.push(`${pad(4)}<li><span>${escapeText(service.name)}</span> ${escapeText(service[lang])}</li>`);
  }
  lines.push(`${pad(2)}</ul>`);
  if (Array.isArray(entry.links) && entry.links.length > 0) {
    const anchors = entry.links.map((link) => renderAnchor(link, lang)).join(' ');
    lines.push(`${pad(2)}<p class="project-links">${anchors}</p>`);
  }
  lines.push(`${pad(2)}<p class="mono-note">07 / studio</p>`);
  lines.push('</aside>');
  return lines.join('\n');
}

/** One entry as HTML (article for kind project, aside for kind studio). */
export function renderProject(entry, lang) {
  return entry.kind === 'studio' ? renderStudio(entry, lang) : renderArticle(entry, lang);
}

/**
 * The whole grid, ordered by `order`, relative to the grid's own indentation.
 * Deterministic: identical input -> byte-identical output.
 */
export function renderProjects(projects, lang) {
  const ordered = [...projects].sort((a, b) => a.order - b.order);
  const body = ordered.map((entry) => indentBlock(renderProject(entry, lang), 2)).join('\n\n');
  return `<div class="project-grid">\n${body}\n</div>`;
}

/** Hero count line, computed from the manifest. */
export function renderCounts(projects, lang) {
  const total = projects.length;
  const publicCount = projects.filter((project) => project.visibility === 'public').length;
  return lang === 'pt' ? `${total}, sendo ${publicCount} com código público` : `${total}, ${publicCount} with public code`;
}

/**
 * The one hand-drawn mark of the donate card: a pixel tip jar in
 * currentColor with the coin and its glint in the single amber accent.
 */
export const DONATE_MARK = [
  '<svg viewBox="0 0 16 16" width="64" height="64" shape-rendering="crispEdges" aria-hidden="true" focusable="false">',
  '<g fill="currentColor">',
  '<rect x="3" y="6" width="10" height="1"/>',
  '<rect x="3" y="7" width="1" height="7"/>',
  '<rect x="12" y="7" width="1" height="7"/>',
  '<rect x="4" y="14" width="8" height="1"/>',
  '</g>',
  '<g fill="var(--amber)">',
  '<rect x="7" y="1" width="2" height="1"/>',
  '<rect x="6" y="2" width="4" height="1"/>',
  '<rect x="6" y="3" width="4" height="1"/>',
  '<rect x="7" y="4" width="2" height="1"/>',
  '<rect x="7" y="8" width="2" height="1"/>',
  '<rect x="6" y="12" width="4" height="1"/>',
  '</g>',
  '</svg>',
].join('');

/**
 * The donate block for one language, primary channel first. Every href comes
 * from data/site.json; nothing is invented here.
 */
export function renderDonate(site, lang) {
  const donate = site.donate;
  const primary = donate.channels.find((channel) => channel.primary === true);
  const ordered = [primary, ...donate.channels.filter((channel) => channel !== primary)];
  const titleId = lang === 'pt' ? 'apoie-title' : 'support-title';
  const lines = [
    `<div class="donate-mark" aria-hidden="true">${DONATE_MARK}</div>`,
    `<h2 id="${titleId}">${escapeText(donate.title[lang])}</h2>`,
    `<p class="lead">${escapeText(donate.body[lang])}</p>`,
    '<div class="donate-actions">',
  ];
  for (const channel of ordered) {
    const label = escapeText(lang === 'pt' ? channel.labelPt : channel.labelEn);
    const cls = channel.primary ? 'btn btn-primary' : 'btn btn-ghost';
    lines.push(
      `${pad(2)}<a class="${cls}" href="${escapeAttr(channel.url)}" target="_blank" rel="noopener noreferrer">${label}${ARROW}</a>`,
    );
  }
  lines.push('</div>');
  lines.push(`<p class="mono-note">${escapeText(donate.fineprint[lang])}</p>`);
  return lines.join('\n');
}

/* ------------------------------------------------------------------ */
/* marker plumbing                                                     */
/* ------------------------------------------------------------------ */

export function extractMarkers(html, name) {
  const start = `<!-- ${name}:start -->`;
  const end = `<!-- ${name}:end -->`;
  const startIndex = html.indexOf(start);
  const endIndex = html.indexOf(end);
  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) return null;
  return html.slice(startIndex + start.length, endIndex);
}

/** Replace only the span between the markers, byte-preserving everything else. */
export function replaceMarkers(html, name, content) {
  const start = `<!-- ${name}:start -->`;
  const end = `<!-- ${name}:end -->`;
  const startIndex = html.indexOf(start);
  const endIndex = html.indexOf(end);
  if (startIndex === -1 || endIndex === -1) throw new Error(`marker "${name}" not found`);
  if (endIndex < startIndex) throw new Error(`marker "${name}" is out of order`);
  const contentStart = startIndex + start.length;
  return html.slice(0, contentStart) + content + html.slice(endIndex);
}

export function extractUpdated(html, sectionId) {
  const match = new RegExp(`<section id="${sectionId}"[^>]*\\bdata-updated="([^"]*)"`).exec(html);
  return match ? match[1] : null;
}

/** Set (or replace) data-updated on the opening section tag. */
export function applyUpdated(html, sectionId, date) {
  const pattern = new RegExp(`<section id="${sectionId}"[^>]*>`);
  let found = false;
  const out = html.replace(pattern, (tag) => {
    found = true;
    return /data-updated="[^"]*"/.test(tag)
      ? tag.replace(/data-updated="[^"]*"/, `data-updated="${date}"`)
      : tag.replace(/>$/, ` data-updated="${date}">`);
  });
  if (!found) throw new Error(`section #${sectionId} not found`);
  return out;
}

/** Regenerate the project grid between its markers, keeping the page indentation. */
export function applyProjects(html, projects, lang) {
  const start = `<!-- projects:start -->`;
  const startIndex = html.indexOf(start);
  if (startIndex === -1) throw new Error('marker "projects" not found');
  const lineStart = html.lastIndexOf('\n', startIndex) + 1;
  const indent = html.slice(lineStart, startIndex);
  const block = indentBlock(renderProjects(projects, lang), indent.length);
  return replaceMarkers(html, 'projects', `\n${block}\n${indent}`);
}

/** Regenerate the hero count between its markers. */
export function applyCount(html, projects, lang) {
  return replaceMarkers(html, 'count', renderCounts(projects, lang));
}

/** Regenerate the donate block between its markers, keeping the page indentation. */
export function applyDonate(html, site, lang) {
  const start = `<!-- donate:start -->`;
  const startIndex = html.indexOf(start);
  if (startIndex === -1) throw new Error('marker "donate" not found');
  const lineStart = html.lastIndexOf('\n', startIndex) + 1;
  const indent = html.slice(lineStart, startIndex);
  const block = indentBlock(renderDonate(site, lang), indent.length);
  return replaceMarkers(html, 'donate', `\n${block}\n${indent}`);
}

/** The canonical page transform: projects grid + count + donate + data-updated. */
export function applyPage(html, manifest, lang, updated, sectionId, site) {
  let out = applyProjects(html, manifest.projects, lang);
  out = applyCount(out, manifest.projects, lang);
  if (site) out = applyDonate(out, site, lang);
  out = applyUpdated(out, sectionId, updated);
  return out;
}

/* ------------------------------------------------------------------ */
/* privacy scan                                                        */
/* ------------------------------------------------------------------ */

/** Files the privacy scan reads, relative to the lane root. */
export const PRIVACY_SCAN_FILES = ['index.html', 'en/index.html', 'README.md', 'data/projects.json'];

/**
 * Stack/architecture tokens that leak a private project's implementation when
 * they share a line with a private project name. The label is what the report
 * shows; the pattern is what matches.
 */
export const PRIVACY_DENY_PATTERNS = [
  ['Next.js', /next\.?js/i],
  ['Electron', /\belectron\b/i],
  ['SQLite', /\bsqlite\b/i],
  ['Prisma', /\bprisma\b/i],
  ['Tailwind', /\btailwind\b/i],
  ['Bun', /\bbun\b/i],
  ['Rust', /\brust\b/i],
  ['axum', /\baxum\b/i],
  ['Traefik', /\btraefik\b/i],
  ['Postgres', /\bpostgres(?:ql)?\b/i],
  ['TypeScript', /\btypescript\b/i],
  ['React', /\breact\b/i],
  ['SQL', /\bsql\b/i],
  ['Three.js', /\bthree\.?js\b/i],
  ['Vite', /\bvite\b/i],
  ['Fastify', /\bfastify\b/i],
  ['WebGL', /\bwebgl\b/i],
  ['WASM', /\bwasm\b/i],
  ['version', /\bv?\d+\.\d+(?:\.\d+)?\b/],
];

/** A repository link that points at a private project (any case). */
export const PRIVATE_REPO_LINK = /github\.com\/texugo7badger\/(aime|mirante|7badger|holyflip|digital-spiral-chamber)(?![a-z0-9])/i;

/**
 * Private project names on one line. The 7badger token is ignored when it is
 * part of a public host (`7badger.com`, `*.7badger.com`) or the public GitHub
 * handle (`texugo7badger`) - that is the studio's public surface, not a leak.
 */
export const PRIVATE_NAME_PATTERNS = [
  ['aime', /(^|[^a-z0-9])aime([^a-z0-9]|$)/i],
  ['mirante', /(^|[^a-z0-9])mirante([^a-z0-9]|$)/i],
  ['holyflip', /(^|[^a-z0-9])holy[\s_-]*flip([^a-z0-9]|$)/i],
  ['digital-spiral-chamber', /(^|[^a-z0-9])digital[\s_-]+(?:spiral[\s_-]+)?chamber([^a-z0-9]|$)/i],
];

export function privateNamesIn(line) {
  const names = [];
  for (const [name, pattern] of PRIVATE_NAME_PATTERNS) {
    if (pattern.test(line)) names.push(name);
  }
  const publicSurfaceStripped = line
    .replace(/texugo7badger/gi, ' ')
    .replace(/(?:[a-z0-9-]+\.)*7badger\.com/gi, ' ');
  if (/(^|[^a-z0-9])7badger([^a-z0-9]|$)/i.test(publicSurfaceStripped)) names.push('7badger');
  return names;
}

/**
 * Scan one text blob; returns findings with file, 1-based line and message.
 * Granularity is one line for HTML/JSON and one Markdown section (heading
 * context + line) for .md, so a stack token in a paragraph is still caught
 * when the private name only appears in the section heading.
 */
export function scanPrivacyText(text, file = '<input>') {
  const findings = [];
  const markdown = /\.md$/i.test(file);
  let headingContext = '';
  String(text).split(/\r?\n/).forEach((line, index) => {
    const lineNumber = index + 1;
    if (markdown && /^#{1,6}\s/.test(line)) headingContext = line;
    const effective = markdown && headingContext ? `${headingContext}\n${line}` : line;
    const repo = PRIVATE_REPO_LINK.exec(line);
    if (repo) {
      findings.push({ file, line: lineNumber, message: `private project repository link "${repo[0]}"` });
    }
    const names = privateNamesIn(effective);
    if (names.length === 0) return;
    const tokens = PRIVACY_DENY_PATTERNS.filter(([, pattern]) => pattern.test(effective)).map(([label]) => label);
    if (tokens.length === 0) return;
    findings.push({
      file,
      line: lineNumber,
      message: `private project name(s) ${names.join(', ')} next to stack token(s) ${tokens.join(', ')}`,
    });
  });
  return findings;
}

/** Scan the shipped files under `root` (defaults to the lane root). */
export function runPrivacyScan(root = LANE_ROOT) {
  const findings = [];
  for (const file of PRIVACY_SCAN_FILES) {
    const filePath = path.join(root, file);
    if (!existsSync(filePath)) {
      findings.push({ file, line: 0, message: 'file not found' });
      continue;
    }
    findings.push(...scanPrivacyText(readFileSync(filePath, 'utf8'), file));
  }
  return findings;
}

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

export function parseMode(argv) {
  if (argv.includes('--privacy-scan')) return 'privacy-scan';
  if (argv.includes('--check')) return 'check';
  if (argv.includes('--write') || argv.length === 0) return 'write';
  throw new Error(`unknown arguments: ${argv.join(' ')}`);
}

/**
 * Compare one page against the generated output. Returns a list of problems
 * (empty list = in sync). A missing marker is reported, never thrown.
 */
export function checkPage(html, manifest, site, lang, updated, sectionId) {
  let expected;
  try {
    expected = applyPage(html, manifest, lang, updated, sectionId, site);
  } catch (error) {
    return [error.message];
  }
  if (expected === html) return [];

  const problems = [];
  for (const name of ['projects', 'count', 'donate']) {
    if (extractMarkers(html, name) !== extractMarkers(expected, name)) {
      const source = name === 'donate' ? 'data/site.json' : 'data/projects.json';
      problems.push(`${name} block differs from ${source}`);
    }
  }
  const currentDate = extractUpdated(html, sectionId);
  const expectedDate = extractUpdated(expected, sectionId);
  if (currentDate !== expectedDate) problems.push(`data-updated ${currentDate ?? 'missing'} -> ${expectedDate}`);
  if (problems.length === 0) problems.push('page differs from generated output');
  return problems;
}

export function main(argv = process.argv.slice(2)) {
  const mode = parseMode(argv);

  if (mode === 'privacy-scan') {
    const findings = runPrivacyScan(LANE_ROOT);
    if (findings.length > 0) {
      for (const finding of findings) console.log(`${finding.file}:${finding.line}: ${finding.message}`);
      console.log(`privacy scan: ${findings.length} finding(s) across ${PRIVACY_SCAN_FILES.length} files`);
      return 1;
    }
    console.log(`privacy scan: 0 findings across ${PRIVACY_SCAN_FILES.length} files`);
    return 0;
  }

  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const errors = validateManifest(manifest);
  if (errors.length > 0) {
    console.error(`sync-projects: ${errors.length} validation error(s) in data/projects.json`);
    for (const error of errors) console.error(`  - ${error}`);
    return 1;
  }

  const site = JSON.parse(readFileSync(SITE_PATH, 'utf8'));
  const siteErrors = validateSite(site);
  if (siteErrors.length > 0) {
    console.error(`sync-projects: ${siteErrors.length} validation error(s) in data/site.json`);
    for (const error of siteErrors) console.error(`  - ${error}`);
    return 1;
  }

  const vaultRoot = process.env.OLYMPUS_VAULT_ROOT || DEFAULT_VAULT_ROOT;
  const { notes, warnings, lastActive } = scanVault(vaultRoot, manifest);
  const updated = computeUpdated(manifest, lastActive);

  if (mode === 'write') {
    for (const note of notes) console.error(`note: ${note}`);
    for (const warning of warnings) console.error(`warning: ${warning}`);

    let changed = 0;
    for (const page of PAGES) {
      const filePath = path.join(LANE_ROOT, page.file);
      const html = readFileSync(filePath, 'utf8');
      const next = applyPage(html, manifest, page.lang, updated, page.sectionId, site);
      if (next !== html) {
        writeFileSync(filePath, next);
        changed += 1;
      }
    }
    console.log(changed === 0
      ? `sync-projects: pages already in sync (data-updated ${updated})`
      : `sync-projects: ${changed} page(s) updated (data-updated ${updated})`);
    return 0;
  }

  // --check
  const problems = [];
  for (const page of PAGES) {
    const filePath = path.join(LANE_ROOT, page.file);
    const html = readFileSync(filePath, 'utf8');
    for (const problem of checkPage(html, manifest, site, page.lang, updated, page.sectionId)) {
      problems.push(`${page.file}: ${problem}`);
    }
  }

  if (problems.length > 0) {
    console.error('sync-projects --check: out of sync');
    for (const problem of problems) console.error(`  - ${problem}`);
    return 1;
  }
  return 0;
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : null;
const isEntryPoint = invokedPath === fileURLToPath(import.meta.url);

if (isEntryPoint) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`sync-projects: ${error.message}`);
    process.exitCode = 1;
  }
}
