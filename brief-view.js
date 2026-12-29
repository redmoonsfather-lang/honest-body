(function BriefView(root) {
  "use strict";
  const symbols = {
    pressure:'<path d="M3 13h4l3-8 4 14 3-8 2 2h2"/>',
    day:'<rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8.5 8h7m-7 4h7m-7 4h4"/>',
    today:'<path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>',
    timeline:'<path d="M7 3v3m0 4v4m0 4v3m5-14h8m-8 9h6"/><circle cx="7" cy="8" r="2"/><circle cx="7" cy="16" r="2"/>',
    blind:'<path d="M3 9.5c5-3 13-3 18 0v4.2c0 4.5-5.5 5-7.3 2.2l-1-1.7h-1.4l-1 1.7C8.5 18.7 3 18.2 3 13.7z"/>',
    import:'<path d="M12 3v11m-4-4 4 4 4-4M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    spark:'<path d="m10 3 1.7 5.4L17 10l-5.3 1.6L10 17l-1.7-5.4L3 10l5.3-1.6zm8 11 1 3 3 1-3 1-1 3-1-3-3-1 3-1z"/>',
    play:'<path d="m9 5.5 9.2 6.5L9 18.5z" fill="currentColor" stroke="none"/>',
    pause:'<path d="M8 6v12m7-12v12" stroke-width="3.5"/>',
    wave:'<path d="M4 10v4m4-7v10m4-14v18m4-15v12m4-8v4"/>',
    adjust:'<path d="M4 8h8m4 0h4M4 16h3m4 0h9"/><circle cx="14" cy="8" r="2"/><circle cx="9" cy="16" r="2"/>',
    down:'<path d="m7 10 5 5 5-5"/>'
  };
  function icon(name) {return `<svg class="brief-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${symbols[name]||""}</svg>`;}
  const esc = s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fmt = new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",hour12:false,hour:"2-digit",minute:"2-digit",second:"2-digit"});
  const stamp=(data,t)=>fmt.format(data.startMs+1000*t);
  const score=n=>Number.isFinite(n)?String(Number(n.toFixed(2))):"";
  const elapsed=t=>{const n=Math.max(0,Math.round(t));return `${Math.floor(n/60)}:${String(n%60).padStart(2,"0")}`;};
  function position(t){
    const n=Math.round(Math.max(0,t)*100);
    const fraction=String(n%100).padStart(2,"0").replace(/0+$/,"");
    return elapsed(Math.floor(n/100))+(fraction?"."+fraction:"");
  }
  const num=n=>String(n).padStart(2,"0");
  const prefs=new WeakMap();
  let live;
  function setProgress(sheet,absolute,visible) {
    if(!sheet)return;
    const start=Number(sheet.dataset.recordStart),end=Number(sheet.dataset.recordEnd);
    if(!(end>start))return;
    const offset=Math.max(0,Math.min(end-start,absolute-start));
    const fraction=offset/(end-start);
    const line=sheet.querySelector("[data-brief-cursor]");
    if(line){const x=plotLeft+fraction*(plotRight-plotLeft);line.setAttribute("x1",x);line.setAttribute("x2",x);line.setAttribute("opacity",visible?"1":"0");}
    const track=sheet.querySelector("[data-brief-seek]");
    if(track && live?.dragTrack!==track){
      track.value=offset;
      track.setAttribute("aria-valuetext",position(offset)+" / "+elapsed(end-start));
      track.parentNode.style.setProperty("--play-position",(fraction*100)+"%");
    }
    const label=sheet.querySelector("[data-brief-clock]");
    if(label)label.textContent=elapsed(Math.floor(offset));
  }
  function markSpoken(row) {
    if(live.spoken===row)return;
    live.spoken?.classList.remove("is-current");
    live.marker?.classList.remove("is-current");
    live.marker?.setAttribute("aria-pressed","false");
    live.spoken=row;
    live.marker=null;
    if(!row)return;
    row.classList.add("is-current");
    const sheet=row.closest(".brief-sheet");
    const index=[...sheet.querySelectorAll(".brief-rows .brief-row")].indexOf(row);
    live.marker=sheet.querySelector(`[data-brief-marker="${index}"]`);
    live.marker?.classList.add("is-current");
    live.marker?.setAttribute("aria-pressed","true");
  }
  function halt(preserve=false){
    if(!live)return;
    markSpoken(null);
    const {audio,button}=live;
    live.audio=null;live.button=null;
    clearInterval(live.timer);
    if(button){
      const sheet=button.closest(".brief-sheet");
      const record=live.registry[Number(button.dataset.briefPlay)];
      if(preserve && audio?.readyState>=1){
        live.resume.set(button,audio.currentTime);
        setProgress(sheet,audio.currentTime+(record?.card?.audio?.base||0),false);
      } else {
        live.resume.delete(button);
        setProgress(sheet,Number(sheet.dataset.recordStart),false);
      }
      button.classList.remove("is-playing");button.setAttribute("aria-pressed","false");
      const glyph=button.querySelector(".brief-icon");if(glyph)glyph.outerHTML=icon("play");
    }
    if(audio){audio.onended=null;audio.onerror=null;audio.onloadedmetadata=null;audio.pause();audio.removeAttribute("src");audio.load();}
  }
  function unmount(){if(!live)return;halt();MemoryPressureView.unmount();live.host.onclick=null;live.host.oninput=null;live.host.onchange=null;live.host.onkeydown=null;live=null;}
  function sound(button,clip) {
    if(!live || !clip?.url)return;
    if(live.button===button){halt(true);return;}
    halt();
    if(live.host.querySelector(".brief-advanced")?.open)live.host.querySelector(".brief-advanced").open=false;
    const session=live,a=new Audio();
    const active=()=>live===session && live.audio===a;
    function fail(message){if(!active())return;halt();const note=session.host.querySelector(".brief-status");if(note)note.textContent=message;}
    live.audio=a;live.button=button;
    a.onerror=()=>fail("这段原声暂时无法播放。");
    a.onended=()=>{if(active())halt();};
    a.onloadedmetadata=async()=>{
      if(!active())return;
      if(Number.isNaN(a.duration) || clip.start>=a.duration){fail("所选原句超出了音频范围。");return;}
      try{
        const resume=live.resume.get(button);
        a.currentTime=resume>=clip.start && resume<clip.end ? resume : Math.max(0,clip.start);
        await a.play();
        if(!active())return;
        button.classList.add("is-playing");button.setAttribute("aria-pressed","true");button.querySelector('.brief-icon').outerHTML=icon('pause');
        const end=Math.min(clip.end,a.duration);
        const single=button.closest(".brief-row");
        const sheet=button.closest(".brief-sheet");
        const sourceOffset=session.registry[Number(button.dataset.briefPlay)]?.card?.audio?.base||0;
        const rows=[...button.closest(".brief-sheet").querySelectorAll(".brief-row [data-brief-play]")].map(b=>({
          node:b.closest(".brief-row"),card:session.registry[Number(b.dataset.briefPlay)].card
        }));
        function sync(){
          if(!active())return;
          if(a.currentTime>=end-.035){halt();return;}
          setProgress(sheet,a.currentTime+sourceOffset,true);
          const spoken=single||rows.find(({card})=>a.currentTime>=card.start && a.currentTime<card.end)?.node||null;
          markSpoken(spoken);
        }
        live.timer=setInterval(sync,40);sync();
      }catch{fail("浏览器未能播放原声。");}
    };
    a.preload="metadata";a.src=clip.url;a.load();
  }
  // SVG coordinates are shared by the pressure data, annotations, and media playhead.
  const plotLeft=10,plotRight=390;
  function markerAttrs(card,index) {
    const origin=`class="brief-marker" data-brief-marker="${index}"`;
    return MemoryBrief.playWindow(card)
      ? `${origin} data-brief-hear="${index}" role="button" tabindex="0" aria-pressed="false" aria-label="回听第 ${index+1} 个高点的原话"`
      : origin;
  }
  function hitZone(x,height=65){
    return `<rect class="brief-peak-hit" x="${(x-31).toFixed(1)}" y="0" width="62" height="${height}" rx="5"/>`;
  }
  // The device chart is displayed from its original pixels. Clock ticks calibrate its crop.
  function photographedChart(data,group,cards) {
    const pressure=data.pressure, calibration=pressure.imageCalibration;
    if(!pressure.originalImage || !calibration?.ticks?.length)return "";
    const ticks=calibration.ticks.map(tick=>{
      const [h,m]=tick.label.split(":").map(Number);
      return {x:tick.x,minute:h*60+m};
    });
    const midnight=Date.parse(data.date+"T00:00:00+08:00");
    function imageX(t){
      const minute=(data.startMs-midnight)/60000+t/60;
      const next=ticks.findIndex(p=>p.minute>=minute);
      const right=next<0?ticks.length-1:Math.max(1,next);
      const a=ticks[right-1],b=ticks[right];
      return a.x+(minute-a.minute)*(b.x-a.x)/(b.minute-a.minute);
    }
    const left=imageX(group.start),right=imageX(group.end);
    const {width,height}=calibration.crop;
    const top=calibration.valueY.three,bottom=calibration.valueY.zero;
    if(!(right>left&&bottom>top))return "";
    const numMarks=cards.map((card,i)=>{
      const w=card.windows.find(w=>Number.isFinite(w.screenX));
      if(!w)return "";
      const px=plotLeft+(w.screenX-left)/(right-left)*(plotRight-plotLeft);
      if(px<plotLeft||px>plotRight)return "";
      return `<g ${markerAttrs(card,i)}>${hitZone(px,72)}<text x="${px.toFixed(2)}" y="12" text-anchor="middle">${num(i+1)}</text><path d="M${px.toFixed(2)} 15v5"/></g>`;
    }).join("");
    return `<section class="score-panel score-photo"><div class="score-label"><h3>压力 · WHOOP</h3><button type="button" class="score-origin" data-device-image>查看原图 ↗</button></div>
      <svg class="native-plot" viewBox="0 0 400 72" preserveAspectRatio="none" role="group" aria-label="WHOOP 原截图中的本段曲线，编号为估读的高点时窗">
      <svg x="10" y="19" width="380" height="51" viewBox="${left} ${top} ${right-left} ${bottom-top}" preserveAspectRatio="none" overflow="hidden"><image href="${esc(pressure.originalImage)}" width="${width}" height="${height}"/></svg>
      ${numMarks}<line class="brief-cursor" data-brief-cursor x1="10" x2="10" y1="18" y2="71" opacity="0"/></svg>
      <div class="brief-axis"><span>${stamp(data,group.start).slice(0,5)}</span><span>截图估读 · 0–3 分</span><span>${stamp(data,group.end).slice(0,5)}</span></div></section>`;
  }
  function chart(data,group,cards,signal) {
    const lo=group.start,hi=group.end;
    if(!(hi>lo))return "";
    const X=t=>plotLeft+(t-lo)/(hi-lo)*(plotRight-plotLeft);
    const Y=v=>62-(v-signal.low)/(signal.high-signal.low)*47;
    const layers=[];
    const coarse=cards.some(c=>c.windows?.length);
    for(const y of [15,38.5,62]){
      layers.push(`<path class="score-grid" d="M${plotLeft} ${y}H${plotRight}"/>`);
    }
    for(const r of signal.ranges||[]){
      if(r.end<=lo||r.start>=hi)continue;
      const a=X(Math.max(lo,r.start)),b=X(Math.min(hi,r.end)),y=Y(r.max);
      layers.push(`<rect class="score-band" x="${a}" y="${y}" width="${Math.max(1,b-a)}" height="${Math.max(2,Y(r.min)-y)}" rx="2"/>`);
    }
    for(const run of signal.runs||[]){
      const bins=new Map();
      for(const p of run){
        if(p.t<lo||p.t>hi)continue;
        const k=Math.floor(X(p.t));
        const bucket=bins.get(k)||{first:p,min:p,max:p,last:p};bucket.last=p;
        if(p.value<bucket.min.value)bucket.min=p;
        if(p.value>bucket.max.value)bucket.max=p;
        bins.set(k,bucket);
      }
      const points=[...bins.values()].flatMap(b=>[...new Set([b.first,b.min,b.max,b.last])].sort((a,b)=>a.t-b.t));
      const xy=points.map(p=>X(p.t).toFixed(1)+","+Y(p.value).toFixed(1)).join(" ");
      if(points.length>1){
        layers.push(`<polygon class="score-area" points="${X(points[0].t)},62 ${xy} ${X(points.at(-1).t)},62"/><polyline class="score-line" points="${xy}"/>`);
      }else if(points.length)layers.push(`<circle class="score-single" cx="${X(points[0].t)}" cy="${Y(points[0].value)}" r="2"/>`);
    }
    cards.forEach((card,i)=>{
      const peaks=card.points.filter(p=>Number.isFinite(p.t)&&p.t>=lo&&p.t<=hi);
      const mark=(x,y)=>`<rect class="score-label-bg" x="${x-10}" y="${Math.max(0,y-22)}" width="20" height="15" rx="5"/><text x="${x}" y="${Math.max(0,y-22)+11}" text-anchor="middle">${num(i+1)}</text>`;
      // One declared window can cover several sentences. Never draw overlapping
      // numbered peaks that imply different readings for those sentences.
      if (!peaks.length && card.windows?.length && !data.pressure?.originalImage) return;
      layers.push(`<g ${markerAttrs(card,i)}>`);
      if(!peaks.length){
        for(const w of card.windows){
          const a=X(Math.max(lo,w.start)),b=X(Math.min(hi,w.end)),y=Y(w.max);
          if(b>a)layers.push(`${hitZone((a+b)/2)}<path class="score-bracket" d="M${a+1} ${y+4}v-4H${b-1}v4"/>${mark((a+b)/2,y)}`);
        }
      }
      peaks.forEach((p,j)=>{
        const x=X(p.t),y=Y(p.value);
        layers.push(hitZone(x)+`<circle cx="${x}" cy="${y}" r="3"/>`+(j===0?mark(x,y):""));
      });
      layers.push("</g>");
    });
    layers.push(`<line class="brief-cursor" data-brief-cursor x1="${plotLeft}" x2="${plotLeft}" y1="2" y2="63" opacity="0"/>`);
    return `<section class="score-panel"><div class="score-label"><h3>${coarse?"时段压力范围":"压力轨迹"}</h3><span>${score(signal.low)}–${score(signal.high)} ${esc(signal.unit)}</span></div>
      <div class="brief-plot"><svg viewBox="0 0 400 65" role="group" aria-label="${coarse?'压力读数覆盖时段，见下方原话':'压力曲线，点编号回听原话'}" preserveAspectRatio="none">${layers.join("")}</svg></div>
      <div class="brief-axis"><span>${coarse?stamp(data,lo):position(0)}</span><span>${coarse?"按时段查看下方原话":"点编号回听原话"}</span><span>${coarse?stamp(data,hi):elapsed(hi-lo)}</span></div></section>`;
  }
  function waveform(values) {
    if(!Array.isArray(values)||!values.length)return "";
    const bars=values.map((p,i)=>{
      const h=Math.max(1,Math.min(25,Number(p)*.25));
      return `M${i*3+1} ${(14-h/2).toFixed(1)}v${h.toFixed(1)}`;
    }).join("");
    return `<svg class="record-wave" viewBox="0 0 ${values.length*3} 28" preserveAspectRatio="none" aria-hidden="true"><path d="${bars}"/></svg>`;
  }
  const envelopeCache=new WeakMap();
  async function readLocalEnvelope(data) {
    const url=data.audioUrl;
    if(!url || !/^(blob:|data:audio\/)/.test(url))return null;
    const maxBytes=12*1024*1024;
    if(url.startsWith("data:") && url.length>maxBytes*1.4)return null;
    const blob=await (await fetch(url)).blob();
    if(blob.size>maxBytes || data.duration>900)return null;
    const decoder=new OfflineAudioContext(1,1,12000);
    const buffer=await decoder.decodeAudioData(await blob.arrayBuffer());
    const pcm=buffer.getChannelData(0),levels=[];
    for(let i=0;i<112;i++){
      const start=Math.floor(i*pcm.length/112),end=Math.floor((i+1)*pcm.length/112);
      const step=Math.max(1,Math.floor((end-start)/1600));
      let total=0,count=0;
      for(let n=start;n<end;n+=step){total+=pcm[n]*pcm[n];count++;}
      levels.push(Math.sqrt(total/Math.max(1,count)));
    }
    const peak=Math.max(...levels,1e-6);
    return levels.map(n=>100*n/peak);
  }
  async function fillTracks(state){
    const tracks=state.host.querySelectorAll(".record-track:not(.has-wave)");
    if(!tracks.length || !state.data.audioUrl)return;
    if(!envelopeCache.has(state.data)){
      envelopeCache.set(state.data,readLocalEnvelope(state.data).catch(()=>null));
    }
    const values=await envelopeCache.get(state.data);
    if(!values||live!==state)return;
    for(const track of tracks){
      if(!track.isConnected)continue;
      const sheet=track.closest(".brief-sheet"),length=state.data.duration;
      const begin=Math.floor(Number(sheet.dataset.recordStart)/length*values.length);
      const end=Math.ceil(Number(sheet.dataset.recordEnd)/length*values.length);
      const selected=values.slice(begin,end);
      if(!selected.length)continue;
      track.insertAdjacentHTML("afterbegin",waveform(selected));track.classList.add("has-wave");
    }
  }
  function deck(data,g,wholeIndex,mediaCount) {
    const whole=wholeIndex!==null;
    const title=whole?"整段原声":"原声节选";
    const seconds=elapsed(g.end-g.start);
    const glyph=whole?`<button class="brief-whole" data-brief-play="${wholeIndex}" aria-pressed="false" aria-label="听整段录音">${icon("play")}</button>`:"";
    const image=data.audioWaveImage;
    const wave=image?`<img class="record-wave" src="${esc(image)}" alt="由本段录音解码生成的振幅波形" draggable="false">`:waveform(data.audioEnvelope);
    const track=whole?`<div class="record-track ${wave?"has-wave":""}">
      ${wave}
      <input type="range" data-brief-seek aria-label="整段录音播放位置" min="0" max="${g.end-g.start}" step="0.1" value="0" aria-valuetext="0 秒">
    </div>`:"";
    return `<div class="record-deck">
      <div class="record-art" aria-hidden="true"></div>
      <div class="record-transport"><div class="record-transport-head"><div><h3>${title}</h3><p>${whole?`<span data-brief-clock>0:00</span><span class="record-slash"> / </span>${seconds}`:`${mediaCount} 段可回听`}</p></div>${glyph}</div>${track}</div>
    </div>`;
  }
  function pointInfo(c,data,group) {
    const points=(c.points||[]).map(p=>{
      const t=p.precisionSeconds>=60?stamp(data,p.t).slice(0,5):position(p.t-group.start);
      return `${t} · ${score(p.value)} ${p.unit||"分"}`;
    });
    const windows=(c.windows||[]).map(w=>Number.isFinite(w.peakValue)&&Number.isFinite(w.centerTime)
      ?`${w.displayTime||stamp(data,w.centerTime).slice(0,5)} 左右 · 约 ${score(w.peakValue)} ${w.unit||"分"}`
      :`${stamp(data,w.start)}–${stamp(data,w.end)} · ${w.min===w.max?score(w.min):"约 "+score(w.min)+"–"+score(w.max)} ${w.unit||"分"}`);
    return [...points,...windows].join(" / ");
  }
  function timeMeta(data,group,c){
    if(c.matched==="range")return "同窗原声 "+stamp(data,c.start);
    if(c.matched==="minute")return "同分钟原声 "+stamp(data,c.start).slice(0,5);
    return c.speaker && !/未知|待确认|待核/.test(c.speaker)?String(c.speaker):"原声";
  }
  function renderGroup(state,g,ix,multiple) {
    const data=state.data, all=g.cards||[],cards=(g.primaryCards||all).filter(c=>c.quote);
    const shown=new Set(cards);
    const extra=all.filter(c=>c.quote&&!shown.has(c)&&!cards.some(p=>p.id===c.id));
    const coarse=cards.some(c=>c.matched==="range"||c.windows?.length);
    const groupName=g.title||data.title;
    const row=(c,i)=>{
      const path=state.registry.push({card:c,window:MemoryBrief.playWindow(c)})-1;
      const meta=pointInfo(c,data,g);
      const speaker=timeMeta(data,g,c);
      const status=c.matched==="ambiguous"?" · 同时有其他发言":c.matched==="minute"?" · 仅精确到分钟":"";
      const caption=c.quote.trim();
      return `<li class="brief-row" data-evidence="${esc(c.segmentId||c.id)}"><span class="brief-rank" aria-hidden="true">${num(i+1)}</span><div class="brief-row-body"><div class="brief-at"><span>${esc(meta||stamp(data,c.start))}</span><span class="brief-sep">/</span><span>${esc(speaker+status)}</span></div><p class="brief-quote">${esc(caption)}</p></div>${state.registry[path].window?`<button type="button" class="brief-play" data-brief-play="${path}" aria-label="回听第 ${i+1} 句" aria-pressed="false">${icon("play")}</button>`:'<span class="brief-silent">无原声</span>'}</li>`;
    };
    const summary=String(g.summary||"当前记录还没有能与压力数据对齐的原句。");
    const kind=g.summaryKind==="curated"?(data.synthetic?"示例摘要":"已核对摘要"):g.summaryKind==="unavailable"?"":"原句摘编";
    const photo=data.pressure?.originalImage?photographedChart(data,g,cards):"";
    const chartHtml=photo||chart(data,g,cards,state.signal);
    const groupTitle=multiple?`<h2 class="brief-group-title">${esc(groupName)}</h2>`:"";
    const whole=data.audioUrl && g.end>g.start ? {url:data.audioUrl,start:g.start,end:g.end}:null;
    const wholeIndex=whole?state.registry.push({window:whole})-1:null;
    const mediaCount=all.filter(c=>c.playable).length;
    const hasConfirmedPeak=cards.some(c=>c.points.some(p=>p.kind==="peak" && p.precisionSeconds<60));
    const sectionTitle=coarse?"高值时段原话":hasConfirmedPeak?"高点原话":"读数对应的原话";
    const note=coarse?'<p class="brief-caution">读数覆盖整个时段。以下按原话内容选句，同一窗口内的句子共用一个读数。</p>':"";
    const firstRows=cards.map(row).join("");
    const additional=extra.length?`<details class="brief-extra">
      <summary>其他关联片段 · ${extra.length}</summary>
      <ol class="brief-rows">${extra.map((c,i)=>row(c,i+cards.length)).join("")}</ol>
    </details>`:"";
    return `<article class="brief-sheet" data-record-start="${g.start}" data-record-end="${g.end}">${groupTitle}
      <div class="brief-media">${deck(data,g,wholeIndex,mediaCount)}${chartHtml}</div>
      <div class="brief-copy"><div class="brief-copy-label"><h2>录音摘要</h2><span>${esc(kind)}</span></div>
        <p class="brief-summary-text">${esc(summary)}</p>
      </div>
      <div class="brief-evidence">
        <div class="brief-section-title"><h2>${sectionTitle}</h2><span>${cards.length} 句</span></div>
        ${note}<ol class="brief-rows">${firstRows}</ol>${additional}
      </div>
    </article>`;
  }
  function mount(host,{data,day,onData}){
    unmount();const state=live={host,data,day,threshold:prefs.get(data)?.get(day),registry:[],resume:new WeakMap(),audio:null,button:null,timer:0};
    host.setAttribute("data-brief-screen","");
    host.innerHTML='<div class="brief-reading"></div><details class="brief-advanced"><summary><span>'+icon("adjust")+'完整压力曲线与数据</span>'+icon("down")+'</summary><div class="brief-explorer"></div></details><div role="status" class="brief-status"></div>';
    const reader=host.querySelector(".brief-reading"),details=host.querySelector(".brief-advanced");
    function draw(){
      halt();state.registry=[];
      const settings=Number.isFinite(state.threshold)?{threshold:state.threshold}:{};
      state.signal=MemoryPressure.analyze(data,{date:day,...settings});
      const report=MemoryBrief.build(data,day,settings);
      const groups=(report.groups||[]).filter(g=>(g.primaryCards||g.cards||[]).some(c=>c.quote));
      const ordered=[...groups].sort((a,b)=>Number(b.id===report.preferredGroupId)-Number(a.id===report.preferredGroupId)||a.start-b.start);
      const unmatched=report.unmatched||[];
      let msg="";
      if(!state.signal.points.length && !state.signal.ranges.length) {
        msg='<section class="brief-empty"><h2>没有同期压力读数</h2><p>压力需要独立 CSV。心率仅用来找时段，活动均值只能提供背景。</p><button class="secondary" data-go="timeline">按录音回听</button></section>';
      }else if(!ordered.length) {
        const noText=!data.segments?.some(s=>!s.untranscribed && s.text?.trim());
        msg=`<section class="brief-empty"><h2>${noText?"未提供字幕":"暂时没有能配上原话的高点"}</h2><p>${noText?"按读数附近的录音回听，补字幕后可定位原话。":"可按时间回听，或在完整曲线中核对时间与阈值。"}</p><button class="secondary" data-go="timeline">按录音回听</button></section>`;
      }
      const unlinked=unmatched.filter(s=>s.matched!=="ambiguous");
      const unmatchedInfo=unlinked.length?`<aside class="brief-unlinked brief-sheet" data-record-start="0" data-record-end="${data.duration}"><h3>未配到字幕的读数</h3><ul>${unlinked.map(item=>{
        const p=item.points?.[0]||item, w=item.windows?.[0];
        const when=w?stamp(data,w.start)+"–"+stamp(data,w.end):stamp(data,p.t);
        const label=when+" · "+score(w?.max??p.value)+" "+(p.unit||state.signal.unit);
        const path=item.audio?state.registry.push({card:item,window:item.audio})-1:null;
        return `<li>${esc(label)}${path==null?"":`<button class="brief-play" type="button" data-brief-play="${path}" aria-label="回听 ${esc(when)} 附近的录音" aria-pressed="false">${icon("play")}</button>`}</li>`;
      }).join("")}</ul></aside>`:"";
      reader.innerHTML=ordered.map((g,i)=>renderGroup(state,g,i,ordered.length>1)).join("")+msg+unmatchedInfo;
      fillTracks(state);
      if(!ordered.length && !unlinked.length && (state.signal.points.length || state.signal.ranges.length))details.open=true;
    }
    details.ontoggle=()=>{
      if(live!==state)return;
      if(details.open){halt();MemoryPressureView.mount(host.querySelector(".brief-explorer"),{data,day,onData,onThreshold(value){state.threshold=value;if(!prefs.has(data))prefs.set(data,new Map());prefs.get(data).set(day,value);draw();}});}
      else MemoryPressureView.unmount();
    };
    function hear(marker) {
      const rows=marker.closest(".brief-sheet").querySelectorAll(".brief-evidence > .brief-rows > .brief-row");
      const button=rows[Number(marker.dataset.briefHear)]?.querySelector("[data-brief-play]");
      if(!button)return;
      if(state.button!==button)state.resume.delete(button);
      sound(button,state.registry[Number(button.dataset.briefPlay)]?.window);
    }
    host.onkeydown=e=>{
      const marker=e.target.closest("[data-brief-hear]");
      if(marker && (e.key==="Enter"||e.key===" ")){e.preventDefault();if(!e.repeat)hear(marker);}
    };
    host.onclick=e=>{
      const marker=e.target.closest("[data-brief-hear]");
      if(marker){hear(marker);return;}
      if(e.target.closest("[data-device-image]")){
        const dialog=document.createElement("dialog");
        dialog.className="source-image-dialog";
        dialog.setAttribute("aria-label","WHOOP 压力原图");
        const observed=data.pressure.screenReadout;
        const reading=observed?.voiceCovered===false
          ?`设备屏显 ${esc(observed.displayTime)} 为 ${score(observed.value)} 分，该时刻缺少同期录音。`:"";
        const matching=data.pressure.ranges?.some(w=>Number.isFinite(w.screenX))
          ?"每个高点选取约前后 90 秒内的一句原话。":"原话按图中估读的半小时时段配对。";
        dialog.innerHTML=`<header><strong>WHOOP 压力原图</strong><button type="button" aria-label="关闭原图">关闭</button></header>
          <img src="${esc(data.pressure.originalImage)}" alt="保留时间轴、分值轴的设备截图">
          <p>首页按录音时间裁取原图。横向每像素约 90 秒。${matching}${reading}</p>`;
        document.body.append(dialog);
        dialog.querySelector("button").onclick=()=>dialog.close();
        dialog.onclose=()=>dialog.remove();dialog.showModal();
        return;
      }
      const target=e.target.closest("[data-brief-play]");
      if(target)sound(target,state.registry[Number(target.dataset.briefPlay)]?.window);
    };
    function seek(e,commit){
      const track=e.target.closest("[data-brief-seek]");
      if(!track)return;
      const sheet=track.closest(".brief-sheet"),whole=sheet.querySelector(".brief-whole");
      const offset=Number(track.value),value=Number(sheet.dataset.recordStart)+offset;
      if(state.button && state.button!==whole){halt();track.value=offset;}
      state.resume.set(whole,value);
      state.dragTrack=commit?null:track;
      if(state.audio && state.button===whole && state.audio.readyState>=1)state.audio.currentTime=value;
      setProgress(sheet,value,true);
      track.parentNode.style.setProperty("--play-position",(100*Number(track.value)/Number(track.max))+"%");
    }
    host.oninput=e=>seek(e,false);
    host.onchange=e=>seek(e,true);
    draw();
  }
  root.MemoryBriefView={mount,unmount,navIcon:icon,pause:()=>halt(true)};
})(globalThis);
