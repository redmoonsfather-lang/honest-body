(function (root) {
  "use strict";

  const mounts = new WeakMap();
  const finite = Number.isFinite;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const clock = minute => {
    const t = Math.max(0, Math.min(1440, Math.floor(minute)));
    return String(Math.floor(t / 60)).padStart(2,"0") + ":" + String(t % 60).padStart(2,"0");
  };
  const fmt = value => new Intl.NumberFormat("zh-CN", {maximumFractionDigits:2}).format(value);
  const icons = {
    pulse:'<path d="M2 13h4l3-8 4 14 3-9 2 3h4"/>',
    sleep:'<path d="M19.8 15.9A8.7 8.7 0 0 1 8.1 4.2 8.7 8.7 0 1 0 19.8 15.9Z"/>',
    activity:'<path d="m3 18 5-7 4 4 8-10m-5 0h5v5"/>',
    heart:'<path d="M20.3 5.7a5 5 0 0 0-7.1 0L12 7l-1.3-1.3a5 5 0 0 0-7.1 7.1L12 21l8.3-8.2a5 5 0 0 0 0-7.1Z"/>',
    sound:'<path d="M3 10v4m4-7v10m5-14v18m5-15v12m4-8v4"/>',
    arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
    right:'<path d="m9 5 7 7-7 7"/>',
    search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    notes:'<path d="M5 4h14v16H5zM8 9h8m-8 5h5"/>',
    tasks:'<rect x="3" y="4" width="17" height="16" rx="3"/><path d="m7 12 3 3 6-7"/>',
    close:'<path d="m6 6 12 12m0-12L6 18"/>',
    walk:'<circle cx="14" cy="4" r="1.5"/><path d="m6 13 4-3 2-3 3 5 4 1m-7-3-1 6-4 5m5-7 4 7"/>',
    meal:'<path d="M4 9h16a8 8 0 0 1-16 0Zm3 11h10M10 3l-1 3m5-3-1 3"/>',
    rest:'<path d="M3 16h18M6 13a6 6 0 0 1 12 0m-6-9v2M4 7l2 2m14-2-2 2M5 20h14"/>'
  };
  function icon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="life-icon" aria-hidden="true">'+(icons[name] || icons.notes)+'</svg>';
  }
  function audioTile(session) {
    const samples=session.audioEnvelope;
    let wave=icon("sound");
    if (Array.isArray(samples) && samples.length>=10) {
      const bars=Array.from({length:10},(_,i)=>{
        const regular=samples.slice(Math.floor(i*samples.length/10),Math.floor((i+1)*samples.length/10)).filter(finite);
        const value=regular.length?regular.reduce((sum,n)=>sum+n,0)/regular.length:0;
        const half=1+7*Math.max(0,Math.min(1,value/100));
        return 'M'+(2+i*3)+' '+(8-half).toFixed(1)+'v'+(2*half).toFixed(1);
      });
      wave='<svg class="life-tile-wave" viewBox="0 0 31 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="'+bars.join(" ")+'"/></svg>';
    }
    const seconds=Math.max(0,Math.round(session.duration || 0));
    const elapsed=Math.floor(seconds/60).toString().padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");
    return '<span class="life-cover" aria-hidden="true">'+wave+'<span>'+elapsed+'</span></span>';
  }
  function dayStart(session, day) {
    const parsed = Date.parse(day + "T00:00:00Z");
    if (finite(session.utcOffsetMinutes)) return parsed - session.utcOffsetMinutes * 60000;
    return new Date(day + "T00:00:00").getTime();
  }
  function minuteOf(session, seconds, day) {
    return (session.startMs + seconds*1000 - dayStart(session,day)) / 60000;
  }
  function inDay(minute) { return finite(minute) && minute >= 0 && minute < 1440; }
  function validTime(day) { return typeof day==="string" && /^\d{4}-\d{2}-\d{2}$/.test(day); }
  function duration(minutes) {
    const value=Math.round(minutes);
    if (value >= 60) return Math.floor(value/60)+" 小时"+(value%60 ? " "+value%60+" 分" : "");
    return value+" 分钟";
  }
  function sourceEvents(data, sessions, day) {
    const events=(data?.events || []).map(e=>({...e}));
    const linked=new Set(events.map(e=>e.sessionId).filter(Boolean));
    for (const s of sessions) {
      if (linked.has(s.id)) continue;
      const startMinute=minuteOf(s,0,day);
      const minute=Math.max(0,startMinute);
      const knownEnd=minuteOf(s,s.duration || 0,day);
      if (!inDay(minute) || knownEnd<0) continue;
      events.push({id:"rec-"+s.id,minute,time:clock(minute),title:s.title || "未命名录音",
        detail:"",kind:"recording",sessionId:s.id});
    }
    return events.sort((a,b)=>a.minute-b.minute);
  }
  function importedHealth(sessions, day) {
    const heart=[], intervals={sleep:[],activity:[]};
    for (const s of sessions) {
      for (const p of s.heart || []) {
        const minute=minuteOf(s,p.t,day);
        if (inDay(minute) && finite(p.bpm) && p.bpm>0) heart.push({minute,value:p.bpm});
      }
      for (const p of s.intervals || []) {
        const kind=p.type==="sleep"?"sleep":p.type==="walking" || p.type==="exercise"?"activity":null;
        if (!kind || !finite(p.start) || !finite(p.end)) continue;
        const start=Math.max(0,minuteOf(s,p.start,day)), end=Math.min(1440,minuteOf(s,p.end,day));
        if (end>start) intervals[kind].push({start,end});
      }
    }
    function merge(list) {
      const result=[];
      for (const i of list.sort((a,b)=>a.start-b.start)) {
        const prev=result.at(-1);
        if (prev && i.start<=prev.end) prev.end=Math.max(prev.end,i.end);
        else result.push({...i});
      }
      return result;
    }
    return {heart:heart.sort((a,b)=>a.minute-b.minute), sleep:merge(intervals.sleep), activity:merge(intervals.activity)};
  }
  function healthMetrics(data, sessions, day) {
    const metrics=[];
    if (data) {
      const {sleep,activity}=data;
      if (sleep && finite(sleep.durationMinutes)) metrics.push({kind:"sleep",title:"睡眠",value:Math.floor(sleep.durationMinutes/60)+"时"+sleep.durationMinutes%60+"分",label:"昨夜睡眠",facts:[["昨晚入睡",sleep.startTime],["今晨醒来",sleep.endTime],...(data.events || []).filter(e=>e.id==="nap").map(e=>[e.title,e.time+"–"+clock(e.endMinute)])],source:sleep.source || "合成睡眠记录"});
      if (finite(data.metrics?.steps)) {
        const facts=[["全天步数",fmt(data.metrics.steps)+" 步"]];
        for (const walk of data.walks || [activity].filter(Boolean)) {
          facts.push([walk.title,walk.startTime+"–"+walk.endTime+" · "+fmt(walk.steps)+" 步"]);
        }
        if (finite(data.metrics.walkMinutes)) facts.push(["步行合计",duration(data.metrics.walkMinutes)]);
        metrics.push({kind:"activity",title:"活动",value:fmt(data.metrics.steps),unit:"步",label:"全天累计",facts,source:"合成活动记录"});
      }
      if (finite(data.metrics?.restingHeart)) {
        const facts=[["零点至晨起的心率中位数",fmt(data.metrics.restingHeart)+" 次/分"]];
        if (finite(data.metrics?.peakHeart)) facts.push(["全天最高",fmt(data.metrics.peakHeart)+" 次/分"]);
        if (data.heart?.length) facts.push(["有读数的分钟",data.heart.filter(p=>finite(p.value)).length+" 分钟"]);
        metrics.push({kind:"heart",title:"心率",value:fmt(data.metrics.restingHeart),unit:"次/分",label:"静息心率",facts,source:"合成心率记录"});
      }
      return metrics;
    }
    const values=importedHealth(sessions,day);
    for (const [kind,title] of [["sleep","睡眠"],["activity","活动"]]) {
      const intervals=values[kind];
      if (!intervals.length) continue;
      const total=intervals.reduce((sum,i)=>sum+i.end-i.start,0);
      metrics.push({kind,title,value:duration(total),label:"当天已记录",facts:intervals.map((i,n)=>["时段 "+(n+1),clock(i.start)+"–"+clock(i.end)]),source:"导入文件中的活动时段"});
    }
    if (values.heart.length) {
      const sorted=values.heart.map(p=>p.value).sort((a,b)=>a-b);
      const median=(sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.floor(sorted.length/2)])/2;
      metrics.push({kind:"heart",title:"心率",value:fmt(median),unit:"次/分",label:"采样中位数",facts:[["观测范围",fmt(sorted[0])+"–"+fmt(sorted.at(-1))+" 次/分"],["采样",sorted.length+" 个记录点"]],source:"导入文件中的心率采样"});
    }
    return metrics;
  }
  function pressureSeries(data,sessions,day) {
    if (data?.pressure?.length) {
      const runs=[]; let previous=null;
      const series=data.pressure.filter(p=>inDay(p.minute) && finite(p.value)).sort((a,b)=>a.minute-b.minute);
      const gaps=series.slice(1).map((p,i)=>p.minute-series[i].minute).filter(d=>d>0).sort((a,b)=>a-b);
      const cadence=gaps[Math.floor(gaps.length/2)] || 1;
      for (const p of series) {
        if (!previous || p.minute-previous.minute>2.5*cadence) runs.push([]);
        runs.at(-1).push(p);
        previous=p;
      }
      return {runs,points:series,low:0,high:3,unit:"分",full:true,source:"每分钟峰值 · 合成"};
    }
    for (const s of sessions.filter(s=>s.pressure)) {
      const analysis=root.MemoryPressure?.analyze(s);
      if (!analysis) continue;
      const runs=analysis.runs.map(run=>run.map(p=>({minute:minuteOf(s,p.t,day),value:p.value})).filter(p=>inDay(p.minute))).filter(run=>run.length);
      if (runs.length) return {runs,points:runs.flat(),low:analysis.low,high:analysis.high,unit:analysis.unit,full:false,source:s.pressure.source || s.title};
    }
    return null;
  }
  function geometry(series) {
    const first=series.points[0].minute, last=series.points.at(-1).minute;
    const from=series.full ? 0 : Math.max(0,Math.floor(first));
    const to=series.full ? 1440 : Math.min(1440,Math.max(from+1,Math.ceil(last)));
    const x=p=>2+996*(p.minute-from)/(to-from);
    const y=p=>12+102*(series.high-p.value)/(series.high-series.low);
    function path(run) {
      // Retain minima and maxima in each horizontal pixel column for dense imported signals.
      const sampled=[];
      let column=-1, batch=[];
      function flush() {
        if (batch.length<=4) sampled.push(...batch);
        else {
          let min=batch[0],max=batch[0];
          for (const p of batch) { if (p.value<min.value) min=p; if (p.value>max.value) max=p; }
          sampled.push(...Array.from(new Set([batch[0],min,max,batch.at(-1)])).sort((a,b)=>a.minute-b.minute));
        }
      }
      for (const p of run) { const next=Math.floor(x(p)); if (next!==column) { flush();batch=[];column=next; } batch.push(p); }
      flush();
      return sampled.map((p,i)=>(i?"L":"M")+x(p).toFixed(2)+" "+y(p).toFixed(2)).join(" ");
    }
    return {from,to,x,y,path};
  }
  function dayDigest(rows, curated) {
    const periods=[
      {label:"早",from:0,to:11,id:"commute-1",session:"day-sample-commute-v1",match:"路口换了新的过街提示音",summary:"东站路口换了新的过街提示音。"},
      {label:"午",from:11,to:17,id:"walk-1",session:"day-sample-walk-v1",match:"我在树荫下慢慢往回走",summary:"走到河堤尽头，沿着树荫折返。"},
      {label:"晚",from:17,to:24,id:"evening-3",session:"day-sample-evening-v1",match:"明天把那段原声听完，按约定的时间交给你",summary:"明天听完原声，按约定时间交接。"}
    ];
    const entries=periods.flatMap(period=>{
      const candidates=rows.filter(r=>{
        const hour=Number(r.time.slice(0,2));
        return !r.seg.untranscribed && r.seg.text?.trim() && hour>=period.from && hour<period.to;
      });
      const verified=curated && candidates.find(r=>r.s.id===period.session && r.seg.id===period.id && r.seg.text.includes(period.match));
      const source=verified || candidates[0];
      if (!source) return [];
      return [{label:period.label,source,text:verified?period.summary:source.seg.text.trim()}];
    });
    if (!entries.length) return "";
    return '<div class="life-digest" aria-labelledby="life-digest-title"><h3 id="life-digest-title">早午晚摘句</h3><ol>'+
      entries.map(({label,source,text})=>'<li><button type="button" data-life-digest="'+label+'" data-life-recording="'+esc(source.s.id)+'" data-life-segment="'+esc(source.seg.id)+'" title="'+esc(source.s.title+' · '+source.time)+'"><span class="life-period">'+label+'</span><span class="life-excerpt">'+esc(text)+'</span><time>'+esc(source.time.slice(0,5))+'</time>'+icon("right")+'</button></li>').join("")+'</ol></div>';
  }
  function mount(host,options) {
    if (!host) return;
    mounts.get(host)?.();
    const {sessions=[],synthetic=false,onOpenRecording,onOpenDay}=options;
    const day=validTime(options.date)?options.date:(sessions[0]?.date || new Date().toISOString().slice(0,10));
    const all=sessions.filter(s=>s && Boolean(s.synthetic)===Boolean(synthetic) && finite(s.startMs));
    const rows=(root.MemoryDay?.rowsFor(all,Boolean(synthetic)) || []).filter(r=>r.day===day);
    const ids=new Set(rows.map(r=>r.s.id));
    const recorded=all.filter(s=>ids.has(s.id) || (minuteOf(s,0,day)<1440 && minuteOf(s,s.duration || 0,day)>=0));
    const sessionsById=new Map(recorded.map(s=>[s.id,s]));
    const example=options.data || root.MemoryLifeDay;
    const data=synthetic && example?.synthetic && example.date===day && sessionsById.has(example.featuredRecordingId)?example:null;
    const events=sourceEvents(data,recorded,day);
    const health=healthMetrics(data,all,day);
    const signal=pressureSeries(data,all,day);
    const plot=signal?.points.length ? geometry(signal) : null;
    const featured=sessionsById.get(data?.featuredRecordingId) || recorded.find(s=>s.pressure?.points?.length || s.pressure?.ranges?.length) || recorded[0];
    const previews=new Map();
    function preview(session) {
      if (!previews.has(session)) {
        const summary=root.MemoryBrief?.build(session,day);
        const group=summary?.groups.find(g=>g.id===summary.preferredGroupId);
        const cards=group?.primaryCards || [];
        const quote=cards.find(c=>/定|决定|确认/.test(c.quote))?.quote || cards[0]?.quote || rows.find(r=>r.s===session && !r.seg.untranscribed)?.seg.text || "";
        previews.set(session,{quote,count:cards.length});
      }
      return previews.get(session);
    }
    let selectedPoint=-1, metric="",filter="all", query="", limit=12;
    if (plot) {
      if (data && featured) {
        const at=minuteOf(featured,0,day);
        selectedPoint=signal.points.reduce((best,p,i,list)=>Math.abs(p.minute-at)<Math.abs(list[best].minute-at)?i:best,0);
      } else selectedPoint=signal.points.reduce((best,p,i,list)=>p.value>list[best].value?i:best,0);
    }
    function graph() {
      if (!plot) return '<div class="life-chart-empty">'+icon("pulse")+'<h2>这一天没有逐点压力数据</h2><p>已有的录音和转写可在下方查看。范围记录保留在对应录音里。</p></div>';
      const axes=[0,.25,.5,.75,1].map(r=>'<span>'+clock(plot.from+(plot.to-plot.from)*r)+'</span>').join("");
      const line=signal.runs.map(run=>{
        const d=plot.path(run),first=run[0],last=run.at(-1);
        return run.length===1?'<circle cx="'+plot.x(first)+'" cy="'+plot.y(first)+'" r="2" fill="currentColor"/>':
          '<path class="life-area" d="'+d+' L'+plot.x(last).toFixed(2)+' 126 L'+plot.x(first).toFixed(2)+' 126 Z"/><path class="life-line" d="'+d+'"/>';
      }).join("");
      return '<div class="life-chart-head"><div><h2>'+icon("pulse")+(signal.full?"全天压力":"已记录的压力")+'</h2><p class="life-reading"><strong data-life-value></strong><span>'+esc(signal.unit)+'</span></p></div><div class="life-point-meta"><time data-life-time></time><span>'+esc(signal.source)+'</span></div></div>'+
        '<div class="life-graph" data-life-chart><svg viewBox="0 0 1000 126" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="life-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#c4e98a" stop-opacity=".32"/><stop offset="100%" stop-color="#c4e98a" stop-opacity=".015"/></linearGradient></defs><path class="life-grid" d="M0 13H1000 M0 65H1000 M0 114H1000"/>'+line+'</svg><i class="life-hair" aria-hidden="true"></i><i class="life-dot" aria-hidden="true"></i><input type="range" min="0" max="'+(signal.points.length-1)+'" value="'+selectedPoint+'" step="1" aria-label="查看压力采样点" data-life-scrub></div><div class="life-axis">'+axes+'</div>';
    }
    function feature(point) {
      if (!featured) return "";
      const minute=point?.minute;
      const simultaneous=!point ? featured : recorded.find(s=>s.id===point.sessionId)
        || recorded.find(s=>{
          const from=minuteOf(s,0,day),to=minuteOf(s,s.duration||0,day);
          return from < minute+(signal.full ? 1 : .0000001) && to>minute;
        });
      const featuredAt=clock(Math.max(0,minuteOf(featured,0,day)));
      const jump='<button class="life-return" type="button" data-life-home-recording data-life-recording="'+esc(featured.id)+'">'+icon("sound")+'回到 '+esc(featuredAt)+' 重点录音'+icon("right")+'</button>';
      if (!simultaneous) {
        const current=events.find(e=>!e.sessionId && e.minute<=minute && minute<Math.max(e.minute+1,e.endMinute));
        const nearest=recorded.reduce((best,s)=>Math.abs(minuteOf(s,0,day)-minute)<Math.abs(minuteOf(best,0,day)-minute)?s:best,recorded[0]);
        const message=current?current.title+' · '+current.time+'–'+clock(current.endMinute):'最近一段 · '+clock(Math.max(0,minuteOf(nearest,0,day)))+' '+(nearest.title || "未命名录音")+'（相隔 '+duration(Math.abs(minuteOf(nearest,0,day)-minute))+'）';
        return '<div class="life-feature life-unrecorded"><span class="life-silent">'+icon(current?.kind==="sleep"?"sleep":"rest")+'</span><span class="life-feature-copy"><small>'+esc(clock(minute))+'</small><strong>此时无录音</strong><span class="life-quote">'+esc(message)+'</span></span></div>'+jump;
      }
      const {quote,count}=preview(simultaneous), main=simultaneous.id===featured.id;
      return '<button type="button" class="life-feature" data-life-feature data-life-recording="'+esc(simultaneous.id)+'">'+audioTile(simultaneous)+'<span class="life-feature-copy"><small>'+esc(clock(Math.max(0,minuteOf(simultaneous,0,day))))+' · '+(count?"关联原话 "+count+" 句":"录音回顾")+'</small><strong>'+esc(simultaneous.title || "未命名录音")+'</strong>'+(quote?'<span class="life-quote">“'+esc(quote)+'”</span>':"")+'</span><span class="life-next">'+icon("right")+'</span></button>'+(main?"":jump);
    }
    function metricCard(m) {
      return '<button type="button" class="life-stat" data-life-metric="'+m.kind+'" aria-controls="life-evidence" aria-expanded="false"><span class="life-stat-label">'+icon(m.kind)+esc(m.title)+'</span><strong>'+esc(m.value)+(m.unit?'<small> '+esc(m.unit)+'</small>':"")+'</strong><span class="life-stat-caption">'+esc(m.label)+icon("right")+'</span></button>';
    }
    function healthPanel() {
      if (!health.length) return "";
      return '<section class="life-health"><h2>身体记录</h2><div class="life-stats">'+health.map(metricCard).join("")+'</div><div id="life-evidence" hidden></div></section>';
    }
    function updateMetric(kind,fromEvent) {
      const target=host.querySelector("#life-evidence"), info=health.find(m=>m.kind===kind);
      if (!target) return;
      metric=info && (kind!==metric || fromEvent)?kind:"";
      host.querySelectorAll("[data-life-metric]").forEach(b=>b.setAttribute("aria-expanded",String(b.dataset.lifeMetric===metric)));
      target.hidden=!metric;
      target.innerHTML=metric ? '<div class="life-evidence-head"><h3>'+icon(kind)+esc(info.title)+'依据</h3><button type="button" data-life-close aria-label="收起身体记录依据">'+icon("close")+'</button></div><p>'+esc(info.source)+'</p><dl>'+info.facts.map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd></div>').join("")+'</dl>' : "";
      if (metric && fromEvent) { target.scrollIntoView({block:"center"});target.querySelector("button")?.focus({preventScroll:true}); }
    }
    function classify(e) {
      if (e.sessionId && sessionsById.has(e.sessionId)) return "recording";
      if (e.kind==="sleep") return "sleep";
      if (e.kind==="walk" || e.kind==="exercise" || e.kind==="activity") return "activity";
      return "life";
    }
    function entry(e) {
      const rec=sessionsById.get(e.sessionId), type=classify(e);
      const entryIcon=rec?"sound":type==="activity"?"walk":(icons[e.kind]?e.kind:"rest");
      const when=e.time || clock(e.minute);
      const target=rec ? 'data-life-recording="'+esc(rec.id)+'"' : health.some(m=>m.kind===type)?'data-life-evidence="'+type+'"':"";
      const tag=target?"button":"div";
      const detail=e.detail || (rec ? (rec.segments || []).find(s=>!s.untranscribed)?.text : "");
      return '<li><time>'+esc(when)+'</time><'+tag+(target?' type="button" '+target:"")+' class="life-entry"><span class="life-entry-symbol">'+icon(entryIcon)+'</span><span class="life-entry-text"><strong>'+esc(e.title)+'</strong>'+(detail?'<small>'+esc(detail)+'</small>':"")+'</span>'+(target?icon("right"):"")+'</'+tag+'></li>';
    }
    function updateEvents() {
      const q=query.trim().toLocaleLowerCase();
      const hits=q ? rows.filter(r=>!r.seg.untranscribed && [r.seg.text,r.s.title,r.seg.speaker,r.time].join(" ").toLocaleLowerCase().includes(q)) : [];
      const result=events.filter(e=>{
        const rec=sessionsById.has(e.sessionId);
        if ((filter==="recording" && !rec) || (filter==="life" && rec)) return false;
        if (!q) return true;
        return [e.title,e.detail,e.time].join(" ").toLocaleLowerCase().includes(q) || hits.some(r=>r.s.id===e.sessionId);
      });
      const sentences=filter==="life"?[]:hits;
      const container=host.querySelector("[data-life-results]");
      if (q) {
        const transcribedIds=new Set(sentences.map(r=>r.s.id));
        const remaining=result.filter(e=>!transcribedIds.has(e.sessionId));
        const matches=[...sentences.map(r=>({minute:minuteOf(r.s,r.seg.start,day),row:r})), ...remaining.map(e=>({minute:e.minute,event:e}))].sort((a,b)=>a.minute-b.minute);
        const entries=matches.slice(0,limit).map(m=>{
          if (m.event) return entry(m.event);
          const r=m.row;
          return '<li><time>'+esc(r.time.slice(0,5))+'</time><button type="button" class="life-entry" data-life-recording="'+esc(r.s.id)+'" data-life-segment="'+esc(r.seg.id)+'"><span class="life-entry-text"><small>'+esc(r.s.title)+'</small><strong>'+esc(r.seg.text)+'</strong></span>'+icon("right")+'</button></li>';
        }).join("");
        container.innerHTML='<p class="life-result-count" role="status">'+(matches.length?"找到 "+matches.length+" 条相关记录":"没有找到「"+esc(query.trim())+"」的相关记录")+'</p>'+(entries?'<ol class="life-list">'+entries+'</ol>':'<p class="life-no-match">可以试试原话里的其他词，或改为查看全部记录。</p>')+(matches.length>limit?'<button type="button" class="life-more" data-life-more>显示更多结果</button>':"");
      } else {
        container.innerHTML=result.length?'<ol class="life-list">'+result.map(entry).join("")+'</ol>':'<p class="life-no-match">当天没有这类记录。</p>';
      }
    }
    function updatePoint() {
      const p=signal?.points[selectedPoint],area=host.querySelector("[data-life-chart]");
      host.querySelector("[data-life-context]").innerHTML=feature(p);
      if (!p || !area) return;
      host.querySelector("[data-life-value]").textContent=fmt(p.value);
      host.querySelector("[data-life-time]").textContent=clock(p.minute);
      area.style.setProperty("--life-x",plot.x(p)/10+"%");
      area.style.setProperty("--life-y",plot.y(p)/126*100+"%");
      const range=area.querySelector("input");
      range.value=selectedPoint;
      range.setAttribute("aria-valuetext",clock(p.minute)+"，压力 "+fmt(p.value)+" "+signal.unit);
    }
    host.innerHTML='<div class="life-view" data-life-screen><div class="life-overview"><section class="life-hero">'+graph()+'<div data-life-context></div>'+'</section>'+healthPanel()+'</div><section class="life-journal"><div class="life-journal-head"><h2>一天的记录</h2><span>'+recorded.length+' 段录音</span></div>'+dayDigest(rows,Boolean(data))+'<label class="life-searchbox">'+icon("search")+'<input data-life-search type="search" aria-label="搜索当天原话、录音和生活记录" placeholder="搜索当天原话、录音或生活记录"></label><div class="life-tools"><div class="life-filters" aria-label="筛选记录">'+[["all","全部"],["recording","录音"],["life","生活"]].map(([id,label])=>'<button type="button" data-life-filter="'+id+'" aria-pressed="'+(id===filter)+'">'+label+'</button>').join("")+'</div><div class="life-jumps">'+(onOpenDay?'<button type="button" data-life-tab="text">'+icon("notes")+'<span>全天转写</span></button><button type="button" data-life-tab="tasks">'+icon("tasks")+'<span>待办</span></button>':"")+'</div></div><div data-life-results></div></section></div>';
    updatePoint();
    updateEvents();
    function click(event) {
      const b=event.target.closest("button");
      if (!b || !host.contains(b)) return;
      if (b.hasAttribute("data-life-recording")) onOpenRecording?.(b.dataset.lifeRecording,b.dataset.lifeSegment);
      else if (b.hasAttribute("data-life-tab")) onOpenDay?.(b.dataset.lifeTab);
      else if (b.hasAttribute("data-life-metric")) updateMetric(b.dataset.lifeMetric,false);
      else if (b.hasAttribute("data-life-evidence")) updateMetric(b.dataset.lifeEvidence,true);
      else if (b.hasAttribute("data-life-close")) {const old=metric;updateMetric("",false);host.querySelector('[data-life-metric="'+old+'"]')?.focus();}
      else if (b.hasAttribute("data-life-filter")) {filter=b.dataset.lifeFilter;limit=12;host.querySelectorAll("[data-life-filter]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.lifeFilter===filter)));updateEvents();}
      else if (b.hasAttribute("data-life-more")) {limit+=24;updateEvents();}
    }
    function input(event) {
      if (event.target.hasAttribute("data-life-search")) { query=event.target.value;limit=12;updateEvents(); }
      if (event.target.hasAttribute("data-life-scrub")) { selectedPoint=Number(event.target.value);updatePoint(); }
    }
    // A chart tap follows elapsed time even when the recording contains gaps.
    function selectAtPointer(event) {
      if (!event.target.hasAttribute("data-life-scrub")) return;
      const box=event.target.getBoundingClientRect(), offset=(event.clientX-box.left)/box.width;
      const minute=plot.from+Math.max(0,Math.min(1,offset))*(plot.to-plot.from);
      selectedPoint=signal.points.reduce((best,p,i,list)=>Math.abs(p.minute-minute)<Math.abs(list[best].minute-minute)?i:best,0);
      updatePoint();
      event.preventDefault();
      event.target.focus({preventScroll:true});
      if (event.type==="pointerdown") event.target.setPointerCapture?.(event.pointerId);
    }
    function pointer(event) { if (event.button===0) selectAtPointer(event); }
    function drag(event) { if (event.buttons===1) selectAtPointer(event); }
    host.addEventListener("click",click);host.addEventListener("input",input);
    host.addEventListener("pointerdown",pointer);host.addEventListener("pointermove",drag);
    mounts.set(host,()=>{host.removeEventListener("click",click);host.removeEventListener("input",input);host.removeEventListener("pointerdown",pointer);host.removeEventListener("pointermove",drag);mounts.delete(host);});
  }
  root.MemoryLife={mount,unmount:host=>mounts.get(host)?.()};
})(globalThis);
