const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const life=require("../lib/life-sample.js");
const brief=require("../lib/briefing.js");

test("one synthetic date joins every playable session to its clock and its original words",()=>{
  const recordings=[...global.MemorySampleDay,global.MemorySample,brief.sample];
  const links=life.events.filter(e=>e.sessionId);
  assert.equal(links.length,6);
  assert.deepEqual(links.map(e=>e.time),["08:10","08:45","12:45","14:00","15:10","18:20"]);
  for(const event of links) {
    const rec=recordings.find(r=>r.id===event.sessionId);
    assert.equal(rec.date,life.date);
    assert.ok(rec.synthetic);
    assert.equal(life.startMs+event.minute*60000,rec.startMs);
    assert.equal(event.detail,rec.segments[0].text);
    for(const seg of rec.segments) {
      const file=path.resolve(__dirname,"..",seg.audioUrl||rec.audioUrl);
      assert.ok(fs.statSync(file).size>1000);
      assert.ok(seg.start>=0 && seg.start<seg.end && seg.end<=rec.duration);
    }
  }
  assert.deepEqual(life.events.map(e=>e.minute),life.events.map(e=>e.minute).sort((a,b)=>a-b));
});

test("morning sleep, exercise recovery, steps and chart readings share the same minute series",()=>{
  for(const list of [life.pressure,life.heart,life.steps]) {
    assert.equal(list.length,1440);
    list.forEach((point,i)=>assert.equal(point.minute,i));
  }
  assert.ok(life.pressure.every(p=>p.value>=0 && p.value<=3));
  assert.equal(life.metrics.steps,life.steps.reduce((sum,s)=>sum+s.count,0));
  const activity=life.activity;
  assert.equal(activity.steps,life.steps.slice(activity.startMinute,activity.endMinute).reduce((sum,s)=>sum+s.count,0));
  assert.equal(activity.peakHeart,Math.max(...life.heart.slice(activity.startMinute,activity.endMinute).map(s=>s.value)));
  assert.equal(activity.afterTenMinutesHeart,life.heart[activity.endMinute+10].value);
  assert.ok(activity.afterTenMinutesHeart<activity.finishHeart);
  assert.equal(life.sleep.durationMinutes,(life.sleep.endMs-life.sleep.startMs)/60000);
  assert.equal(life.sleep.durationMinutes,466);
  assert.deepEqual(life.heart.filter(p=>p.value===null).map(p=>p.time),["14:36","14:37"]);
  const studioOverlap=life.pressure.find(p=>p.time==="14:49");
  assert.equal(studioOverlap.recordingSamples,4);
  assert.equal(studioOverlap.recordingMax,.62);
  assert.ok(studioOverlap.value>=studioOverlap.recordingMax);
  for(const t of ["14:11","14:34","15:10"]) {
    const point=life.pressure.find(p=>p.time===t);
    assert.equal(point.value,point.recordingMax);
    assert.ok(Math.abs(point.value-life.pressure[point.minute-1].value)<.3);
    assert.ok(Math.abs(point.value-life.pressure[point.minute+1].value)<.3);
  }
});

test("15:10 minute maximum comes from three different original sentences in the continuous audio",()=>{
  const recording=brief.sample;
  assert.equal(recording.title,"返回键试用复盘");
  const cards=brief.build(recording,life.date).groups[0].cards;
  assert.deepEqual(cards.map(c=>[c.points[0].t,c.points[0].value,c.start,c.end]),[
    [11,2.22,7.89,13.91],[23.5,2.95,19.84,27.37],[37.25,2.57,33.43,40.94]
  ]);
  const widths=cards.map(c=>{
    let count=0;
    const points=recording.pressure.points;
    const crest=points.findIndex(p=>p.t===c.points[0].t);
    for(let i=crest;i>=0 && points[i].value>=2.10;i--)count++;
    for(let i=crest+1;i<points.length && points[i].value>=2.10;i++)count++;
    return count;
  });
  assert.ok(widths[1]>widths[0] && widths[1]>widths[2]);
  const minute=life.pressure.find(p=>p.time==="15:10");
  assert.equal(minute.value,Math.max(...recording.pressure.points.map(p=>p.value)));
  assert.equal(minute.sessionId,life.featuredRecordingId);
});
