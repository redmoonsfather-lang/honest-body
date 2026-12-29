(function (root, factory) {
  const engine = typeof module !== "undefined" && module.exports
    ? require("./import.js") : root.MemoryEngine;
  const api = factory(engine);
  root.MemoryPressure = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis, function (engine) {
  "use strict";
  const finite = Number.isFinite;
  const overlap = (a,b,c,d) => a < d && c < b;
  const bound = (v,a,b) => Math.max(a,Math.min(v,b));
  const median = a => {
    const sorted = a.slice().sort((x,y)=>x-y), n=sorted.length;
    return n ? (sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2 : null;
  };
  function attachRuns(raw, low, high, declared) {
    const groups = new Map();
    for (const p of raw) {
      if (!finite(p.t)) continue;
      const same = groups.get(p.t);
      if (same) same.push(p);
      else groups.set(p.t,[p]);
    }
    const sorted = [...groups.entries()].sort((a,b)=>a[0]-b[0]);
    const steps = sorted.slice(1).map(([t],i)=>t-sorted[i][0]);
    const cadence = median(steps);
    const gap = finite(declared) && declared>0 ? declared : Math.min(300,Math.max(0.05,(cadence || 30)*2.5));
    const runs=[], points=[], gaps=[];
    let run=[],invalid=0,duplicates=0,previous=null;
    function close(){if(run.length)runs.push(run);run=[];}
    for(const [t,bucket] of sorted) {
      duplicates+=bucket.length-1;
      const valid=bucket.every(p=>finite(p.value) && p.value>=low && p.value<=high && p.valid!==false
        && p.value===bucket[0].value);
      if(!valid){close();invalid++;previous=null;gaps.push(t);continue;}
      if(previous!==null && t-previous>gap){close();gaps.push(t);}
      const p=bucket[0];
      run.push(p);points.push(p);previous=t;
    }
    close();
    return {runs,points,gaps,invalid,duplicates,cadence,gap};
  }
  // Test local relief on both sides of the plateau. One elevated sample with
  // no nearby elevated shoulder is retained as an observation, never a peak.
  function detect(run, threshold, prominence, scaleSpan) {
    const candidates=[];
    for(let i=1;i<run.length-1;) {
      const v=run[i].value;
      let j=i;
      while(j+1<run.length && Math.abs(run[j+1].value-v)<1e-8) j++;
      if(v>=threshold && j+1<run.length && run[i-1].value<v && run[j+1].value<v) {
        const index=Math.floor((i+j)/2);
        const shoulder=Math.max(run[i-1].value,run[j+1].value);
        let left=v, right=v;
        for(let k=i-1;k>=Math.max(0,i-8);k--) {
          if(run[k].value>=v)break;
          left=Math.min(left,run[k].value);
        }
        for(let k=j+1;k<=Math.min(run.length-1,j+8);k++) {
          if(run[k].value>=v)break;
          right=Math.min(right,run[k].value);
        }
        const relief=v-Math.max(left,right);
        if(relief+1e-8>=prominence && (j>i || shoulder>=threshold-scaleSpan*.10)) {
          const point=run[index];
          candidates.push({kind:"peak",key:"peak:"+point.t,t:point.t,value:v,source:point.source,
            precisionSeconds:point.precisionSeconds,relief,plateauStart:run[i].t,plateauEnd:run[j].t,runStart:run[0].t,runEnd:run.at(-1).t});
        }
      }
      i=j+1;
    }
    return candidates;
  }
  function analyze(data, options={}) {
    const stress=data.pressure || {};
    const low = finite(stress.scaleMin) ? stress.scaleMin : 0;
    const high = finite(stress.scaleMax) && stress.scaleMax>low ? stress.scaleMax : Math.max(low+1,3);
    const span=high-low,threshold=bound(finite(options.threshold)?options.threshold:low+span*.7,low,high);
    const prominence=finite(options.prominence)?Math.max(0,options.prominence):span*.12;
    const startDay=options.date ? (Date.parse(options.date+"T00:00:00+08:00")-data.startMs)/1000 : -Infinity;
    const endDay=options.date ? startDay+86400 : Infinity;
    const lo=Math.max(0,startDay), hi=Math.min(data.duration,endDay);
    const inDay=p=>p.t>=lo && p.t<=data.duration && p.t<endDay;
    const raw=(stress.points || []).filter(inDay);
    const signal=attachRuns(raw,low,high,stress.maxGapSeconds);
    const peaks=signal.runs.flatMap(run=>detect(run,threshold,prominence,span));
    const peakTimes=new Set(peaks.map(p=>p.t));
    const ranges=(stress.ranges || []).filter(r=>finite(r.start)&&finite(r.end)&&r.end>r.start&&finite(r.min)&&finite(r.max)
      &&r.min>=low&&r.max<=high&&r.min<=r.max&&overlap(r.start,r.end,lo,hi)).map((r,i)=>({...r,kind:"range",key:"range:"+r.start+":"+i}));
    const individually=[];
    for (const run of signal.runs) {
      for(const p of run) {
        if(run.length<=2 || p.observation || p.precisionSeconds>=60) {
          if(!peakTimes.has(p.t))
            individually.push({...p,kind:"point",key:"point:"+p.t});
        }
      }
    }
    const items=[...ranges,...peaks,...individually].sort((a,b)=>(a.start??a.t)-(b.start??b.t));
    return {...signal,peaks,ranges,items,threshold,prominence,low,high,lo,hi,unit:stress.unit || "分",
      source:stress.source || "",synthetic:!!stress.synthetic,stats:stress.importStats || null};
  }
  function seekable(data, s) {
    if(s?.audioUrl){
      const base=finite(s.audioStart)?s.audioStart:s.start;
      return {url:s.audioUrl,base,from:base,to:Math.min(data.duration,base+(s.clipDuration || Math.max(0,s.end-base)))};
    }
    return data.audioUrl?{url:data.audioUrl,base:0,from:0,to:data.duration}:null;
  }
  function match(data,item) {
    const segments=data.segments || [];
    const isRange=item.kind==="range";
    const coarse=!isRange && item.precisionSeconds>=60;
    const from=isRange?item.start:item.t, to=isRange?item.end:coarse?item.t+item.precisionSeconds:item.t+.00001;
    const matched=segments.filter(s=>overlap(s.start,s.end,from,to)).sort((a,b)=>a.start-b.start);
    function playable(s) {
      const source=seekable(data,s);
      return source && overlap(source.from,source.to,from,to) ? source : null;
    }
    const rows=matched.map(s=>({segment:s,source:playable(s)}));
    // The full recording also covers silence or transcript gaps.
    const raw=seekable(data,null);
    return {from,to,isRange,coarse,rows,raw:raw&&overlap(raw.from,raw.to,from,to)?raw:null};
  }
  function windowFor(source,segment,item,mode) {
    if (!source)return null;
    const isRange=item.kind==="range",coarse=!isRange && item.precisionSeconds>=60;
    const exact=!isRange&&!coarse;
    let from,end;
    if(mode==="point" && exact) { from=item.t;end=Math.min(source.to,item.t+8,segment?segment.end:Infinity); }
    else if(segment?.untranscribed){from=isRange?Math.max(item.start,segment.start):Math.max(segment.start,item.t-3);end=Math.min(segment.end,from+12);}
    else if(mode==="context" && segment){from=segment.start-4;end=segment.end+6;}
    else if(segment) {from=segment.start;end=segment.end;}
    else {from=isRange?item.start:item.t;end=Math.min(from+12,isRange?item.end:Infinity);}
    from=Math.max(from,source.from);end=Math.min(end,source.to);
    if(end<=from)return null;
    return {url:source.url,start:from-source.base,end:end-source.base,absoluteStart:from,absoluteEnd:end};
  }
  const norm=s=>String(s||"").toLowerCase().trim().replace(/[\s_()（）-]/g,"");
  function csvRows(text) {
    const line=text.split(/\r?\n/,1)[0],d=[",",";","\t"].sort((a,b)=>line.split(b).length-line.split(a).length)[0];
    const rows=[];let row=[],cell="",quoted=false;
    function close(){row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell="";}
    for(let i=0;i<text.length;i++) {
      const c=text[i];
      if(c==='"') {if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}
      else if(!quoted&&c===d){row.push(cell.trim());cell="";}
      else if(!quoted && /[\r\n]/.test(c)){if(c==="\r"&&text[i+1]==="\n")i++;close();}
      else cell+=c;
    }
    if(quoted)throw Error("压力 CSV 中有未闭合的引号。");
    close();return rows;
  }
  function csvPressure(text,data,options={}) {
    const rows=csvRows(text.replace(/^\uFEFF/,""));
    const header=(rows.shift()||[]).map(norm);
    const col=(...names)=>names.map(n=>header.indexOf(norm(n))).find(i=>i>=0)??-1;
    const utc=col("timestamp UTC","time UTC","datetime UTC");
    const localTime=col("timestamp","date time","time","时间","时间戳","采集时间","time_iso");
    const t=localTime>=0?localTime:utc;
    const rel=col("elapsed_seconds","relative_seconds","相对秒");
    const score=col("stress","stress score","stress level","压力","压力分数","压力评分");
    if(t<0 && rel<0 || score<0)throw Error("需要 timestamp,stress 两列表头，或 elapsed_seconds,stress。心率 BPM 文件请加入心率导入栏。");
    const minCol=col("scale_min","量表下限"),maxCol=col("scale_max","量表上限"),sourceCol=col("source","来源"),unitCol=col("unit","单位");
    const qualityCol=col("quality","status","质量"),zoneCol=col("timezone","时区");
    const precisionCol=col("precision_seconds","窗口秒数");
    const scales=new Set(),units=new Set(),sources=new Set(),points=[],ranges=[];
    let outside=0,invalid=0;
    const zone=data.sourceZone || (finite(data.utcOffsetMinutes)?(data.utcOffsetMinutes<0?"-":"+")+
      String(Math.floor(Math.abs(data.utcOffsetMinutes)/60)).padStart(2,"0")+":"+String(Math.abs(data.utcOffsetMinutes)%60).padStart(2,"0"):"Asia/Shanghai");
    for(const [idx,row] of rows.entries()) {
      const minRaw=row[minCol] || String(options.scaleMin ?? 0),maxRaw=row[maxCol] || String(options.scaleMax ?? 3);
      const low=Number(minRaw), high=Number(maxRaw);
      if(!finite(low)||!finite(high)||low>=high)throw Error("第 "+(idx+2)+" 行量程无效。");
      scales.add(JSON.stringify([low,high]));
      if(row[unitCol])units.add(row[unitCol]);if(row[sourceCol])sources.add(row[sourceCol]);
      let second;
      try {
        if(rel>=0 && row[rel]!=="") second=Number(row[rel]);
        else second=(engine.parseAbsoluteTime(row[t],t===utc?"UTC":row[zoneCol] || options.zone || zone)-data.startMs)/1000;
      } catch(e){throw Error("第 "+(idx+2)+" 行时间无效："+e.message);}
      if(!finite(second))throw Error("第 "+(idx+2)+" 行时间无效。");
      const val=(!row[score] || /^(na|nan|null|missing)$/i.test(row[score]))?null:Number(row[score]);
      const flagged=/^(bad|invalid|missing|noise|noisy|缺测|低质|噪声|无效|artifact)$/i.test(row[qualityCol] || "");
      if(val!==null&&!flagged&&(!finite(val)||val<low||val>high))throw Error("第 "+(idx+2)+" 行的压力值超出所声明量程 "+low+"–"+high+"，请核对设备标度。");
      const valid=val!==null&&!flagged;
      if(!valid)invalid++;
      // Window scores are kept as intervals, even when shorter than a minute.
      // Sampling cadence alone does not reveal a device's averaging window.
      const minuteOnly=!(rel>=0 && row[rel]!=="") &&
        /[ T]\d{1,2}:\d{2}(?:\s*(?:Z|[+-]\d{2}:?\d{2}))?$/i.test(row[t]);
      const width = Number(row[precisionCol] || (minuteOnly?60:0));
      if(!finite(width) || width<0 || !finite(second+width)) throw Error("第 "+(idx+2)+" 行窗口秒数无效。");
      if(width>0) {
        if(second>=data.duration || second+width<=0) {outside++;continue;}
        if(valid) ranges.push({start:second,end:second+width,min:val,max:val,precisionSeconds:width});
        continue;
      }
      if(second<0||second>=data.duration){outside++;continue;}
      points.push({t:second,value:valid?val:null,valid});
    }
    if(!rows.length)throw Error("压力 CSV 中没有数据行。");
    if(scales.size!==1||units.size>1||sources.size>1)throw Error("文件混有不同量程、单位或来源，请按同一设备及标度分别导入。");
    const [scaleMin,scaleMax]=JSON.parse([...scales][0]);
    return {scaleMin,scaleMax,source:[...sources][0]||options.source||"本地压力 CSV",unit:[...units][0]||options.unit||"分",
      synthetic:false,points,ranges,maxGapSeconds:options.maxGapSeconds,
      importStats:{rows:rows.length,outside,invalid}};
  }
  async function importCsv(file,data,options={}) {
    if(!file||!file.size || file.size>24*1024*1024)throw Error("请选择小于 24 MB 的有时间戳压力 CSV。");
    const bytes=new Uint8Array(await file.arrayBuffer());
    const encoding=bytes[0]===255&&bytes[1]===254?"utf-16le":bytes[0]===254&&bytes[1]===255?"utf-16be":"utf-8";
    let text;
    try{text=new TextDecoder(encoding,{fatal:true}).decode(bytes);}catch{throw Error("压力 CSV 请另存为 UTF-8 或带 BOM 的 UTF-16。");}
    const pressure=csvPressure(text,data,{...options,source:options.source||file.name});
    return {...data,pressure};
  }
  return {analyze,match,windowFor,importCsv,csvPressure};
});
