// Checks for the build tooling chosen in BOIDS-V1-02 (docs/audit/BOIDS-V1-02.md):
// Alpine stays removed, Tailwind scans every file that uses classes, the
// palette survives in the built CSS, and the build uses the browser floor
// Tailwind 4 needs (CAL-1644). Reads the committed dist/, which
// test/build.test.js keeps identical to a fresh build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadPage } from './harness.js';

const root = new URL('..', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const html = read('index.html');
const main = read('src/javascripts/main.js');
const pkg = JSON.parse(read('package.json'));
const built = read('dist/index.html');
const asset = (ext) => read('dist' + built.match(new RegExp(`"/boids(/assets/index-[\\w-]+\\.${ext})"`))[1]);

test('the page uses no Alpine.js, so it is not installed or bundled', () => {
  // x-data, x-on:…, x-show, @click, :class and the like.
  const attrs = [...html.matchAll(/<[a-z][^>]*>/gi)].flatMap((m) => [...m[0].matchAll(/\s([@:]?[\w:.-]+)(?==)/g)].map((a) => a[1]));
  assert.deepEqual(attrs.filter((a) => /^(x-|@|:)/.test(a)), []);
  assert.doesNotMatch(main, /alpine/i);
  assert.equal(pkg.dependencies?.alpinejs ?? pkg.devDependencies?.alpinejs, undefined);
  assert.doesNotMatch(asset('js'), /Alpine|x-data/);
});

test('main.js has no imports or exports, so the test harness runs it unchanged', () => {
  // test/harness.js and test/fixtures.js evaluate the source as a classic script.
  assert.doesNotMatch(main, /^\s*(import|export)\b/m);
  const page = loadPage();
  page.load();
  assert.equal(page.flock.agents.length, 50);
});

test('every package is build-time only', () => {
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
});

test('Tailwind scans every file that sets classes', () => {
  // Tailwind 4 turns automatic detection off (source(none)) and names the one file.
  const style = read('src/stylesheets/style.css');
  assert.match(style, /@import "tailwindcss" source\(none\);/);
  assert.deepEqual([...style.matchAll(/@source "([^"]+)"/g)].map((m) => m[1]), ['../../index.html']);
  // main.js only toggles inline styles; classes come from index.html alone.
  assert.doesNotMatch(main, /className|classList|setAttribute\(\s*['"]class|innerHTML|insertAdjacentHTML/);
});

test('the built CSS keeps the design palette and font', () => {
  const css = asset('css');
  assert.match(css, /--color-mod_light:#fafafa/);
  assert.match(css, /--color-mod_dark:#323232/);
  assert.match(css, /--color-mod_dark_light:#4b4b4b/);
  assert.match(css, /\.bg-mod_light\{background-color:var\(--color-mod_light\)\}/);
  assert.match(css, /\.bg-mod_dark\{background-color:var\(--color-mod_dark\)\}/);
  assert.match(css, /\.text-mod_light\{color:var\(--color-mod_light\)\}/);
  assert.match(css, /\.hover\\:bg-mod_dark_light:hover\{background-color:var\(--color-mod_dark_light\)\}/);
  assert.match(css, /--font-f1:Electrolize, sans-serif/);
  assert.match(css, /\.font-f1\{font-family:var\(--font-f1\)\}/);
  // The minifier reorders declarations and writes rgb(50,50,50) as #323232.
  for(const type of ['range', 'checkbox'])
  {
    const rule = css.match(new RegExp(`input\\[type=${type}\\]\\{([^}]*)\\}`))[1].split(';');
    assert.ok(rule.includes('accent-color:#323232') && rule.includes('background-color:#fafafa'), type);
  }
  // Every class in index.html is generated, apart from the startButton hook
  // for main.js. (D13's font-mod_dark and text-md were fixed in CAL-1289.)
  const classes = new Set([...html.matchAll(/class=["']([^"']*)["']/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean));
  const escape = (name) => name.replace(/[^\w-]/g, (c) => '\\' + c);
  const missing = [...classes].filter((name) => !css.includes('.' + escape(name)));
  assert.deepEqual(missing.sort(), ['startButton']);
});

test('the build uses the browser floor Tailwind 4 needs', () => {
  const css = asset('css');
  assert.equal(pkg.devDependencies.tailwindcss.startsWith('^4'), true);
  assert.equal(pkg.devDependencies.autoprefixer, undefined);
  assert.match(css, /tailwindcss v4\./);
  // Vite's default target (Chrome 111, Safari 16.4, Firefox 114) writes media
  // queries in range syntax. A build.target override for older browsers, like
  // the Vite 4 one removed in CAL-1644, turns them back into min-width.
  assert.doesNotMatch(read('vite.config.js'), /^[^/]*\btarget\s*:/m);
  assert.match(css, /@media \(width>=640px\)/);
  assert.doesNotMatch(css, /@media[^{]*min-width/);
});

test('Spiderweb reports ESLint at merge and npm audit at release (CAL-2567)', () => {
  // Spiderweb's eslint adapter reads the flat config's JSON report; Archon
  // waits for that status rather than running ESLint a second time.
  const verify = JSON.parse(read('.spiderweb/verify.json'));
  assert.deepEqual(verify.tools, [
    { id: 'npm-audit', format: 'npm-audit', command: ['npm', 'audit', '--json', '--omit=dev'], stages: ['release'] },
    { id: 'eslint', format: 'eslint', command: ['npx', 'eslint', '.', '--format', 'json'], stages: ['merge'] },
  ]);
  assert.equal(pkg.scripts.lint, 'eslint .');
  const workflow = read('WORKFLOW.md');
  assert.match(workflow, /^ {4}await_status: spiderweb$/m);
  assert.equal(workflow.match(/^ {6}- npm run lint$/gm).length, 1);
});
