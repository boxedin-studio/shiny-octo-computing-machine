/*
  Checks for the trickiest parts of build.js. GitHub runs this before each rebuild; a failure stops the rebuild,
  so a broken builder never reaches the site.   Run it yourself with:   node --test source/build.test.js
*/
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { slugify, toneOf, trackAddress, inlineDrawing, bodyFor, checkLocations } = require('./build.js');

test('a project name becomes a clean address', () => {
  assert.equal(slugify('Ply Table'), 'ply-table');
  assert.equal(slugify("  Café & Bar's  "), 'cafe-and-bars');
});

test('drawing colours become tones of the text and page colours', () => {
  assert.equal(toneOf('#000'), 'currentColor');
  assert.equal(toneOf('#ffffff'), 'var(--bg)');
  assert.equal(toneOf('none'), null);
});

test('every reference inside a drawing points at an id that exists', () => {
  const html = inlineDrawing({ name: 'test', slug: 'test' }, { drawing: '../test/gradient.svg' }, 1, null);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const refs = [...html.matchAll(/(?:url\(|href=")#([^)"]+)/g)].map(m => m[1]);
  assert.equal(ids.length, 3);
  assert.equal(refs.length, 5);                      // two in the style block, one written on a shape, two repeats of a shape
  refs.forEach(r => assert.ok(ids.includes(r), '#' + r + ' has no matching id'));
  assert.match(html, /stroke:currentColor/);
});

test('an old address still forwards after a rename and a move to another tab', () => {
  const rec = { current: 'ply-table', old: [] };     // a record from before tabs were stored
  trackAddress(rec, 'carpentry', 'ply-table');
  assert.deepEqual(rec.old, []);
  trackAddress(rec, 'furniture', 'big-ply-table');
  assert.deepEqual(rec.old, ['carpentry/ply-table']);
  trackAddress(rec, 'furniture', 'ply-table');
  assert.deepEqual(rec.old, ['carpentry/ply-table', 'furniture/big-ply-table']);
  trackAddress(rec, 'carpentry', 'ply-table');       // moved back: its own address must not forward to itself
  assert.deepEqual(rec.old, ['furniture/big-ply-table', 'furniture/ply-table']);
});

test('a mistake in images stops the build and names the project', async () => {
  const build = im => bodyFor({ name: 'ply table', slug: 'ply-table', medium: 'carpentry', images: [im] }, '');
  await assert.rejects(build({ src: 'ply-table/nope.jpg' }), /ply table: file not found/);
  await assert.rejects(build({ src: 'PLY-table/ply-table-01-benches.jpg' }), /ply table: file not found/);   // wrong capitals
  await assert.rejects(build({ drawing: 'nope.svg' }), /ply table: file not found/);
  await assert.rejects(build({ scr: 'ply-table/ply-table-01-benches.jpg' }), /ply table: entry 1 in images/);
});

test('an original photo that holds a location stops the build', async t => {
  const sharp = require('sharp'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'photos-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const save = (name, exif) => sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).withExif(exif).toFile(path.join(dir, name));
  await save('plain.jpg', { IFD0: { Make: 'Camera' }, IFD3: { GPSVersionID: '2 3 0 0' } });   // some cameras write an empty GPS block
  checkLocations(dir);
  for (const name of ['phone.jpg', 'phone.png', 'phone.webp']) {
    await save(name, { IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '41/1 17/1 0/1' } });
    assert.throws(() => checkLocations(dir), new RegExp(name));
    fs.unlinkSync(path.join(dir, name));
  }
});
