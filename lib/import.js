(function (root, factory) {
  const engine = typeof module !== "undefined" && module.exports ? require("./engine.js") : root.MemoryEngine;
  Object.assign(engine, factory(engine));
  if (typeof module !== "undefined" && module.exports) module.exports = engine;
})(globalThis, function (engine) {
  "use strict";
  const MB = 1024*1024;
  const fail = message => { throw new Error(message); };
  const key = s => String(s ?? "").trim().toLowerCase().replace(/[\s()_%（）-]+/g,"");
  function fields(row, names) {
    for (const name of names) {
      const value = row[key(name)];
      if (value !== undefined && String(value).trim() !== "") return String(value).trim();
    }
    return "";
  }
  function offsetMinutes(raw) {
    if (/^(z|utc|gmt)$/i.test(raw)) return 0;
    const m = String(raw).match(/^(?:UTC|GMT)?\s*([+-])(\d{1,2})(?::?(\d{2}))?$/i);
    if (!m) return null;
    const h=Number(m[2]), min=Number(m[3] || 0);
    if (h>14 || min>59 || (h===14 && min)) fail("时区偏移无效，请使用例如 +08:00。");
    return (m[1]==="-" ? -1 : 1)*(h*60+min);
  }
  function parseWall(ms, zone) {
    if (!zone) fail("当地时间未标时区。请在起始时刻或文件时间列写明偏移，例如 +08:00。");
    const fixed = offsetMinutes(zone);
    if (fixed !== null) return ms-fixed*60000;
    let formatter;
    try {
      formatter = new Intl.DateTimeFormat("en-US",{timeZone:zone,timeZoneName:"longOffset"});
    } catch { fail("无法识别表内时区 "+zone+"，请写明 UTC 偏移。"); }
    const possible = new Set();
    for (const t of [ms-86400000,ms,ms+86400000]) {
      const part = formatter.formatToParts(t).find(p=>p.type==="timeZoneName");
      if (part) possible.add(offsetMinutes(part.value));
    }
    const valid = [...possible].filter(n => n !== null && offsetMinutes(formatter.formatToParts(ms-n*60000).find(p=>p.type==="timeZoneName").value)===n);
    if (valid.length!==1) fail("夏令时切换附近的时刻需要显式 UTC 偏移。");
    return ms-valid[0]*60000;
  }
  function absolute(raw, zone) {
    const value = String(raw ?? "").trim();
    if (/^\d{10}$|^\d{13}$|^\d{16}$/.test(value)) return Number(value)*({10:1000,13:1,16:.001}[value.length]);
    const m=value.match(/^(\d{4})[-/](\d\d?)[-/](\d\d?)[ T](\d{1,2}):(\d\d)(?::(\d\d)(?:[.,](\d+))?)?\s*(Z|[+-]\d\d:?\d\d)?$/i);
    if (!m) fail("无法读取日期时间“"+value+"”，请使用带日期的 ISO 时间。");
    const [year,month,day,hour,minute,second]=m.slice(1,7).map(v=>Number(v || 0));
    const ms=Date.UTC(year,month-1,day,hour,minute,second,Number((m[7] || "").padEnd(3,"0").slice(0,3)));
    const wall=new Date(ms);
    if (wall.getUTCMonth()!==month-1 || wall.getUTCDate()!==day || hour>=24 || minute>=60 || second>=60) fail("日期时间无效："+value);
    return parseWall(ms,m[8] || zone);
  }
  function rel(value, ctx, zone) {
    return (absolute(value,zone || ctx.zone)-ctx.startMs)/1000;
  }
  function localZone() {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  }
  async function readText(file, max=32*MB) {
    if (file.size > max) fail("文件超过读取上限。请先导出本次录音附近的数据。");
    const bytes=new Uint8Array(await file.arrayBuffer());
    let encoding="utf-8";
    if (bytes[0]===0xff && bytes[1]===0xfe) encoding="utf-16le";
    if (bytes[0]===0xfe && bytes[1]===0xff) encoding="utf-16be";
    try { return new TextDecoder(encoding,{fatal:true}).decode(bytes).replace(/^\uFEFF/,""); }
    catch { fail("文件文字编码无法读取，请另存为 UTF-8 或带 BOM 的 UTF-16。"); }
  }
  function stamp(raw) {
    const m=raw.match(/^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/);
    if (!m || +m[3]>59 || (m[1] && +m[2]>59)) return NaN;
    return Number(m[1] || 0)*3600+Number(m[2])*60+Number(m[3])+Number(m[4].padEnd(3,"0"))/1000;
  }
  function subtitles(raw, duration, self, filename = "") {
    const segments=[];
    const text=raw.replace(/\r/g,"").replace(/^\uFEFF/,"");
    for (const block of text.split(/\n[ \t]*\n/)) {
      const lines=block.trim().split("\n");
      if (/^(NOTE|STYLE|REGION)(\s|$)/.test(lines[0])) continue;
      const at=lines.findIndex(l=>l.includes("-->"));
      if (at<0) continue;
      const m=lines[at].trim().match(/^(\S+)\s*-->\s*(\S+)/);
      const start=m ? stamp(m[1]) : NaN, end=m ? stamp(m[2]) : NaN;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end<=start) fail("字幕有无效的起止时刻："+lines[at]);
      if (start>=duration || end>duration+0.75) fail("字幕超出音频时长，请核对音频与字幕来自同一段录音。");
      const cue=lines.slice(at+1).join(" ");
      let speaker=cue.match(/<v(?:\.[^ >]+)*\s+([^>]+)>/i)?.[1] || "";
      let clean=cue.replace(/<[^>]*>/g,"").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").trim();
      let sourceLabel="";
      // WebVTT voice tags and explicit speaker labels are supported.
      const label=clean.match(/^((?:发言人|说话人|Speaker)\s*\d{1,3})\s*[:：]\s*(.+)$/i);
      if(!speaker && label && !/^AllDayRec-/i.test(filename)) {
        speaker=label[1]; clean=label[2];
      }
      if (!speaker && /^AllDayRec-.*\.srt$/i.test(filename)) {
        const prefix=clean.match(/^(?:\[((?:设备|Device)\s+\d+)\]\s*)?([^:：]{1,80})[:：]\s*(.+)$/i);
        if (prefix) {
          sourceLabel=prefix[1] || "";
          speaker=prefix[2].trim();
          clean=prefix[3].trim();
        }
      }
      if (clean) segments.push({id:"cue"+String(segments.length+1),start,end:Math.min(duration,end),text:clean,speaker,...(sourceLabel ? {sourceLabel} : {}),self:!!self});
    }
    if (!segments.length) fail("没有识别到带起止时刻的字幕，请选 SRT 或 WebVTT 文件。");
    return segments.sort((a,b)=>a.start-b.start);
  }
  function csvRows(text) {
    const head=text.split(/\r?\n/,1)[0] || "";
    const del=[",",";","\t"].sort((a,b)=>head.split(b).length-head.split(a).length)[0];
    const rows=[]; let row=[],field="",quoted=false;
    for(let i=0;i<text.length;i++) {
      const c=text[i];
      if (c==='"') {
        if (quoted && text[i+1]==='"') { field+='"'; i++; } else quoted=!quoted;
      } else if (!quoted && c===del) { row.push(field); field=""; }
      else if (!quoted && (c==="\n" || c==="\r")) {
        if(c==="\r" && text[i+1]==="\n") i++;
        row.push(field); if(row.some(s=>s.trim())) rows.push(row);
        row=[];field="";
      } else field+=c;
    }
    if (quoted) fail("CSV 的引号未闭合。");
    row.push(field); if(row.some(s=>s.trim())) rows.push(row);
    return rows;
  }
  function kind(raw) {
    if (/^sleep$|睡眠|睡觉/i.test(raw)) return "sleep";
    if (/walk|走路|步行|走动/i.test(raw)) return "walking";
    if (/^activity$|^exercise$|workout|运动|训练|锻炼/i.test(raw)) return "exercise";
    return "";
  }
  const times=["timestamp","timestamp utc","time utc","datetime utc","timestamp (ms)","unix timestamp","datetime","date time","time_iso","time","采集时间","时间戳","时间"];
  const bpms=["heart rate (bpm)","heart rate","HR (bpm)","hr","bpm","心率","心率 bpm"];
  const starts=["start","开始","开始时间","workout start time","activity start time","workout start","sleep onset","sleep start time","sleep start"];
  const ends=["end","结束","结束时间","workout end time","activity end time","workout end","wake onset","sleep end time","sleep end","wake time"];
  function point(result,t,bpm) {
    const value=Number(bpm);
    if (!Number.isFinite(value) || value<=0 || value>300) fail("心率数值无效，应为 1 至 300 次/分。");
    if (t>=-900 && t<=result.duration+900) result.heart.push({t,bpm:value});
  }
  function interval(result,type,start,end) {
    if (end<=start) fail("活动或睡眠的结束时间须晚于开始时间。");
    if (end>=-3600 && start<=result.duration+3600) result.intervals.push({type,start,end});
  }
  function csvData(text, ctx, result, permissive=false) {
    const rows=csvRows(text), names=(rows.shift() || []).map(key);
    const has=choices=>choices.some(n=>names.includes(key(n)));
    const relative=["second","seconds","elapsed seconds","relative seconds","offset seconds","相对秒","秒"];
    const samples=(has(times) || has(relative)) && has(bpms);
    const ranges=has(starts) && has(ends);
    if (!samples && !ranges) {
      if (permissive) return false;
      fail("无法识别 CSV 表头。逐点心率请用 timestamp,bpm，区间请用 type,start,end。");
    }
    for (const [i,columns] of rows.entries()) {
      const row=Object.fromEntries(names.map((n,j)=>[n,columns[j] || ""]));
      const get=n=>fields(row,n);
      const zone=get(["cycle timezone","timezone offset","timezone","time zone","utc offset","时区"]) || (get(["timestamp utc","time utc","datetime utc"]) ? "UTC" : "");
      try {
        if(samples) {
          const seconds=get(relative);
          let time=get(times);
          if (/^\d\d?:/.test(time) && get(["date","日期"])) time=get(["date","日期"])+"T"+time;
          const t=seconds!=="" ? Number(seconds) : rel(time,ctx,zone);
          if (!Number.isFinite(t)) fail("相对秒无效。");
          point(result,t,get(bpms));
        } else {
          const type=has(["sleep onset","sleep start time","sleep start"]) ? "sleep"
            : has(["workout start time","activity start time","workout start"]) ? (kind(get(["sport name","activity name","workout name"])) || "exercise")
            : kind(get(["type","kind","activity","类型","状态"]));
          if (!type) fail("区间类型应为 exercise、walking 或 sleep。");
          if (!get(ends)) { result.warnings.add("无结束时间的活动或睡眠区间已跳过。"); continue; }
          interval(result,type,rel(get(starts),ctx,zone),rel(get(ends),ctx,zone));
        }
      } catch(e) { fail("CSV 第 "+(i+2)+" 行："+e.message); }
    }
    return true;
  }
  function priorJson(text,ctx,result) {
    let json;
    try{json=JSON.parse(text);}catch{fail("JSON 格式无效。");}
    if (!Array.isArray(json.records)) fail("请选择含 records 数组的旧版 WHOOP 转换 JSON。");
    for (const r of json.records) {
      if(r.kind==="heart_rate" && r.precision==="sample") point(result,rel(r.start,ctx),r.value);
      if((r.kind==="sleep" || r.kind==="activity") && r.end) interval(result,r.kind==="sleep"?"sleep":kind(r.label) || "exercise",rel(r.start,ctx),rel(r.end,ctx));
    }
  }
  // Read selected CSV members in memory, never extract paths from the ZIP to disk.
  async function zipped(file,ctx,result) {
    if (file.size>96*MB) fail("ZIP 超过 96 MB，请解压后选择本次需要的心率或活动 CSV。");
    const bytes=new Uint8Array(await file.arrayBuffer()), v=new DataView(bytes.buffer);
    let end=bytes.length-22;
    const minimum=Math.max(0,bytes.length-65557);
    while(end>=minimum && v.getUint32(end,true)!==0x06054b50) end--;
    if(end<minimum) fail("无法读取 ZIP 的中央目录，请解压后选择 CSV。");
    const count=v.getUint16(end+10,true); let pos=v.getUint32(end+16,true), recognized=false,total=0;
    for(let i=0;i<count;i++) {
      if(pos+46>bytes.length || v.getUint32(pos,true)!==0x02014b50) fail("ZIP 目录损坏。");
      const flags=v.getUint16(pos+8,true), method=v.getUint16(pos+10,true), packed=v.getUint32(pos+20,true), size=v.getUint32(pos+24,true);
      const len=v.getUint16(pos+28,true), extra=v.getUint16(pos+30,true), comment=v.getUint16(pos+32,true), local=v.getUint32(pos+42,true);
      const name=new TextDecoder().decode(bytes.subarray(pos+46,pos+46+len));
      pos+=46+len+extra+comment;
      if (!name.toLowerCase().endsWith(".csv") || /(?:^|\/)__MACOSX\//.test(name)) continue;
      if (flags&1) fail("不支持加密 ZIP，请解压后选择 CSV。");
      total+=size;
      if (total>64*MB || size>32*MB || local+30>bytes.length || v.getUint32(local,true)!==0x04034b50) fail("ZIP 条目超过大小限制或文件损坏。");
      const begin=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true);
      if(begin+packed>bytes.length) fail("ZIP 条目不完整。");
      const compressed=new Blob([bytes.subarray(begin,begin+packed)]);
      let blob=compressed;
      if(method===8) {
        if(typeof DecompressionStream==="undefined") fail("浏览器不支持 ZIP 解压，请手动解压后选择 CSV。");
        const reader=compressed.stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        const chunks=[];let produced=0;
        for(;;){const {done,value}=await reader.read();if(done)break;produced+=value.length;
          if(produced>size){await reader.cancel();fail("ZIP 条目长度与声明不符。");} chunks.push(value);}
        blob=new Blob(chunks);
      } else if(method!==0) fail("ZIP 压缩方式不支持，请解压后选择 CSV。");
      if(blob.size!==size) fail("ZIP 条目长度不完整。");
      recognized=csvData(await readText(blob),ctx,result,true) || recognized;
    }
    if(!recognized) fail("ZIP 中没有可识别的逐点心率、睡眠或运动 CSV。");
  }
  function appleXml(text,ctx,result) {
    if (!/<HealthData[\s>]/.test(text)) fail("请选 Apple 健康导出中的 export.xml。");
    const attributes=tag=>Object.fromEntries(Array.from(tag.matchAll(/\s([\w:]+)="([^"]*)"/g),m=>[m[1],m[2]]));
    let recognized=false;
    for(const match of text.matchAll(/<(?:Record|Workout)\s[^>]*>/g)) {
      const a=attributes(match[0]);
      if(a.type==="HKQuantityTypeIdentifierHeartRate" && /^(count\/min|bpm)$/i.test(a.unit || "")) {
        recognized=true; point(result,rel(a.startDate,ctx),a.value);
      } else if(a.type==="HKCategoryTypeIdentifierSleepAnalysis") {
        result.warnings.add("Apple 睡眠分期未转换为完整睡眠区间。可另导入含入睡和醒来时刻的 CSV。");
      } else if(a.workoutActivityType && a.endDate){
        recognized=true;interval(result,/Walking/.test(a.workoutActivityType)?"walking":"exercise",rel(a.startDate,ctx),rel(a.endDate,ctx));
      }
    }
    if(!recognized) fail("Apple 健康 XML 中未识别到心率采样或运动、睡眠时段。");
  }
  function mergedIntervals(intervals) {
    const merged=[];
    for(const type of ["sleep","exercise","walking"]) {
      const rows=intervals.filter(i=>i.type===type).sort((a,b)=>a.start-b.start);
      for(const i of rows) {
        const prev=merged.at(-1);
        if(prev && prev.type===type && i.start<=prev.end) prev.end=Math.max(prev.end,i.end);
        else merged.push({...i});
      }
    }
    return merged.sort((a,b)=>a.start-b.start);
  }
  // Local loudness is an optional acoustic cue. Silence is not taken as evidence
  // of a low speaking level. Long recordings retain text-only audio scoring.
  async function soundCues(file, segments, duration, warnings) {
    if (!segments.length || segments[0].untranscribed) return;
    if (typeof OfflineAudioContext==="undefined" || duration>1800 || file.size>32*MB) {
      warnings.add("本次录音线索按字幕措辞评分，未分析响度。");return;
    }
    try {
      const context=new OfflineAudioContext(1,1,16000);
      const buffer=await context.decodeAudioData(await file.arrayBuffer());
      const levels=[];
      const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
      for (let start=0;start<buffer.length;start+=buffer.sampleRate) {
        const end=Math.min(buffer.length,start+buffer.sampleRate);
        let sum=0,n=0;
        for(const channel of channels) for(let i=start;i<end;i+=4){sum+=channel[i]*channel[i];n++;}
        levels.push(10*Math.log10(Math.max(sum/Math.max(1,n),1e-12)));
      }
      const voicedMedian=bins=>{
        const valid=bins.filter(v=>v>=-55).sort((a,b)=>a-b);
        return {n:valid.length,db:valid.length?valid[Math.floor(valid.length/2)]:null};
      };
      for(const s of segments) {
        const first=Math.floor(s.start),end=Math.max(first+1,Math.ceil(s.end));
        const prior=voicedMedian(levels.slice(Math.max(0,first-30),first));
        const now=voicedMedian(levels.slice(first,end));
        if(prior.n>=6 && now.n>=1) s.soundRise=now.db-prior.db>=6;
      }
    } catch {
      warnings.add("浏览器无法分析这段音频的响度，已保留字幕措辞评分和原声回听。");
    }
  }
  async function healthFile(file,ctx,result) {
    if(!file) return;
    const name=file.name.toLowerCase();
    if(name.endsWith(".zip")) await zipped(file,ctx,result);
    else if(name.endsWith(".json")) priorJson(await readText(file),ctx,result);
    else if(name.endsWith(".xml")) appleXml(await readText(file,64*MB),ctx,result);
    else csvData(await readText(file),ctx,result);
  }
  async function durationOf(url) {
    return await new Promise((resolve,reject)=>{
      const audio=new Audio();
      const finish=(fn,value)=>{
        clearTimeout(timer);audio.onloadedmetadata=audio.ondurationchange=audio.onerror=null;
        audio.removeAttribute("src");audio.load();fn(value);
      };
      const timer=setTimeout(()=>finish(reject,new Error("读取音频时长超时，请选 WAV 或 MP3 再试。")),20000);
      audio.preload="metadata";
      audio.onloadedmetadata=()=>{
        if(Number.isFinite(audio.duration) && audio.duration>0) return finish(resolve,audio.duration);
        // MediaRecorder streams (notably Chromium WebM) may omit Duration.
        // Seek beyond the end once so the browser reads the last timestamp.
        audio.ondurationchange=()=>{
          if(Number.isFinite(audio.duration) && audio.duration>0) finish(resolve,audio.duration);
        };
        try{audio.currentTime=1e9;}catch{finish(reject,new Error("音频时长无法读取，请转为 WAV 或 MP3。"));}
      };
      audio.onerror=()=>finish(reject,new Error("此浏览器无法解码音频，请选可播放的 WAV、MP3、M4A 或 OGG。"));
      audio.src=url;
    });
  }
  async function importSession({audio,start,subtitles:subs,heart,intervals,title,self=false,zone}) {
    if(!audio || !audio.size) fail("请选择一个可播放的本地音频文件。");
    if(!start) fail("请填写这段录音的开始日期和时间。");
    const explicit=String(start).match(/(Z|[+-]\d\d:?\d\d)$/i)?.[1];
    const sourceZone=explicit || zone || localZone();
    const startMs=absolute(start,sourceZone);
    let offset=offsetMinutes(sourceZone);
    if(offset===null){
      const part=new Intl.DateTimeFormat("en-US",{timeZone:sourceZone,timeZoneName:"longOffset"}).formatToParts(startMs).find(p=>p.type==="timeZoneName");
      offset=offsetMinutes(part.value);
    }
    const audioUrl=URL.createObjectURL(audio);
    try {
      const duration=await durationOf(audioUrl), ctx={startMs,zone:sourceZone};
      const segments=subs ? subtitles(await readText(subs),duration,self,subs.name)
        : [{id:"recording",start:0,end:duration,text:"整段录音 · 待转写",self:false,untranscribed:true}];
      const result={heart:[],intervals:[],warnings:new Set(),duration};
      for(const f of new Set([heart,intervals].filter(Boolean))) await healthFile(f,ctx,result);
      await soundCues(audio,segments,duration,result.warnings);
      const normalized=engine.normalizeHeart(result.heart);
      if((heart || intervals) && !normalized.length && !result.intervals.length) result.warnings.add("所选健康文件在录音及相邻时段内没有匹配记录，请核对导出日期和时区。");
      const merged=mergedIntervals(result.intervals);
      const identity=JSON.stringify([startMs,audio.name,audio.size,audio.lastModified,segments,normalized,merged]);
      const fingerprint=globalThis.crypto?.subtle ? Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(identity))).slice(0,12),b=>b.toString(16).padStart(2,"0")).join("") : engine.hash(identity);
      const data={id:"local-"+fingerprint,
        title:(title || audio.name.replace(/\.[^.]+$/,"")).trim(),date:new Date(startMs+offset*60000).toISOString().slice(0,10),
        synthetic:false,startMs,utcOffsetMinutes:offset,sourceZone,duration,audioUrl,segments,heart:normalized,intervals:merged,
        warnings:[...result.warnings]};
      return data;
    } catch(e) { URL.revokeObjectURL(audioUrl); throw e; }
  }
  return {importSession, parseSubtitles:subtitles, parseHealthFile:healthFile, parseAbsoluteTime:absolute, mergeIntervals:mergedIntervals};
});
