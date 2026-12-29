"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const E=require("../lib/import.js");
const B=require("../lib/briefing.js");
const P=require("../lib/stress.js");
const R=require("../lib/review.js");
const C=require("../tools/local-library/capture/check.js");
const clean={...B.sample,heart:[],pressure:null};
const fixture={...clean,heart:R.sampleHeart()};
const sample=t=>({t,bpm:t>=0&&t<=120?85:70});
const signal=Array.from({length:1200},(_,i)=>sample(i-661));
const intervals={...fixture,intervals:[{type:"exercise",start:0,end:180}]};
const analyze=heart=>E.analyze({...fixture,heart});
const scores=(data,csv)=>({...data,pressure:P.csvPressure(csv,data)});

test("Three independent sources select the appropriate first view",()=>{
  assert.equal(R.channels(clean).route,"timeline");
  assert.equal(R.channels(fixture).route,"today");
  assert.equal(R.channels(B.sample).route,"pressure");
  assert.equal(R.channels({...B.sample,heart:fixture.heart}).route,"pressure");
  assert.equal(R.channels({...clean,heart:[{t:-15,bpm:80}]}).route,"timeline");
  assert.equal(R.channels({...clean,intervals:intervals.intervals}).route,"timeline");
  assert.equal(R.channels({...fixture,pressure:{points:[{t:4,value:null,valid:false}]}}).route,"today");
  assert.equal(R.channels(scores(fixture,"elapsed_seconds,stress\n2,0.5")).route,"today");
});

test("A 120 s episode starting one tick after the grid is retained, 119 s is rejected",()=>{
  const result=analyze(signal);
  assert.deepEqual(result.rises,[{start:0,end:120,base:70,amount:15}]);
  assert.equal(result.moments[0],"brief-6");
  assert.deepEqual(analyze(signal.filter(p=>p.t!==120)).rises,[]);
  assert.deepEqual(analyze(signal.filter(p=>p.t>=-50)).rises,[]);
  assert.deepEqual(analyze(signal.filter(p=>p.t<0 || p.t>=90)).rises,[]);
});

test("Sliding baseline handles duplicates, gaps, multiple rises and motion",()=>{
  assert.deepEqual(analyze([...signal,...signal]).rises,analyze(signal).rises);
  assert.equal(analyze(signal.filter(p=>p.t<=-75 || p.t>=-30)).rises.length,1);
  assert.equal(analyze(signal.filter(p=>p.t<=-76 || p.t>=-30)).rises.length,0);
  assert.equal(analyze(signal.filter(p=>p.t<=50 || p.t>=96)).rises.length,0);
  assert.equal(E.analyze(intervals).rises.length,0);
  const later=signal.map(({t,bpm})=>({t:t+1200,bpm}));
  const long=E.analyze({...fixture,duration:1300,heart:[...signal,...later]});
  assert.deepEqual(long.rises.map(r=>r.start),[0,1200]);
});

test("A recording without captions can have a time interval but no suggested quotation",()=>{
  const result=E.analyze({...fixture,segments:[{id:"audio",start:0,end:46.26,untranscribed:true,text:""}]});
  assert.equal(result.rises.length,1);
  assert.deepEqual(result.moments,[]);
  const foreign={...fixture.segments[5],id:"other",start:33.45,recordingId:"separate"};
  assert.deepEqual(R.context({...fixture,segments:[...fixture.segments,foreign]},fixture.segments[5]).map(s=>s.id),
    ["brief-5","brief-6","brief-7"]);
});

test("Wording changes the suggested line, never the measured interval",()=>{
  const one=E.analyze(fixture);
  const two=E.analyze({...fixture,segments:fixture.segments.map((s,i)=>({...s,text:i===1?"I'll follow up on Friday.":"Okay."}))});
  assert.deepEqual(two.rises,one.rises);
  assert.deepEqual(two.moments,["brief-2"]);
  assert.notDeepEqual(one.moments,two.moments);
});

test("Window scores preserve every overlapping sentence without fabricating peaks",()=>{
  const d=scores(clean,"elapsed_seconds,stress,precision_seconds\n8,2.8,30");
  const a=P.analyze(d);
  assert.equal(a.points.length,0);
  assert.equal(a.peaks.length,0);
  assert.equal(a.ranges.length,1);
  assert.equal(P.match(d,a.ranges[0]).rows.length,5);
  const group=B.build(d,d.date).groups[0];
  assert.equal(group.cards.length,5);
  assert.ok(group.cards.every(c=>c.matched==="range" && c.windows[0].precisionSeconds===30));
  assert.equal(R.channels(d).route,"pressure");
});
test("Minute-only rows, cropped windows and outside scores stay distinct",()=>{
  const d=scores(clean,"timestamp,stress\n2026-12-05T15:10+08:00,2.9");
  assert.equal(P.analyze(d).ranges[0].end,60);
  const offset=scores(clean,"elapsed_seconds,stress,precision_seconds\n-15,2.7,30\n-90,2.8,30\n46.26,2.9,0");
  assert.equal(offset.pressure.importStats.outside,2);
  assert.equal(P.analyze(offset).ranges.length,1);
  assert.equal(P.analyze(offset).points.length,0);
  assert.throws(()=>scores(clean,"elapsed_seconds,stress,precision_seconds\n2,2.6,-1"),/窗口秒数/);
  assert.throws(()=>scores(clean,"elapsed_seconds,stress,precision_seconds\n2,2.6,abc"),/窗口秒数/);
  assert.equal(R.channels(scores(clean,"elapsed_seconds,stress\n90,2.8")).route,"timeline");
});
test("Raw audio remains playable when a pressure reading has no caption",()=>{
  const d={...B.sample,segments:[{id:"raw",start:0,end:46.26,text:"",untranscribed:true}]};
  const unmatched=B.build(d,d.date).unmatched;
  assert.equal(unmatched.length,3);
  assert.ok(unmatched.every(c=>c.audio && c.audio.start>=0 && c.audio.end<=d.duration));
});

test("Batch import checks the recording pair, UTC milliseconds and absent files",async()=>{
  const report={capture:"microphone",audio:"demo.webm",start:"2026-12-05T07:10:00.123Z",duration:12,heartRateSamples:3};
  const meta=new File([JSON.stringify(report)],"timing.json"),audio=new File(["audio"],"demo.webm");
  const csv=new File(["csv"],"hr-demo.csv");
  const ready=await R.readCapture([audio,csv,meta]);
  assert.equal(ready.localTime,"2026-12-05T15:10:00.123");
  assert.equal(ready.csv,csv);
  await assert.rejects(R.readCapture([audio,csv]),/自测录音/);
  await assert.rejects(R.readCapture([meta,audio,new File(["other"],"hr-2.csv")]),/不配套/);
  await assert.rejects(R.readCapture([meta,new File(["renamed"],"renamed.webm")]),/不一致/);
  assert.match((await R.readCapture([meta,audio])).message,/未选 CSV/);
});

test("Capture checks include boundary gaps, duplicate samples and missing first 10 minutes",()=>{
  assert.equal(C.coverage([0,45,90],135).continuous,true);
  assert.equal(C.coverage([90,45,90],136).continuous,false);
  assert.equal(C.coverage([90,45,90],136).count,2);
  assert.equal(C.coverage([],1200).longestGap,1200);
  const samples=Array.from({length:1200},(_,t)=>[new Date(t*1000).toISOString(),70]);
  const take={start:new Date(0).toISOString(),duration:1200,samples:samples.filter((_,i)=>i<=900||i>=951),marks:[4,1188]};
  const r=C.report(take);
  assert.equal(r.whole.gapsOver45[0].seconds,51);
  assert.equal(r.firstTenMinutesCovered,true);
  assert.ok(r.fullLength&&r.bookends);
  assert.equal(C.report({...take,samples:samples.slice(80)}).firstTenMinutesCovered,false);
});

test("Acoustic check recognises the scheduled pattern, ignores silence and a single tone",()=>{
  const rate=8000,pcm=new Float32Array(rate*7);
  function sound(at,hz,secs) {
    for(let i=0;i<secs*rate;i++)pcm[Math.round(at*rate)+i]=.12*Math.sin(i*2*Math.PI*hz/rate);
  }
  assert.equal(C.detect(pcm,rate,1).audioAt,null);
  sound(1,1450,.35);
  assert.equal(C.detect(pcm,rate,1).audioAt,null);
  for(const t of [1.9,5.95])for(const [i,f] of C.frequencies.entries())sound(t+i*.1,f,.07);
  const detected=C.auditAudio(pcm,rate,[1.8,5.8]);
  assert.ok(Math.abs(detected.changeMs-50)<=10);
  assert.equal(detected.seconds,7);
});

test("Sample receipts beyond the decoded audio end remain available but are counted separately",()=>{
  const d={...clean,duration:1201.08,heart:[{t:.914,bpm:70},{t:52.1,bpm:70},{t:1201.101,bpm:70}]};
  const c=R.channels(d);
  assert.deepEqual([c.total,c.samples.length,c.before,c.after],[3,2,0,1]);
  const notes=R.note(d,c,E.analyze(d)).join(" ");
  assert.match(notes,/录音结束后 1 个/);
  assert.match(notes,/51\.186 秒/);
});
