(function (root) {
  "use strict";
  const validPath = name => typeof name === "string" && name.length > 0 &&
    !/^[\\/]|[:\\]/.test(name) && name.split("/").every(part=>part && part!=="." && part!=="..");
  const digest = async str => {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
    return Array.from(new Uint8Array(bytes).slice(0,12), b=>b.toString(16).padStart(2,"0")).join("");
  };
  async function load(files) {
    const paths = files.map(f=>[(f.webkitRelativePath || f.name).split("/"),f]);
    const prefix = paths.length && paths.every(([p])=>p.length>1 && p[0]===paths[0][0][0]) ? 1 : 0;
    const byName = new Map(paths.map(([parts,f])=>[parts.slice(prefix).join("/"), f]));
    const manifest = byName.get("manifest.json");
    if (!manifest || manifest.size > 32*1024*1024) throw Error("请选择以 manifest.json 为顶层文件的整日导出目录。");
    let contents;
    try {contents=JSON.parse(await manifest.text());} catch {throw Error("录音包的 manifest.json 无法解析。");}
    if (contents.format!=="memory-timeline.day.v1" || !Array.isArray(contents.sessions) || !contents.sessions.length)
      throw Error("格式不符，或当天清单没有录音记录。");
    const getFile = name => {
      if (!validPath(name) || !byName.has(name)) throw Error("录音包内缺少文件："+String(name).slice(0,110));
      return byName.get(name);
    };
    const sessions=[], allocated=[];
    try {
      for(const entry of contents.sessions) {
        if (!entry.clips) {
          let d=await root.MemoryEngine.importSession({audio:getFile(entry.audio),subtitles:entry.subtitles&&getFile(entry.subtitles),start:entry.start,zone:"+08:00",title:entry.title,heart:entry.heart&&getFile(entry.heart),intervals:entry.intervals&&getFile(entry.intervals)});
          allocated.push(d.audioUrl);
          if(entry.pressure) d=await root.MemoryPressure.importCsv(getFile(entry.pressure),d,{scaleMax:entry.scaleMax||3,unit:"分",source:"设备导出"});
          sessions.push(d); continue;
        }
        if(!Array.isArray(entry.clips) || !entry.clips.length) throw Error("分段清单缺少原话。");
        const abs = raw => {
          if(typeof raw!=="string" || !/(Z|[+-]\d\d:\d\d)$/.test(raw) || !Number.isFinite(Date.parse(raw))) throw Error("每个片段需要有效的带时区起止时间。");
          return Date.parse(raw);
        };
        const rows = entry.clips.map(c=>({c,a:abs(c.start),b:abs(c.end)})).sort((a,b)=>a.a-b.a);
        const startMs=rows[0].a, segments=[];
        for(const {c,a,b} of rows) {
          if (b<=a || typeof c.text!=="string" || !c.text.trim()) throw Error("片段的时长或转写无效。");
          const start=(a-startMs)/1000,end=(b-startMs)/1000;
          let url="",len=0;
          if (c.audio) {
            const file=getFile(c.audio);
            if(!Number.isFinite(c.audioDuration)||c.audioDuration<=0||!validPath(c.audio)) throw Error("片段媒体时长无效。");
            len=c.audioDuration;url=URL.createObjectURL(file);allocated.push(url);
          }
          segments.push({id:"line-"+segments.length,start,end,text:c.text,speaker:String(c.speaker||""),self:false,audioUrl:url,audioStart:start,clipDuration:len});
        }
        const signature=await digest(JSON.stringify([entry.title,rows.map(r=>r.c)]));
        const duration=segments.reduce((max,s)=>Math.max(max,s.end,s.start+s.clipDuration),0);
        const embedded=rows[0].c.start.match(/([+-])(\d\d):(\d\d)$/);
        const fromTimestamp=embedded?(embedded[1]==="-"?-1:1)*(60*Number(embedded[2])+Number(embedded[3])):0;
        const zone=entry.utcOffsetMinutes ?? fromTimestamp;
        if (!Number.isInteger(zone) || Math.abs(zone)>14*60) throw Error("录音包时区偏移无效。");
        sessions.push({id:"allday-"+signature,title:String(entry.title||"全天录"),synthetic:false,date:new Date(startMs+zone*60000).toISOString().slice(0,10),
          startMs,utcOffsetMinutes:zone,duration,segments,heart:[],intervals:[],audioUrl:"",warnings:entry.warning?[String(entry.warning)]:[]});
      }
      return sessions;
    } catch(error){allocated.forEach(URL.revokeObjectURL.bind(URL));throw error;}
  }
  root.MemoryDayBundle = {load};
})(globalThis);
