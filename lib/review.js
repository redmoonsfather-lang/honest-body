// Describe the measurements present on this recording without deriving a stress score.
(function (root, factory) {
  const node = typeof module !== "undefined" && module.exports;
  const api = factory(node ? require("./engine.js") : root.MemoryEngine,
                      node ? require("./stress.js") : root.MemoryPressure);
  root.MemoryReview = api;
  if (node) module.exports = api;
})(globalThis, function (engine, pressure) {
  "use strict";
  function channels(data, date = data.date) {
    const midnight = (Date.parse(date + "T00:00:00+08:00") - data.startMs) / 1000;
    const lo = Math.max(0, midnight), hi = Math.min(data.duration, midnight+86400);
    const inside = t => t >= lo && t < hi;
    const readings = engine.normalizeHeart(data.heart);
    const samples = readings.filter(p => inside(p.t));
    const before = readings.filter(p=>p.t<0).length;
    const after = readings.filter(p=>p.t>=data.duration).length;
    const stress = pressure.analyze(data, {date});
    const scores = stress.points.length + stress.ranges.length;
    const captions = data.segments.filter(s => !s.untranscribed && s.text?.trim() && s.end > lo && s.start < hi);
    const largestGap = samples.reduce((max,p,i) => i ? Math.max(max, p.t-samples[i-1].t) : 0, 0);
    return {samples, scores, captions, largestGap, lo, hi, before, after, total:readings.length,
      route: scores && stress.items.some(p => (p.max ?? p.value) >= stress.threshold)
        ? "pressure" : samples.length ? "today" : scores ? "pressure" : "timeline"};
  }
  function context(data, segment, radius = 1) {
    const rows = data.segments.filter(s => !s.untranscribed && s.text?.trim() &&
      (s.recordingId || "") === (segment.recordingId || "")).slice().sort((a,b) => a.start-b.start);
    const i = rows.findIndex(s => s.id === segment.id);
    return i < 0 ? [] : rows.slice(Math.max(0,i-radius), i+radius+1);
  }
  // Twenty minutes, sampled every 5 seconds. The recording is a 46 s excerpt
  // starting 11 minutes into this independent, entirely synthetic sensor file.
  function sampleHeart() {
    return Array.from({length:240}, (_,i) => {
      const t = i*5-660;
      return {t, bpm:(t>=0 && t<=120 ? 85 : 70) + [0,1,0,-1,0,2,0,-2][i%8]};
    });
  }
  function note(data, active, result) {
    const {samples, scores, largestGap} = active;
    const messages = [...(data.warnings || [])];
    if (!scores && data.pressure) messages.push("没有落在录音内的有效压力读数。请核对时区、时间与质量标记。");
    if (!samples.length && data.heart?.length) messages.push("录音外有心率采样，录音内没有。请核对时间与时区。");
    if (!samples.length && data.intervals?.length) messages.push("已读到活动或睡眠区间。区间均值无法还原逐点心率。");
    if(samples.length && (active.before || active.after) && active.hi===data.duration && active.lo===0) {
      const outside=[active.before?"录音前 "+active.before+" 个":"",active.after?"录音结束后 "+active.after+" 个":""].filter(Boolean).join("，");
      messages.push("共读取 "+active.total+" 个心率点，"+outside+"。录音外的采样只用于判断前后变化。");
    }
    if (largestGap > result.quality.maxGap) messages.push("录音内相邻心率采样最长相隔 " + Number(largestGap.toFixed(3)) + " 秒。超过 45 秒的空档会断开。");
    if (samples.length && !result.moments.length && !result.rises.length) {
      messages.push("未检出符合条件的心率时段。检查前 10 分钟的基线、连续采样和活动记录，或直接按时间回听。");
    }
    return [...new Set(messages)];
  }
  // Only read files explicitly selected by the owner. Never follow paths in a report.
  async function readCapture(files) {
    const audio=files.filter(f=>/\.(?:wav|m4a|ogg|mp3|webm|opus)$/i.test(f.name));
    const reports=files.filter(f=>/\.json$/i.test(f.name));
    const csv=files.filter(f=>/\.csv$/i.test(f.name));
    if(audio.length!==1 || reports.length!==1 || csv.length>1 || reports[0].size>2*1024*1024) {
      throw Error("一次请选择一份自测录音、一份检查报告和至多一份心率 CSV。");
    }
    let info;
    try { info=JSON.parse(await reports[0].text()); } catch {throw Error("无法读取检查报告 JSON。");}
    const start=Date.parse(info?.start);
    if(!Number.isFinite(start)|| !/Z$/.test(info?.start) || !Number.isFinite(info?.duration) || info.duration<=0 ||
       typeof info?.audio!=="string" || !["microphone","korvo"].includes(info?.capture)) {
      throw Error("请选含原声文件名和 UTC 开始时间的自测检查报告。");
    }
    const sameName=(a,b)=>a.replace(/ \(\d+\)(?=\.[^.]+$)/,"")===b;
    if(!sameName(audio[0].name,info.audio))throw Error("报告里的录音名与所选文件不一致。改名后请手动导入并核对开始时间。");
    const expected="hr-"+info.audio.replace(/\.[^.]+$/,"")+".csv";
    if(csv[0]&&!sameName(csv[0].name,expected))throw Error("心率表与报告的文件名不配套，请选择同一次下载的文件。");
    return {audio:audio[0],csv:csv[0],localTime:new Date(start+8*3600000).toISOString().slice(0,23),
      title:String(info.title||"同步采集").slice(0,120),
      message:!csv.length&&info.heartRateSamples?"报告里有心率记录，本次未选 CSV。":"可补充字幕，再点「读取并打开记录」。"};
  }
  return {channels, context, sampleHeart, note,readCapture};
});
