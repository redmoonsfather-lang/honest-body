(function (root) {
  "use strict";
  const P=root.MemoryPressure;
  const stored=new WeakMap();
  let current=null;
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const nf=n=>Number.isFinite(n)?Number(n.toFixed(2)).toString():"—";
  const seconds=n=>n>=60&&n%60===0?nf(n/60)+" 分钟":nf(n)+" 秒";
  function clock(data,t,precision=0) {
    const ms=data.startMs+t*1000;
    const d=new Date(ms+8*3600000);
    const base=d.toISOString().slice(11,precision>=60?16:19);
    const milli=d.getUTCMilliseconds();
    return precision>=1 || !milli ? base : base+"."+String(milli).padStart(3,"0").replace(/0+$/,"");
  }
  const typename=item=>item.kind==="range"?"截图估读范围":item.kind==="peak"?(item.plateauEnd>item.plateauStart?"平台高点":"局部高点"):(item.source||"").includes("屏显")?"屏显读数":"单次读数";
  function stamp(data,item){
    if(item.kind==="range")return clock(data,item.start,60)+"–"+clock(data,item.end,60);
    return clock(data,item.t,item.precisionSeconds || 0);
  }
  const measure=(item,unit)=>(item.kind==="range"?nf(item.min)+"–"+nf(item.max):nf(item.value))+" "+unit;
  function stop(){
    if(!current)return;
    current.playToken++;
    clearTimeout(current.timer);
    if(current.audio){current.audio.pause();current.audio.removeAttribute("src");current.audio.load();current.audio=null;}
    current.slot?.querySelectorAll("[data-pv-play]").forEach(b=>b.classList.remove("p-playing"));
  }
  function unmount(){stop();if(current){current.slot.onclick=null;current.slot.onkeydown=null;current.slot.onchange=null;}current=null;}
  function stateAt(data,day){
    let all=stored.get(data);if(!all){all={days:new Map(),loaded:null};stored.set(data,all);}
    if(!all.days.has(day))all.days.set(day,{threshold:null,item:null,segment:null,wide:false,limit:30,rowStart:0});
    return {all,local:all.days.get(day)};
  }
  function selected(state){
    return state.analysis.items.find(i=>i.key===state.local.item) || null;
  }
  function initial(state){
    const a=state.analysis;
    const choose=(i)=>P.match(state.data,i).rows.some(r=>r.source && !r.segment.untranscribed);
    const ranges=a.ranges.filter(choose).sort((x,y)=>y.max-x.max||y.min-x.min||x.start-y.start);
    return ranges[0] || a.items.find(choose) || a.items[0] || null;
  }
  function textFor(item,data,a) {
    if(item.kind==="range") return "上下界是这段时间里可见曲线的估读范围。落在同一窗口的原话可供回听，每句话的具体压力值未知。";
    if(item.kind==="point")return item.precisionSeconds>=60
      ?"源记录的时间精确到分钟。这里只有一次压力读数，缺少前后采样以判断局部高点。"
      :"这次读数有时间戳。相邻可用采样不足以判定这里是局部高点。";
    const plateau=item.plateauEnd>item.plateauStart?"这段平台从 "+clock(data,item.plateauStart)+" 到 "+clock(data,item.plateauEnd)+"，按一个高点计。":"";
    return "与两侧可见低值相比，突出幅度约 "+nf(item.relief)+" "+a.unit+"。"+plateau;
  }
  function graph(state,item) {
    const {data,analysis:a}=state;
    if(!a.points.length&&!a.ranges.length)return "";
    const allTimes=[...a.points.map(p=>p.t),...a.ranges.flatMap(r=>[r.start,r.end])];
    let lo=Infinity,hi=-Infinity;
    for(const t of allTimes){lo=Math.min(lo,t);hi=Math.max(hi,t);}
    const localView=item?.kind==="peak"&&!state.local.wide;
    const focused=item?.kind==="peak"?P.match(data,item).rows[0]?.segment:null;
    if(localView){const pair=focused;
      const width=Math.max((a.cadence || 1)*8,.75);
      lo=Math.max(a.lo,Math.min(pair?.start??item.t,item.t-width)-width*.25);
      hi=Math.min(a.hi,Math.max(pair?.end??item.t,item.t+width)+width*.25);
    }
    if(hi-lo<.01){lo=Math.max(a.lo,lo-60);hi=Math.min(a.hi,hi+60);if(hi<=lo)hi=lo+1;}
    const width=760,h=200,x0=36,x1=746,y0=18,y1=157;
    const X=t=>x0+(t-lo)/(hi-lo)*(x1-x0),Y=v=>y1-(v-a.low)/(a.high-a.low)*(y1-y0);
    let svg="";
    for(const value of [a.low,(a.low+a.high)/2,a.high]) {
      const y=Y(value);
      svg+='<line class="pv-grid" x1="'+x0+'" x2="'+x1+'" y1="'+y+'" y2="'+y+'"/><text class="pv-axis" x="'+(x0-6)+'" y="'+(y+4)+'" text-anchor="end">'+esc(nf(value))+'</text>';
    }
    const step=hi-lo>3600?60:hi-lo>=60?1:0;
    for(const [t,anchor] of [[lo,"start"],[(lo+hi)/2,"middle"],[hi,"end"]]){
      svg+='<text class="pv-axis" x="'+X(t)+'" y="'+(y1+24)+'" text-anchor="'+anchor+'">'+clock(data,t,step)+'</text>';
    }
    function interactive(k,desc,shape){
      return '<g tabindex="0" role="button" class="pv-mark '+(k===state.local.item?"pv-active":"")+'" aria-pressed="'+(k===state.local.item)+'" aria-label="'+esc(desc)+'" data-pv-item="'+esc(k)+'"><title>'+esc(desc)+'</title>'+shape+'</g>';
    }
    for(const r of a.ranges){
      if(r.end<=lo||r.start>=hi)continue;
      const left=X(Math.max(lo,r.start)),right=X(Math.min(hi,r.end)),top=Y(r.max),bottom=Y(r.min);
      svg+=interactive(r.key,stamp(data,r)+" "+measure(r,a.unit)+"估读范围",'<rect class="pv-range" x="'+(left+1)+'" y="'+top+'" width="'+Math.max(1,right-left-2)+'" height="'+Math.max(2,bottom-top)+'"/><line class="pv-cap" x1="'+(left+1)+'" x2="'+(right-1)+'" y1="'+top+'" y2="'+top+'"/>');
    }
    for(const run of a.runs){
      const visible=run.filter(p=>p.t>=lo&&p.t<=hi);
      // Preserve each pixel column's extrema; photo-read ranges are drawn separately.
      const compact=[];let col=null,group=[];
      function push(){if(!group.length)return;let min=group[0],max=group[0];for(const p of group){if(p.value<min.value)min=p;if(p.value>max.value)max=p;}
        compact.push(...[...new Set([group[0],min,max,group.at(-1)])].sort((x,y)=>x.t-y.t));group=[];}
      for(const p of visible){const c=Math.floor(X(p.t));if(col!==null&&col!==c)push();col=c;group.push(p);}push();
      if(compact.length>1)svg+='<polyline class="pv-trace" points="'+compact.map(p=>X(p.t).toFixed(2)+","+Y(p.value).toFixed(2)).join(" ")+'"/>';
      if(compact.length<=100)for(const p of compact)svg+='<circle class="pv-dot" cx="'+X(p.t)+'" cy="'+Y(p.value)+'" r="2"/>';
    }
    if(a.runs.some(run=>run.length>=3))svg+='<line class="pv-threshold" x1="'+x0+'" x2="'+x1+'" y1="'+Y(a.threshold)+'" y2="'+Y(a.threshold)+'"/>';
    for(const m of a.items.filter(i=>i.kind!=="range" && i.t>=lo && i.t<=hi)){
      const x=X(m.t),y=Y(m.value),r=m.key===state.local.item?7:5;
      svg+=interactive(m.key,typename(m)+" "+stamp(data,m)+" "+measure(m,a.unit),'<circle class="pv-target" cx="'+x+'" cy="'+y+'" r="13"/><circle class="pv-'+(m.kind==="peak"?"peak":"reading")+'" cx="'+x+'" cy="'+y+'" r="'+r+'"/>');
    }
    const inSegment=focused?a.peaks.filter(p=>p.t>=focused.start&&p.t<focused.end):[];
    const chartCount=localView && focused?'本段 '+inSegment.length+' 个高点':localView?'所选高点附近':'本场压力记录';
    return '<section class="pv-chart"><div class="pv-chart-title"><strong>'+chartCount+'</strong><span>'+esc(a.low+"–"+a.high+" "+a.unit)+'</span>'
      +(item?.kind==="peak"?'<button type="button" class="tiny" data-pv-action="zoom">'+(localView?"查看全程":"放大所选段")+'</button>':'')+'</div><svg viewBox="0 0 '+width+' '+h+'" aria-label="压力读数和可选择的高点、估读范围" role="group">'+svg+'</svg></section>';
  }
  function quoteCard(state,item) {
    if(!item)return "";
    const {data,analysis:a,local}=state,pair=P.match(data,item);
    const selectedRow=pair.rows.find(r=>r.segment.id===local.segment) || pair.rows.find(r=>r.source&&!r.segment.untranscribed) || pair.rows[0];
    const s=selectedRow?.segment;
    const sorted=(data.segments||[]).slice().sort((a,b)=>a.start-b.start);
    const pos=s?sorted.findIndex(o=>o.id===s.id):-1;
    function neighboring(n,prefix){
      if(!n)return "";
      return '<p><small>'+prefix+' · '+clock(data,n.start,1)+'</small><br>'+esc(n.untranscribed?"该段待转写":n.text)+'</p>';
    }
    let context="";
    if(pos>=0 && (sorted[pos-1]||sorted[pos+1]))context='<details class="pv-context"><summary>前后字幕</summary>'+neighboring(sorted[pos-1],"上一段")+neighboring(sorted[pos+1],"下一段")+'</details>';
    const select=pair.rows.length>1?'<label class="pv-select">同窗段落（'+pair.rows.length+'）<select data-pv-select>'+pair.rows.map(r=>'<option value="'+esc(r.segment.id)+'" '+(s?.id===r.segment.id?"selected":"")+'>'+esc(clock(data,r.segment.start,1)+" · "+r.segment.text.slice(0,32))+'</option>').join("")+'</select></label>':"";
    const source=selectedRow?.source || pair.raw;
    const fromPeak=item.kind==="peak" && P.windowFor(source,s,item,"point");
    const full=P.windowFor(source,s,item,"segment");
    const audibleContext=s && P.windowFor(source,s,item,"context");
    const extra=audibleContext && full && audibleContext.end-audibleContext.start>full.end-full.start+.7;
    const zooms=item.kind==="range"?(data.pressure?.zoomWindows || []).filter(z=>z.start>=item.start && z.end<=item.end && Number.isFinite(z.min) && Number.isFinite(z.max)):[];
    const closer=zooms.map(z=>'<p class="pv-note">'+esc(clock(data,z.start,60)+"–"+clock(data,z.end,60)+" 的截图子窗估读为 "+nf(z.min)+"–"+nf(z.max)+" "+a.unit+"。")+'</p>').join("");
    const lead=pair.isRange?"同一时窗的原话":pair.coarse?"同一分钟的记录":"该时刻的原话";
    const segmentPeaks=item.kind==="peak" && s?a.peaks.filter(p=>p.t>=s.start&&p.t<s.end):[];
    const relative=segmentPeaks.length?'<p class="pv-offset">本段第 '+(1+segmentPeaks.findIndex(p=>p.key===item.key))+' / '+segmentPeaks.length+' 个高点 · 段落开始后 <strong>'+nf(item.t-s.start)+' 秒</strong></p>':"";
    return '<section class="pv-detail"><div class="pv-selected"><span>'+esc(typename(item))+'</span><strong>'+esc(measure(item,a.unit))+'</strong><time>'+esc(stamp(data,item))+'</time></div>'+relative
      +'<p class="pv-note">'+esc((item.source||a.source)+" · "+textFor(item,data,a))+'</p>'+closer+'<h3>'+lead+'</h3>'+select
      +(s?'<blockquote>'+esc(s.untranscribed?"暂无已核对的逐句字幕":s.text)+'</blockquote><p class="pv-note">'+esc(clock(data,s.start)+"–"+clock(data,s.end)+" · "+(s.speaker||"说话人未标注"))+'</p>'
        :'<p class="pv-noquote">'+(pair.raw?"这里有同期录音，未找到覆盖该时刻的字幕。":"这段时间没有可配对的录音或字幕。")+'</p>')
      +(s&&!source?'<p class="pv-note">有字幕，未提供可回听的音频。</p>':'')
      +context+'<div class="pv-buttons">'
      +(fromPeak?'<button class="primary" data-pv-play="point">▶ 从高点回听</button>':'')
      +(full?'<button class="'+(fromPeak?"secondary":"primary")+'" data-pv-play="segment">▶ '+(s?"听这段原声":"回听这段音频")+'</button>':'')
      +(extra?'<button class="secondary" data-pv-play="context">▶ 听前后原声</button>':'')
      +'</div><div class="pv-live" aria-live="polite"></div></section>';
  }
  function form() {
    return '<details class="pv-import"><summary>加入本地压力 CSV</summary><p>时间与压力分数使用 <code>timestamp,stress</code>，如 <code>2026-12-05T14:00:02+08:00,2.3</code>。默认量程 0–3 分；其他设备可在文件中提供 <code>scale_min,scale_max,unit,source</code>。按录音起点计时可用 <code>elapsed_seconds</code>。</p><input type="file" data-pv-file accept=".csv,.tsv,text/csv" aria-label="选择压力 CSV"><p class="pv-import-status" role="status"></p></details>';
  }
  function render(state) {
    const {data,local}=state;
    state.analysis=P.analyze(data,{date:state.day,threshold:local.threshold??undefined});
    const a=state.analysis;
    let item=selected(state);
    if(!item){item=initial(state);local.item=item?.key||null;local.segment=null;}
    const any=a.points.length||a.ranges.length;
    const stats=a.stats?'<p class="pv-note">CSV '+a.stats.rows+' 行，录音时段外 '+a.stats.outside+' 行，原始缺测或低质量 '+a.stats.invalid+' 行。</p>':"";
    if(!any){
      state.slot.innerHTML='<section class="pv-empty paper"><h2>这场记录还没有可用的压力读数</h2><p>需要同一时段带时间的压力分数。已有心率和录音可以继续在时间线回看。</p>'+(a.invalid?'<p class="pv-note">有 '+a.invalid+' 个缺测或冲突时刻。</p>':'')+stats+form()+'</section>';return;
    }
    const total=a.items.length,rows=a.items.slice(local.rowStart,local.rowStart+local.limit);
    const synth=a.synthetic?'<p class="pv-note">合成示例间隔 0.25 秒，用于演示一段原声里的多个高点。实际设备按其原始导出精度显示。</p>'
      :data.synthetic?'<p class="pv-note">本地压力文件正与合成录音作时间演示，不能据此推断同一次真实事件。</p>':"";
    const thresholds=a.runs.some(r=>r.length>=3)?'<label class="pv-threshold-ui">高点阈值 <strong>'+nf(a.threshold)+' '+esc(a.unit)+'</strong><input aria-label="高点阈值" type="range" min="'+a.low+'" max="'+a.high+'" step="'+((a.high-a.low)/60)+'" value="'+a.threshold+'" data-pv-threshold></label>':"";
    const items=rows.map(m=>'<button type="button" class="pv-row '+(m.key===local.item?"is-current":"")+'" data-pv-item="'+esc(m.key)+'" aria-pressed="'+(m.key===local.item)+'"><span><time>'+esc(stamp(data,m))+'</time><small>'+esc(typename(m))+'</small></span><b>'+esc(measure(m,a.unit))+'</b></button>').join("");
    const pages=total>local.limit?'<div class="pv-buttons"><button data-pv-action="prev" '+(local.rowStart===0?"disabled":"")+'>上一页</button><span>'+Math.floor(local.rowStart/local.limit+1)+' / '+Math.ceil(total/local.limit)+'</span><button data-pv-action="next" '+(local.rowStart+local.limit>=total?"disabled":"")+'>下一页</button></div>':"";
    state.slot.innerHTML='<div class="pv-shell"><section class="paper pv-main"><div class="pv-header"><div><h2>压力与原声</h2><p class="pv-source">'+esc(a.source)+' · '+esc(a.low+"–"+a.high+" "+a.unit)+'</p></div>'
      +'<span class="pv-count">全场 '+a.peaks.length+' 个局部高点</span></div>'+graph(state,item)
      +(a.ranges.length?'<p class="pv-note">色块为半小时等原始时窗的曲线范围估读。独立圆点为原始时刻读数。时窗内没有逐秒测量值。</p>':'')
      +synth+thresholds+'<div class="pv-list">'+items+'</div>'+pages
      +(!total?'<p class="pv-noquote">当前阈值下没有双侧均有采样支持的局部高点。</p>':'')
      +'<details class="pv-rules"><summary>识别规则与数据覆盖</summary><p>'+a.points.length+' 个有效时刻，'+a.ranges.length+' 个区间，'+a.invalid+' 个缺测或冲突时刻。有效序列 '+a.runs.length+' 段。'
      +(a.points.length>=3?' 相邻样点间隔超过 '+seconds(a.gap)+' 时断开曲线。高点须达到阈值、双侧各有至少 '+nf(a.prominence)+' '+esc(a.unit)+' 的下降，且有相邻升高样点支持；平顶只计一次。':' 零散读数保留其原始精度。')
      +' 时间重合供回听定位，原话与分数的因果关系须另行核实。</p></details>'+stats+form()+'</section>'
      +'<aside class="paper pv-side">'+(item?quoteCard(state,item):'<h3>选择一次读数</h3><p class="pv-note">有可选高点或时窗时，可核对同段录音。</p>')+'</aside></div>';
  }
  function play(state,mode){
    const item=selected(state);
    if(!item)return;
    const pair=P.match(state.data,item);
    const chosen=pair.rows.find(r=>r.segment.id===state.local.segment) || pair.rows.find(r=>r.source&&!r.segment.untranscribed) || pair.rows[0];
    const clip=P.windowFor(chosen?.source||pair.raw,chosen?.segment,item,mode);
    if(!clip)return;
    const same=state.audio && state.playing===mode;
    stop();
    const text=state.slot.querySelector(".pv-live");
    if(same){text.textContent="已停止。";return;}
    const token=state.playToken;
    const audio=state.audio=new Audio();state.playing=mode;
    const active=()=>current===state&&state.playToken===token;
    function finish(msg){if(!active())return;stop();if(text)text.textContent=msg;}
    audio.addEventListener("error",()=>finish("无法读取对应的音频文件。"));
    audio.addEventListener("ended",()=>finish("已到片段末尾。"));
    audio.addEventListener("timeupdate",()=>{if(active()&&audio.currentTime>=clip.end)finish("已到片段末尾。");});
    audio.addEventListener("loadedmetadata",async()=>{
      if(!active())return;
      if(!Number.isFinite(audio.duration)||audio.duration<=clip.start){finish("原声未覆盖所选高点。");return;}
      audio.currentTime=clip.start;
      try{await audio.play();if(!active())return;
        state.slot.querySelector('[data-pv-play="'+mode+'"]')?.classList.add("p-playing");
        text.textContent="正在回听 "+clock(state.data,clip.absoluteStart)+" 起的原声，再次点击可停止。";
        const tick=()=>{if(!active())return;if(audio.currentTime>=clip.end-.025){finish("已到片段末尾。");return;}state.timer=setTimeout(tick,40);};
        tick();
      }catch{finish("浏览器未能播放这段音频，请检查原文件。");}
    },{once:true});
    audio.preload="metadata";audio.src=clip.url;audio.load();
  }
  function mount(slot,{data,day,onSelect,onData,onThreshold}={}) {
    if(!slot||!data)return;
    unmount();
    const {all,local}=stateAt(data,day||data.date);
    const state=current={slot,data:all.loaded||data,original:data,all,day:day||data.date,local,onSelect,onData,playToken:0};
    function select(key){
      if(!state.analysis.items.some(i=>i.key===key))return;
      stop();local.item=key;local.segment=null;render(state);
      const s=P.match(state.data,selected(state)).rows[0]?.segment;
      if(s&&onSelect)onSelect(s.id);
      if(matchMedia("(max-width:680px)").matches)requestAnimationFrame(()=>slot.querySelector(".pv-detail")?.scrollIntoView({block:"start"}));
    }
    slot.onclick=e=>{
      const item=e.target.closest("[data-pv-item]");
      if(item){select(item.dataset.pvItem);return;}
      const button=e.target.closest("button");
      if(!button)return;
      if(button.dataset.pvPlay){play(state,button.dataset.pvPlay);return;}
      if(button.dataset.pvAction){stop();
        if(button.dataset.pvAction==="zoom")local.wide=!local.wide;
        if(button.dataset.pvAction==="prev")local.rowStart=Math.max(0,local.rowStart-local.limit);
        if(button.dataset.pvAction==="next")local.rowStart+=local.limit;
        render(state);}
    };
    slot.onkeydown=e=>{
      if(e.target.matches("g[data-pv-item]")&&(e.key==="Enter"||e.key===" ")){
        e.preventDefault();select(e.target.dataset.pvItem);
      }
    };
    slot.onchange=async(e)=>{
      if(e.target.matches("[data-pv-select]")){stop();local.segment=e.target.value;render(state);if(onSelect)onSelect(local.segment);return;}
      if(e.target.matches("[data-pv-threshold]")){stop();local.threshold=Number(e.target.value);local.rowStart=0;render(state);onThreshold?.(local.threshold);slot.querySelector("[data-pv-threshold]")?.focus();return;}
      if(e.target.matches("[data-pv-file]")&&e.target.files[0]){
        const ref=e.target, msg=slot.querySelector(".pv-import-status");
        try {
          msg.textContent="正在本机读取…";
          const next=await P.importCsv(ref.files[0],state.data);
          if(current!==state)return;
          stop();state.all.loaded=state.data=next;local.threshold=null;local.item=null;local.rowStart=0;render(state);
          if(onData)onData(next);
        }catch(error){if(current===state)msg.textContent=error.message;}
      }
    };
    render(state);
  }
  root.MemoryPressureView={mount,unmount,pause:stop};
})(globalThis);
