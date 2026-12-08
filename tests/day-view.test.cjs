const test = require("node:test");
const assert = require("node:assert/strict");
const day = require("../day-view.js");
const importer = require("../lib/import.js");

test("merge per day and per recording, split gaps and preserve evidence",()=>{
  const t=Date.parse("2026-12-01T23:30:00+08:00");
  const a={id:"a",title:"A",startMs:t,utcOffsetMinutes:480,synthetic:true,
    segments:[{id:"a1",start:0,end:5,text:"先看第一页。"},
              {id:"a2",start:12,end:20,text:"我们决定明天继续。"},
              {id:"a3",start:950,end:956,text:"我负责整理。"},
              {id:"a4",start:1850,end:1860,text:"跨日的原文。"}]};
  const b={...a,id:"b",startMs:t+7000,segments:[{id:"a1",start:0,end:5,text:"另一来源。"}]};
  const personal={...a,id:"private",synthetic:false};
  const rows=day.rowsFor([a,b,personal],true);
  assert.deepEqual(rows.map(x=>x.seg.id),["a1","a1","a2","a3","a4"]);
  assert.equal(rows.at(-1).day,"2026-12-02");
  assert.equal(new Set(rows.map(x=>x.key)).size,5);
  const groups=day.conversations(rows.filter(x=>x.day==="2026-12-01"));
  assert.deepEqual(day.extracts(groups).map(x=>x.seg.id),["a2","a1","a3"]);
});

test("AllDayRec subtitles retain device, supplied speaker and overlapping cues",()=>{
  const data="1\n00:00:00,300 --> 00:00:02,000\n[设备 1] 说话人 2：会上原句。\n\n"+
    "2\n00:00:01,700 --> 00:00:03,100\n[Device 2] Guest: Second source.\n";
  const parsed=importer.parseSubtitles(data,4,false,"AllDayRec-2026-12-01-1405.srt");
  assert.deepEqual(parsed.map(s=>[s.speaker,s.sourceLabel,s.text,s.self]),[
    ["说话人 2","设备 1","会上原句。",false],["Guest","Device 2","Second source.",false]]);
  assert.ok(parsed[1].start<parsed[0].end);
  const plain=importer.parseSubtitles(data,4,false,"normal.srt");
  assert.equal(plain[0].speaker,"");
  assert.match(plain[0].text,/设备 1/);
});
