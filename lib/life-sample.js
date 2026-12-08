// All timestamps refer to a fictional day in UTC+08:00. No personal samples,
// proprietary stress model, or device exports are used in this generator.
(function (root) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) {
    require("./sample.js");
    require("./sample-day.js");
    require("./briefing.js");
  }
  const date="2026-12-05";
  const startMs=Date.parse(date+"T00:00:00+08:00");
  const fromMinute=minute=>String(Math.floor(minute/60)).padStart(2,"0")+":"+String(Math.floor(minute%60)).padStart(2,"0");
  const fromTime=time=>{const [h,m]=time.split(":").map(Number);return h*60+m;};
  const clamp=(n,low,high)=>Math.max(low,Math.min(n,high));
  const mean=values=>values.reduce((sum,v)=>sum+v,0)/values.length;
  const median=values=>{const ordered=values.slice().sort((a,b)=>a-b);return (ordered[(ordered.length-1)>>1]+ordered[ordered.length>>1])/2;};
  const sleep={
    startTime:"23:26",endTime:"07:12",startMs:Date.parse("2026-12-04T23:26:00+08:00"),
    endMs:Date.parse(date+"T07:12:00+08:00"),source:"合成睡眠起止记录"
  };
  sleep.durationMinutes=(sleep.endMs-sleep.startMs)/60000;
  const walks=[
    {title:"步行到车站",startTime:"07:48",endTime:"08:08",cadence:84},
    {title:"午间河堤步行",startTime:"12:20",endTime:"12:52",cadence:96},
    {title:"傍晚步行回家",startTime:"18:38",endTime:"18:56",cadence:87}
  ];
  for(const walk of walks) {
    walk.startMinute=fromTime(walk.startTime);
    walk.endMinute=fromTime(walk.endTime);
    walk.durationMinutes=walk.endMinute-walk.startMinute;
    walk.source="合成活动区间与分钟步数";
  }
  // Changes are targets. The sensor channels approach them with lag and
  // independent, repeatable noise instead of joining preset chart vertices.
  // Each row is [time, stress target 0–3, heart target BPM].
  const shifts=[
    ["00:00",.28,53],["01:10",.13,48],["02:48",.36,54],["03:24",.19,49],
    ["05:02",.42,52],["06:23",.25,50],["07:02",.62,57],["07:12",.88,68],
    ["07:48",1.46,94],["08:08",.86,75],["08:36",1.15,74],["08:45",1.78,82],
    ["09:06",.65,68],["10:00",.94,71],["10:47",1.38,78],["11:15",.78,69],
    ["12:02",.71,76],["12:20",1.46,101],["12:34",2.04,119],["12:43",1.40,103],
    ["12:52",.56,71],["12:55",.32,61],["13:45",.75,70],["14:00",1.32,77],
    ["14:12",1.72,88],["14:26",1.14,73],["14:34",1.68,87],["14:45",1.11,75],
    ["15:00",1.71,82],["15:06",2.20,92],["15:13",1.44,80],["15:32",.79,68],
    ["16:07",1.29,78],["16:26",.96,72],["17:31",1.19,73],["18:20",1.62,80],
    ["18:38",1.39,98],["18:56",.85,77],["19:15",.89,71],["19:48",.53,64],
    ["20:19",.80,70],["21:06",.62,65],["22:08",.41,62],["23:24",.23,54]
  ].map(([time,stress,bpm])=>({minute:fromTime(time),stress,bpm}));
  let seed=0x261205;
  function random() {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const pressure=[],heart=[],steps=[];
  let shift=0, level=.28, pulse=52, variation=0, pulseNoise=0;
  for(let minute=0;minute<1440;minute++) {
    if(shift+1<shifts.length && shifts[shift+1].minute===minute)shift++;
    const stage=shifts[shift],time=fromMinute(minute);
    variation=.90*variation+(random()-.5)*.105;
    pulseNoise=.76*pulseNoise+(random()-.5)*3.4;
    level+=(stage.stress-level)*.119;
    pulse+=(stage.bpm-pulse)*(stage.bpm>pulse?.21:.14);
    pressure.push({minute,time,value:Number(clamp(level+variation,.03,3).toFixed(2))});
    heart.push({minute,time,value:Math.round(pulse+pulseNoise)});
    const walk=walks.find(w=>minute>=w.startMinute && minute<w.endMinute);
    const awake=minute>=432 && minute<1404 && !(minute>=775 && minute<825);
    const count=walk ? Math.round(walk.cadence-9+random()*18)
      : awake && random()<.075 ? 2+Math.floor(random()*25) : 0;
    steps.push({minute,time,count});
  }
  // The recordings and dashboard share absolute timestamps. When a recording
  // supplies denser readings, use the minute's highest stress and mean pulse.
  // The missing heart-rate section of the rehearsal stays missing.
  const recordings=[...root.MemorySampleDay,root.MemorySample,root.MemoryBriefSample];
  const featuredRecordingId=root.MemoryBriefSample.id;
  const background=pressure.map(p=>p.value);
  const anchors=[];
  function grouped(samples,offset,key) {
    const buckets=new Map();
    for(const sample of samples) {
      if(sample.t<0)continue;
      const minute=Math.floor(offset+sample.t/60);
      if(!buckets.has(minute))buckets.set(minute,[]);
      buckets.get(minute).push(sample[key]);
    }
    return buckets;
  }
  for(const recording of recordings) {
    const offset=(recording.startMs-startMs)/60000;
    const samples=recording.pressure?.points || [];
    for(const [minute,values] of grouped(samples,offset,"value")) {
      const point=pressure[minute];
      point.recordingMax=Math.max(...values);
      point.recordingSamples=values.length;
      point.sessionId=recording.id;
      // A few observed seconds never replace the other 59 seconds in a bin.
      point.value=Math.max(point.value,point.recordingMax);
      if(point.recordingMax>background[minute])anchors.push(minute);
    }
    if(recording.heart.length) {
      const bpmByMinute=grouped(recording.heart,offset,"bpm");
      for(let minute=Math.floor(offset); minute<offset+recording.duration/60; minute++) {
        const values=bpmByMinute.get(minute);
        heart[minute].value=values?Math.round(mean(values)):null;
        heart[minute].sessionId=recording.id;
      }
    }
  }
  // The full-day generator supplies a different context for each fictional
  // session. Minutes with dense recordings always retain their exact maxima.
  // The generated approaches and recoveries belong only to the synthetic
  // day channel; this generator is never applied to imported health data.
  for(const [index,anchor] of anchors.entries()) {
    const peak=pressure[anchor].value;
    const rise=5+(index*3)%5;
    const recovery=7+(index*5)%7;
    for(let minute=anchor-rise;minute<=anchor+recovery;minute++) {
      const point=pressure[minute];
      if(!point || anchors.includes(minute) || peak<=background[minute])continue;
      const phase=minute<anchor ? (anchor-minute)/rise : (minute-anchor)/recovery;
      const u=1-phase;
      const lift=u*u*(3-2*u);
      const value=background[minute]+(peak-background[minute])*lift;
      point.value=Math.max(point.value,Number(value.toFixed(2)));
    }
  }
  for(const walk of walks) {
    walk.steps=steps.slice(walk.startMinute,walk.endMinute).reduce((n,x)=>n+x.count,0);
  }
  const activity=walks[1];
  activity.peakHeart=Math.max(...heart.slice(activity.startMinute,activity.endMinute).map(x=>x.value));
  activity.finishHeart=heart[activity.endMinute-1].value;
  activity.afterTenMinutesHeart=heart[activity.endMinute+10].value;
  const metrics={
    steps:steps.reduce((n,x)=>n+x.count,0),
    restingHeart:Math.round(median(heart.slice(0,432).map(x=>x.value))),
    peakHeart:Math.max(...heart.map(x=>x.value)),
    walkMinutes:walks.reduce((n,x)=>n+x.durationMinutes,0)
  };
  function event(id,kind,time,until,title,detail) {
    return {id,kind,time,minute:fromTime(time),endMinute:fromTime(until),title,detail};
  }
  const events=[
    event("wake","sleep","07:12","07:12","醒来","昨晚 23:26 入睡，今早 07:12 醒来。"),
    event("outbound","walk","07:48","08:08","步行到车站","出门沿小路走到车站。"),
    event("lunch","meal","12:02","12:20","午饭","在河堤附近吃午饭，饭后出门散步。"),
    event("river","walk","12:20","12:52",activity.title,"过桥上坡，再沿树荫折返。"),
    event("nap","sleep","12:55","13:45","午休","步行后休息，下午试讲前起身。"),
    event("home","walk","18:38","18:56","步行回家","离开工作区，沿步道回家。"),
    event("dinner","meal","19:15","19:48","在家做饭","晚饭后整理早上记下的散步灵感。"),
    event("reading","rest","21:06","21:44","读书","睡前留出一段安静的阅读时间。"),
    event("bed","sleep","23:24","23:59","入睡","当天最后一个休息区间。")
  ];
  for(const rec of recordings) {
    const minute=(rec.startMs-startMs)/60000;
    events.push({id:rec.id,sessionId:rec.id,minute,time:fromMinute(minute),endMinute:minute+rec.duration/60,
      kind:"recording",title:rec.title,detail:rec.segments[0].text});
  }
  events.sort((a,b)=>a.minute-b.minute);
  const api={date,startMs,utcOffsetMinutes:480,synthetic:true,seed:"0x261205",featuredRecordingId,
    pressure,heart,steps,sleep,activity,walks,events,metrics,
    source:{pressure:"合成压力，0–3 分，每分钟峰值",heart:"合成心率，分钟均值，缺测留空",
      steps:"合成计步，每分钟增量",restingHeart:"当日零点至晨起睡眠区间的心率中位数"}};
  root.MemoryLifeDay=api;
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(globalThis);
