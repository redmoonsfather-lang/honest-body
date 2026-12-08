const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {meetingCues} = require('../app/cues.js');
const {heartRateBpm, receiptTimestamp} = require('../capture/hrs.js');
const directory = path.join(__dirname, '../demo/synthetic-review');
const json = name => JSON.parse(fs.readFileSync(path.join(directory,name),'utf8'));
const decode = bytes => heartRateBpm(new DataView(Uint8Array.from(bytes).buffer));

test('wording cues retain literal evidence', () => {
  const cues = json('transcript.json').segments.map(s => meetingCues(s.text));
  assert.deepEqual(cues, [[],['复问措辞 · 再确认一下'],['数量或期限 · 三份'],['承诺措辞 · 我负责']]);
  assert.deepEqual(meetingCues('The light is green.'), []);
  assert.equal(meetingCues("I'll send it in 3 days.").length, 2);
});

test('Heart Rate Measurement formats and invalid frames', () => {
  assert.equal(decode([0,72]),72);
  assert.equal(decode([1,4,1]),260);
  assert.equal(decode([30,72,3,0,64,3]),72);
  for (const bytes of [[],[0],[1,72],[0,0],[4,80],[8,72],[16,72],[16,72,1],[128,80]]) {
    assert.equal(decode(bytes),null);
  }
});

test('synthetic notifications through the capture clock reproduce the import CSV and sentence gaps', () => {
  const wall = json('meta.json').started_epoch_ms + 1000*json('board_state.json').media_offset_s;
  const recording = {wall, mono:759.25};
  const points = json('notifications.json').map(n => [
    receiptTimestamp(recording.mono+n.receiptOffsetMs,recording),decode(n.payload)
  ]);
  const csv = fs.readFileSync(path.join(directory,'heart-rate.csv'),'utf8').trim().split(/\r?\n/);
  assert.deepEqual(points, csv.slice(1).map(line => {
    const [timestamp,bpm] = line.split(',');
    return [new Date(timestamp).toISOString(),Number(bpm)];
  }));
  const counts = json('transcript.json').segments.map(s => points.filter(([stamp]) =>
    Date.parse(stamp) >= wall+s.start*1000 && Date.parse(stamp) < wall+s.end*1000).length);
  assert.deepEqual(counts,[1,1,0,1]);
});
