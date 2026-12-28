const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const brief = require("../lib/briefing.js");
const docs = path.resolve(__dirname, "../docs");
const read = name => fs.readFileSync(path.join(docs, name), "utf8");
const window = {};
vm.runInNewContext(read("sample.js"), { window });
const demo = structuredClone(window.honestBodySample);

test("online peak playback uses the original sentence boundaries in both languages", () => {
  const source = brief.sample;
  const cards = brief.build(source, source.date).groups[0].primaryCards;
  assert.equal(source.synthetic, true);
  assert.equal(demo.duration, source.duration);
  assert.deepEqual(demo.pressure, source.pressure.points.map(p => [p.t, p.value]));
  assert.deepEqual(demo.segments.map(s => [s.start, s.end, s.zh]), source.segments.map(s => [s.start, s.end, s.text]));
  assert.deepEqual(demo.segments.filter(s => s.peak).map(s => [s.start, s.peak, s.score]),
    cards.map(c => [c.start, c.points[0].t, c.points[0].value]));
  assert.equal(demo.segments[5].start, 33.43);
  assert.match(demo.segments[5].en, /follow-up for Friday/);
  for (const lang of ["zh", "en"]) {
    assert.ok(demo.segments.every(s => s[lang]?.trim()));
    assert.equal(demo.waveform[lang].length, 360);
    assert.ok(demo.waveform[lang].every(n => Number.isInteger(n) && n >= 0 && n <= 100));
    assert.ok(fs.statSync(path.join(docs, "media", "meeting-" + lang + ".mp3")).size > 10000);
  }
  assert.notDeepEqual(demo.waveform.zh, demo.waveform.en);
});

test("public replay has local assets, no autoplay or upload, and a complete workspace link", () => {
  const html = read("index.html");
  assert.doesNotMatch(html, /\bautoplay\b|type="file"|<iframe/i);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /href="studio\.html#life"/);
  assert.match(read("studio.html"), /MemoryBriefSample/);
  for (const [, src] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (/^https:\/\/|^#/.test(src)) continue;
    assert.ok(fs.existsSync(path.join(docs, src.split("#")[0])), src);
  }
});
