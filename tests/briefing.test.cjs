const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const brief=require("../lib/briefing.js");
const oldSample=require("../lib/sample.js");
const home=path.resolve(__dirname,"..");
const real=()=>({...structuredClone(brief.sample),id:"local-import",synthetic:false,
  recordings:[],segments:brief.sample.segments.map(s=>({...s,recordingId:"same-call"}))});

test("one continuous PCM, multiple distinct speech-backed peaks, four ordinary turns omitted",()=>{
  const d=brief.sample,b=brief.build(d,d.date),g=b.groups[0];
  assert.equal(b.groups.length,1);assert.equal(b.stats.peaks,3);assert.equal(b.stats.uniqueQuotes,3);
  assert.equal(d.segments.length,7);assert.equal(g.summaryKind,"curated");
  assert.deepEqual(g.cards.map(c=>c.segmentId),["brief-2","brief-4","brief-6"]);
  assert.equal(new Set(g.cards.map(c=>c.quote)).size,3);assert.equal(new Set(g.cards.map(c=>c.summary)).size,3);
  const bytes=fs.readFileSync(path.join(home,d.audioUrl));
  assert.equal(bytes.toString("ascii",0,4),"RIFF");assert.equal(bytes.readUInt16LE(22),1);
  const rate=bytes.readUInt32LE(24), start=bytes.indexOf(Buffer.from("data"))+8;
  assert.equal(rate,16000);assert(Math.abs((bytes.length-start)/(rate*2)-d.duration)<.001);
  for(const [i,c] of g.cards.entries()) {
    assert.equal(c.points.length,1);assert.equal(c.points[0].kind,"peak");assert(c.playable);
    assert.equal(c.audio.url,d.audioUrl);assert.equal(c.audio.complete,true);assert.equal(c.summaryKind,"curated");
    const peak=c.points[0];const expected=[11,23.5,37.25][i];assert.equal(peak.t,expected);
    assert(c.start<peak.t&&peak.t<c.end);
    const clip=brief.playWindow(c,peak);assert.equal(clip.start,expected);assert.equal(clip.end,c.end);
    const at=start+Math.round(rate*expected)*2;let sum=0;
    for(let j=-480;j<480;j++){const v=bytes.readInt16LE(at+2*j);sum+=v*v;}
    assert(Math.sqrt(sum/960)>100,"peak is in a voiced portion of the actual file");
  }
  assert.deepEqual(g.summarySources,["brief-2","brief-4","brief-6"]);
});
test("three exact peaks inside a single older phrase form only one quote card",()=>{
  const out=brief.build(oldSample,oldSample.date);
  const c=out.groups.flatMap(g=>g.cards).find(c=>c.segmentId==="s04");
  assert.equal(c.points.length,3);assert.equal(c.audio.start,0);
  assert.deepEqual(c.points.map(p=>brief.playWindow(c,p).start),[1.5,4,6.25]);
  assert.equal(out.groups.length,3,"separate clips with no shared recording identifier are distinct");
  assert.equal(out.unmatched.length,1);
});
test("fresh import computes evidence-based excerpts, keeps qualifier and quotes, disallows demo summary",()=>{
  const d=real();d.segments.find(s=>s.id==="brief-2").text="嗯，先把文件打开。这个问题我明天下午五点之前负责处理。";
  const g=brief.build(d,d.date).groups[0],c=g.cards[0];
  assert.equal(c.summary,"这个问题我明天下午五点之前负责处理。");
  assert(c.quote.includes(c.summary));assert(g.summary.includes(c.summary));assert.equal(g.summaryKind,"extractive");
  assert.equal(c.summaryKind,"extractive");
  assert.equal(brief.extractive("如果预算审批通过。那我周五安排复测。"),"如果预算审批通过。那我周五安排复测。");
  assert.equal(brief.extractive("我们周五上线。更正，周五只是讨论，不会上线。"),"我们周五上线。更正，周五只是讨论，不会上线。");
});
test("coarse time ranges, single readings, multiple recordings, and absent audio remain distinct",()=>{
  const d=real();d.audioUrl="";d.recordings=[];
  d.segments=[{id:"a",recordingId:"morning",recordingTitle:"上午讨论",start:2,end:9,text:"我来跟进。",audioStart:1,clipDuration:10,audioUrl:"a.wav"},
    {id:"b",recordingId:"afternoon",recordingTitle:"午间例会",start:14,end:17,text:"什么时候可以核对？",audioStart:13,clipDuration:9,audioUrl:"b.wav"}];
  d.pressure={source:"截图",unit:"分",scaleMin:0,scaleMax:3,points:[{t:41,value:2.8,precisionSeconds:60}],ranges:[{start:0,end:30,min:1.8,max:2.8}]};
  let b=brief.build(d,d.date);assert.equal(b.groups.length,2);assert.equal(b.stats.peaks,0);
  assert.deepEqual(b.groups.map(g=>g.cards[0].matched),["range","range"]);
  assert.deepEqual(b.groups.map(g=>g.cards[0].points.length),[0,0]);
  assert.deepEqual(b.groups.map(g=>g.cards[0].audio.start),[1,1]);
  assert.equal(b.unmatched.length,1);assert.equal(b.unmatched[0].playable,false);assert.equal(b.unmatched[0].kind,"point");
  d.pressure={...d.pressure,points:[{t:0,value:2.8,precisionSeconds:60}],ranges:[]};
  b=brief.build(d,d.date);assert(b.groups.every(g=>g.cards[0].matched==="minute" && g.exactPointCount===0));
});
test("ambiguous simultaneous words cannot acquire a single attributed sentence summary",()=>{
  const d=real(),s=d.segments[1];
  d.segments.push({...s,id:"other",text:"我有不同意见。",speaker:"另一个人"});
  let b=brief.build(d,d.date),ambiguous=b.groups[0].cards.find(c=>c.matched==="ambiguous");
  assert.equal(ambiguous.alternatives.length,2);assert.equal(ambiguous.quote,"");assert.equal(ambiguous.summaryKind,"unavailable");
  assert.equal(b.groups[0].primaryCards.length,2);
  d.segments.at(-1).recordingId="parallel-recording";
  b=brief.build(d,d.date);assert.equal(b.unmatched.filter(i=>i.matched==="ambiguous").length,1);
  assert.equal(b.groups[0].primaryCards.length,2);
});
test("no raw audio or no valid transcript never invents playback or a summary; no sensor gives no group",()=>{
  const d=real();
  d.audioUrl="";let b=brief.build(d,d.date);
  assert.equal(b.groups[0].cards[0].playable,false);assert.equal(brief.playWindow(b.groups[0].cards[0]),null);
  d.audioUrl="local.wav";d.segments.forEach(s=>s.untranscribed=true);
  b=brief.build(d,d.date);assert.equal(b.groups.length,0);assert.equal(b.unmatched.length,3);
  assert(b.unmatched.every(i=>i.playable&&i.summaryKind==="unavailable"));
  d.pressure=undefined;b=brief.build(d,d.date);assert.equal(b.groups.length,0);assert.equal(b.stats.peaks,0);
});
test("five distinct candidate quotes retain all five and summarize the strongest three in time order",()=>{
  const d=real();d.duration=90;
  d.segments=[10,25,40,55,70].map((t,i)=>({id:String(i),recordingId:"unit",start:t-2,end:t+2,text:"方案 "+(i+1)+" 需要再核对。"}));
  const heights=[2.2,2.8,2.5,2.9,2.7],centers=[10,25,40,55,70];d.pressure.points=[];
  for(let t=0;t<90;t+=.25) {
    let value=.6;
    for(const [i,center] of centers.entries())value+=(heights[i]-.6)*Math.exp(-((t-center)**2)/(2*.8**2));
    d.pressure.points.push({t,value:Number(value.toFixed(2))});
  }
  const g=brief.build(d,d.date).groups[0];
  assert.equal(g.cards.length,5);assert.equal(g.exactPointCount,5);
  assert.deepEqual(g.primaryCards.map(c=>c.segmentId),["1","3","4"]);
  assert.deepEqual(g.summarySources,["1","3","4"]);
  assert(!g.summary.includes("方案 1"));assert(!g.summary.includes("方案 3"));
});
