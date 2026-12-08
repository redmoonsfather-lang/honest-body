const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const engine=require("../lib/import.js");
const sample=require("../lib/sample.js");
const tests=[];
function t(name,fn){tests.push([name,fn]);}
function src(text,name="hr.csv") {return new File([text],name);}
const copy=()=>structuredClone(sample);
const ctx={startMs:sample.startMs,zone:"+08:00"};
const health=async(f)=>{
  const result={heart:[],intervals:[],duration:3600,warnings:new Set()};
  await engine.parseHealthFile(f,ctx,result);return result;
};
t("three distinct true sustained episodes, excludes exercise and missing coverage",()=>{
  const a=engine.analyze(sample);
  assert.equal(a.moments.length,3); assert.equal(new Set(a.moments.map(id=>a.byId[id].rise.start)).size,3);
  assert(a.byId.s07.stateKeys.includes("exercise"));assert(!a.byId.s07.stateKeys.includes("response"));
  assert(!a.byId.s11.stateKeys.includes("calm"));assert(!a.byId.s11.stateKeys.includes("response"));
  assert(a.byId.s02.stateKeys.includes("calm"));assert(a.byId.s02.stateKeys.includes("afterWake"));
});
t("blind source overlap evaluated once, equal-length windows and seeded replay",()=>{
  const a=engine.analyze(sample);
  assert.deepEqual(a,engine.analyze(copy()));
  assert.deepEqual(Object.values(a.groups).map(ids=>ids.length),[3,3,3]);
  assert.equal(new Set(a.blind.map(x=>x.id)).size,a.blind.length);
  assert(a.blind.some(x=>x.groups.length>1));
  assert(a.blind.every(x=>x.end-x.start===12 && a.byId[x.id].comparable));
  assert(a.groups.combined.some(id=>!a.groups.audio.includes(id)));
});
t("no HR produces ordinary audio and random comparisons, never infers calm",()=>{
  const d=copy();d.heart=[];d.intervals=[];
  const a=engine.analyze(d);assert.equal(a.moments.length,0);assert.equal(a.groups.combined.length,0);
  assert.equal(a.groups.audio.length,3);assert.equal(a.groups.random.length,3);assert.deepEqual(a.availableStates,[]);
});
t("long sample gaps split episodes; isolated spikes and background motion do not count",()=>{
  const d=copy();d.heart=d.heart.filter(p=>!(p.t>=720 && p.t<810));let a=engine.analyze(d);
  assert(!a.byId.s04.rise && !a.byId.s05.rise);
  d.heart=d.heart.map(p=>({...p,bpm:p.t===690?110:73}));
  a=engine.analyze(d);assert.deepEqual(a.moments,[]);
});
t("0.5s short of sustain is insufficient",()=>{
  const d=copy();d.heart=[];
  for(let t=0;t<=1020;t+=10)d.heart.push({t,bpm:t>=680 && t<=790?96:72});
  d.intervals=[];
  const a=engine.analyze(d);assert.equal(a.moments.length,0);
  d.heart.push({t:799.5,bpm:96});assert.equal(engine.analyze(d).moments.length,0);
  d.heart=d.heart.filter(p=>p.t!==800);d.heart.push({t:800,bpm:96});assert.equal(engine.analyze(d).moments.length,1);
});
t("hidden filters, before sleep and split midnight",()=>{
  const d=copy();d.startMs=Date.parse("2026-12-05T23:59:30+08:00");
  d.segments=d.segments.slice(0,2);d.segments[0].start=1;d.segments[0].end=10;d.intervals=[{type:"sleep",start:300,end:500}];
  assert.deepEqual(engine.days(d),["2026-12-05","2026-12-06"]);
  assert.deepEqual(Object.keys(engine.analyze(d).byId),["s01"]);
  assert(engine.analyze(d,{date:"2026-12-06"}).byId.s02.stateKeys.includes("beforeSleep"));
});
t("no transcript and short recording, transcript validation",()=>{
  const d=copy();d.segments=[{id:"recording",start:0,end:9,text:"整段录音",untranscribed:true}];d.audioUrl="a.wav";d.duration=9;
  const a=engine.analyze(d);assert.equal(a.blind.length,0);assert.equal(a.moments.length,0);
  assert.throws(()=>engine.parseSubtitles("1\n00:00:06,000 --> 00:00:16,000\n超过",9,false),/超出/);
  assert.throws(()=>engine.parseSubtitles("abc",10,false),/没有识别/);
  const rows=engine.parseSubtitles("WEBVTT\n\n00:02.000 --> 00:06.800 align:start\n<v 张>第一句。",10,false);
  assert.equal(rows[0].end,6.8);assert.equal(rows[0].speaker,"张");assert.equal(rows[0].self,false);
});
t("heart CSV normalizes UTC, explicit source zones, before-start and duplicates",async()=>{
  const x=await health(src("Timestamp UTC,BPM\n2026-12-05 06:01:00,76\n2026-12-05 05:55:00,70\n2026-12-01 06:01:00,72"));
  assert.deepEqual(x.heart,[{t:60,bpm:76},{t:-300,bpm:70}]);
  const csv="日期,时间,心率,时区\n2026-12-05,14:01:00,78,Asia/Shanghai";
  assert.deepEqual((await health(src(csv))).heart,[{t:60,bpm:78}]);
  await assert.rejects(()=>health(src("时间,心率\n2026-12-05 14:01,0")),/第 2 行/);
  await assert.rejects(()=>health(src("时间,心率\n2026-12-05 99:02,80")),/日期时间/);
});
t("WHOOP workout average remains interval only",async()=>{
  const a=await health(src("Workout start time,Workout end time,Average HR (bpm),Activity Name,Cycle timezone\n2026-12-05 14:05:00,2026-12-05 14:08:00,120,Walking,+08:00","workout.csv"));
  assert.equal(a.heart.length,0);assert.deepEqual(a.intervals,[{type:"walking",start:300,end:480}]);
});
t("WHOOP ZIP members, invalid/unknown ZIP and file header",async()=>{
  const a=await health(new File([fs.readFileSync(path.join(__dirname,"archive.zip"))],"whoop.zip"));
  assert.equal(a.heart.length,1);assert.equal(a.heart[0].bpm,77);assert.equal(a.intervals.length,1);
  await assert.rejects(()=>health(src("bad","whoop.zip")),/ZIP/);
  await assert.rejects(()=>health(src("average,person\n12,me")),/表头/);
});
t("old WHOOP JSON, Apple XML, no averaged heart, unmatched time stays empty",async()=>{
  const records=[{kind:"heart_rate",precision:"sample",start:"2026-12-05T14:00:10+08:00",value:72},{kind:"activity",precision:"interval",start:"2026-12-05T14:05:00+08:00",end:"2026-12-05T14:08:00+08:00",label:"运动"},{kind:"cycle",value:81,precision:"interval"}];
  const a=await health(src(JSON.stringify({records}),"health.json"));assert.equal(a.heart.length,1);assert.equal(a.intervals.length,1);
  const b=await health(src('<HealthData><Record type="HKQuantityTypeIdentifierHeartRate" startDate="2026-12-05 14:01:08 +0800" value="85" unit="count/min"/><Record type="HKQuantityTypeIdentifierRestingHeartRate" startDate="2026-12-05 14:02:00 +0800" value="68" unit="count/min"/></HealthData>',"export.xml"));
  assert.deepEqual(b.heart,[{t:68,bpm:85}]);
});
t("ambiguous local time requires a UTC offset",()=>{
  assert.throws(()=>engine.parseAbsoluteTime("2026-11-01 01:30","America/New_York"),/夏令时/);
  assert.equal(engine.parseAbsoluteTime("2026-11-01 01:30-04:00",""),Date.parse("2026-11-01T01:30:00-04:00"));
});
(async()=>{for(const [name,fn] of tests){await fn();console.log("PASS "+name);}console.log("Passed "+tests.length+" checks.");})().catch(e=>{console.error(e);process.exitCode=1;});
