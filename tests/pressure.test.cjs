const test=require("node:test");
const assert=require("node:assert/strict");
const P=require("../lib/stress.js");
const sample=require("../lib/sample.js");

const signal=(points,extra={})=>({...sample,pressure:{scaleMin:0,scaleMax:3,source:"测试压力",unit:"分",maxGapSeconds:2,points,...extra}});
const values=a=>a.map((value,t)=>({t,value}));
test("same original spoken clip has three time-specific playable peaks",()=>{
  const a=P.analyze(sample,{date:sample.date});
  const first=a.peaks.filter(p=>p.t>=685&&p.t<694);
  assert.deepEqual(first.map(p=>p.t),[686.5,689,691.25]);
  const starts=first.map(p=>{const m=P.match(sample,p);assert.equal(m.rows[0].segment.id,"s04");
    const clip=P.windowFor(m.rows[0].source,m.rows[0].segment,p,"point");assert.equal(clip.url,"assets/s04.mp3");return clip.start;});
  assert.deepEqual(starts,[1.5,4,6.25]);
  assert.equal(P.match(sample,a.peaks.at(-1)).rows.length,0);
});
test("heart-only, invalid, gaps and single-pulse noise never establish pressure peaks",()=>{
  assert.equal(P.analyze({...sample,pressure:undefined}).items.length,0);
  assert.equal(P.analyze(signal(values([0,0,2.8,0,0]))).peaks.length,0);
  const g=signal([{t:0,value:1},{t:1,value:2.1},{t:2,value:2.7},{t:20,value:1}]);
  assert.equal(P.analyze(g).peaks.length,0);
  const broken=signal(values([0,1.9,2.7,2.4,1]));broken.pressure.points.push({t:2,value:1.9});
  const a=P.analyze(broken);assert.equal(a.invalid,1);assert.equal(a.runs.length,2);assert.equal(a.peaks.length,0);
});
test("plateau collapses to one observed timestamp; parameter changes filter peaks",()=>{
  const d=signal(values([0,.5,1.9,2.7,2.7,2.7,1.9,.5,0]));
  const a=P.analyze(d);assert.equal(a.peaks.length,1);
  assert.deepEqual([a.peaks[0].t,a.peaks[0].plateauStart,a.peaks[0].plateauEnd],[4,3,5]);
  assert.equal(P.analyze(d,{threshold:2.9}).peaks.length,0);
});
test("estimated ranges remain independent from exact readings and match only overlapping recordings",()=>{
  const d=signal([{t:130,value:2.8,precisionSeconds:60}],{ranges:[{start:40,end:110,min:1.8,max:2.8,precisionSeconds:70}]});
  const a=P.analyze(d);assert.equal(a.peaks.length,0);assert.equal(a.points.length,1);
  assert.deepEqual(a.items.map(i=>i.kind),["range","point"]);
  const range=P.match(d,a.ranges[0]);assert.equal(range.rows.length,1);assert.equal(range.rows[0].segment.id,"s01");
  assert.equal(P.match(d,a.items[1]).rows.length,0);
});
test("CSV requires stress column, validates time and scale, preserves zero, reports out-of-window readings",async()=>{
  const f=new File(["timestamp,stress,quality,source\n2026-12-05T06:00:00Z,0,ok,我的设备\n2026-12-05T14:00:05+08:00,,missing,我的设备\n2026-12-06T14:00:00+08:00,2,ok,我的设备"],"stress.csv");
  const d=await P.importCsv(f,sample);assert.equal(d.pressure.points[0].value,0);
  assert.deepEqual(d.pressure.importStats,{rows:3,outside:1,invalid:1});
  assert.equal(d.pressure.synthetic,false);assert.equal(d.pressure.source,"我的设备");
  assert.throws(()=>P.csvPressure("timestamp,bpm\n2026-12-05T06:00:00Z,65",sample),/BPM/);
  assert.throws(()=>P.csvPressure("elapsed_seconds,stress\n2,26",sample),/量程/);
  assert.equal(P.csvPressure("elapsed_seconds,stress,scale_max\n2,26,100",sample).scaleMax,100);
  assert.throws(()=>P.csvPressure("elapsed_seconds,stress,scale_max\n2,2.2,3\n3,26,100",sample),/量程/);
});
test("audio anchors respect offsets, clipping, no transcript and minute-granularity overlap",()=>{
  const d={...sample,audioUrl:"",duration:500,segments:[{id:"x",start:100,end:120,audioStart:95,clipDuration:30,audioUrl:"excerpt.wav",text:"一区间"}]};
  let item={kind:"peak",t:111};
  let pair=P.match(d,item),entry=pair.rows[0];
  assert.equal(P.windowFor(entry.source,entry.segment,item,"point").start,16);
  assert.deepEqual(P.windowFor(entry.source,entry.segment,item,"context"),{url:"excerpt.wav",start:1,end:30,absoluteStart:96,absoluteEnd:125});
  item={kind:"point",t:60,value:2.8,precisionSeconds:60};
  assert.equal(P.match(d,item).coarse,true);assert.equal(P.match(d,item).rows.length,1);
  assert.equal(P.windowFor(entry.source,entry.segment,item,"point").start,5);
  pair=P.match({...d,audioUrl:"whole.wav",segments:[]},{kind:"peak",t:450});assert.equal(pair.rows.length,0);assert.equal(pair.raw.url,"whole.wav");
  assert.equal(P.analyze(signal(values([1,2,1])),{date:"2026-12-06"}).points.length,0);
});
