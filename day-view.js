(function (host) {
  "use strict";
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[c]);
  const commitCue = /我(?:来|会|负责|要记得)|我来安排|交给我|我答应|待办|负责(?:人|联系|安排|整理|提交|跟进|完成)|需要(?:提交|整理|确认|完成)|请(?:在|于|把|提交|确认)|I(?:'ll| will)\b|action item\b/i;
  const decisionCue = /决定|定下|结论|最终|约定|确认|同意|改成|决定采用|agreed|decided/i;
  const cueDate = /(?:20\d{2}[年\-/]\d{1,2}[月\-/]\d{1,2}日?|(?:下|本|这)?(?:个?星期|周)[一二三四五六日天]|明天|后天|今天|下个月|月底|下周)(?:[前以之]*|[上中下晚早]午?)?(?:[零一二三四五六七八九十两\d]+[点时](?:[零一二三四五六七八九十两\d]+分?|半)?|\d{1,2}:\d{2})?(?:以前|之前|前)?/;
  const mounts = new WeakMap();
  const stamp = (s,x) => s.startMs + x*1000;
  function parts(s,x) {
    if (Number.isFinite(s.utcOffsetMinutes)) {
      const d = new Date(stamp(s,x) + s.utcOffsetMinutes*60000).toISOString();
      return {day:d.slice(0,10), time:d.slice(11,19)};
    }
    const d = new Date(stamp(s,x));
    const p = n => String(n).padStart(2,"0");
    return {day:[d.getFullYear(),p(d.getMonth()+1),p(d.getDate())].join("-"),
            time:[d.getHours(),d.getMinutes(),d.getSeconds()].map(p).join(":")};
  }
  function rowsFor(sessions, synthetic) {
    const rows = [];
    for (const s of sessions.filter(Boolean)) {
      if (Boolean(s.synthetic) !== synthetic || !Number.isFinite(s.startMs)) continue;
      for (const seg of s.segments || []) {
        if (!Number.isFinite(seg.start) || !Number.isFinite(seg.end) || seg.end <= seg.start) continue;
        const {day,time} = parts(s,seg.start);
        const key = JSON.stringify([s.id,seg.id]);
        rows.push({s,seg,day,time,key,at:stamp(s,seg.start)});
      }
    }
    return rows.sort((a,b)=>a.at-b.at || a.key.localeCompare(b.key));
  }
  function conversations(rows) {
    const groups = [];
    const latest = new Map();
    for (const row of rows) {
      if (!row.seg.text || row.seg.untranscribed) continue;
      let g = latest.get(row.s.id);
      if (!g || row.at-g.end>15*60000) {
        g={s:row.s,start:row,end:0,rows:[]};
        latest.set(row.s.id,g);
        groups.push(g);
      }
      g.end=Math.max(g.end,stamp(row.s,row.seg.end));
      g.rows.push(row);
    }
    return groups;
  }
  function extracts(groups) {
    return groups.map(g => g.rows.find(r => decisionCue.test(r.seg.text))
                        || g.rows.find(r => commitCue.test(r.seg.text)) || g.rows[0]);
  }
  function originalSpeaker(row) {
    const src = row.seg.speaker?.trim();
    if (!src || /^(?:原始转写[，, ]*)?(?:发言人|说话人)?(?:身份)?(?:未知|未标注|待确认|未核|未核实)$|^unknown(?: speaker)?$/i.test(src)) return "";
    return src;
  }
  function aliasKey(row) {
    const src = originalSpeaker(row);
    // A missing speaker has no grouping identity. Only rename that one utterance.
    return JSON.stringify([row.s.id,row.seg.sourceLabel || "",src ? "label" : "segment",src || row.seg.id]);
  }
  function mount(container, options) {
    mounts.get(container)?.();
    const {sessions, synthetic=false, onPlay, onDate} = options;
    let storage=options.storage;
    if(!storage) { try { storage=window.localStorage; } catch {} }
    const all = rowsFor(sessions, Boolean(synthetic));
    const prefix = "memory-timeline.day.v1." + (synthetic ? "demo" : "personal") + ".";
    let day = options.date || all[0]?.day || new Date().toISOString().slice(0,10);
    let mode=["text","tasks"].includes(options.mode)?options.mode:"review", query="", limit=50, groupLimit=6, edit=null, aliasEdit=null;
    let player=null, playEpoch=0, notice="";
    const read=(key, empty={})=>{
      try { return JSON.parse(storage.getItem(prefix+key)) || empty; } catch { return empty; }
    };
    function save(key, v) {
      try { storage.setItem(prefix+key, JSON.stringify(v)); return true; }
      catch { notice="浏览器未能保存，请检查本机存储空间或浏览器权限。"; return false; }
    }
    function textRow(row, aliases) {
      return aliases[aliasKey(row)] || row.seg.speaker || "发言人未知";
    }
    function hasAudio(row) { return Boolean(row && (row.seg.audioUrl || row.s.audioUrl)); }
    function current() { return all.filter(r=>r.day===day); }
    function lookup(key) { return all.find(r => r.key === key); }
    function stop() {
      playEpoch++;
      if(player) { player.pause(); player.removeAttribute("src"); player.load(); player=null; }
    }
    function play(row) {
      if (!hasAudio(row)) return;
      if (onPlay) { onPlay(row.s,row.seg); return; }
      stop();
      const id = playEpoch;
      const audio = player = new Audio();
      const base=row.seg.audioUrl ? (row.seg.audioStart ?? row.seg.start) : 0;
      audio.onloadedmetadata = async () => {
        if(id!==playEpoch) return;
        audio.currentTime=Math.max(0,row.seg.start-base);
        try { await audio.play(); } catch { if (id===playEpoch) { notice="无法播放此音频。"; render(); } }
      };
      audio.ontimeupdate = () => { if(audio.currentTime>=row.seg.end-base) audio.pause(); };
      audio.onerror=()=>{if(id===playEpoch){ notice="无法读取音频，请重新导入对应原声。"; render(); }};
      audio.src=row.seg.audioUrl || row.s.audioUrl;
    }
    function button(action,label,key="",className="outline",disabled=false) {
      return '<button type="button" class="'+className+'" data-dv-action="'+action+'" data-key="'+escape(key)+'"'
             +(disabled?' disabled':'')+'>'+escape(label)+'</button>';
    }
    function source(row, aliases) {
      const name=row.s.title || "未命名录音", who=textRow(row,aliases);
      return escape([row.time,name,row.seg.sourceLabel,who].filter(Boolean).join(" · "));
    }
    function quote(row,aliases, extras="") {
      return '<article class="dv-quote"><div class="dv-meta">'+source(row,aliases)+'</div><p>'+escape(row.seg.text)+'</p><div class="dv-actions">'
            +button("play","回听原声",row.key,"outline",!hasAudio(row))+extras+'</div></article>';
    }
    function speakerEditor(row, aliases) {
      return '<form class="dv-form" data-dv-form="speaker" data-key="'+escape(row.key)+'"><label>本地显示名<input name="name" maxlength="70" value="'+escape(aliases[aliasKey(row)] || "")+'" placeholder="发言人姓名或代称"></label><p class="hint">'
           +escape(originalSpeaker(row) ? "原标签为「"+row.seg.speaker+"」。保存后用于这场录音相同设备、相同标签的原句。" : "该段没有可归组的原始说话人标签，本次校订只适用于这一句。")
           +' 留空可恢复原标签。</p><div class="dv-actions"><button class="primary">保存显示名</button>'+button("cancel","取消")+'</div></form>';
    }
    function taskEditor(row, task, aliases) {
      const key=task?.key || row?.key;
      const raw=task?.quote || row?.seg.text || "";
      const when=raw.match(cueDate)?.[0];
      const literalOwner = row && /我(?:来|会|负责|答应)/.test(raw) ? textRow(row,aliases) : "";
      const namedOwner = raw.match(/(?:负责人(?:是|为|[:：])\s*|由)([\p{L}·]{1,12}?)(?=负责|承担|[，。；,;\s]|$)/u)?.[1];
      return '<form class="dv-form" data-dv-form="task" data-key="'+escape(key)+'"><div class="dv-meta">'
        +escape(when ? "原句中的时间措辞："+when+"。 " : "")
        +escape(namedOwner ? "原句点名「"+namedOwner+"」。 " : "")
        +escape(literalOwner ? "承诺措辞来自「"+literalOwner+"」。 " : "")+'负责人和截止日由你确认。</div>'
        +'<label>待办内容<input name="title" required maxlength="1000" value="'+escape(task?.title ?? raw)+'"></label>'
        +'<label>负责人<input name="owner" maxlength="70" placeholder="尚未确认" value="'+escape(task?.owner || "")+'"></label>'
        +'<label>截止日<input type="date" name="due" value="'+escape(task?.due || "")+'"></label><div class="dv-actions"><button class="primary">'
        +(task?"保存修改":"确认加入我的待办")+'</button>'+button("cancel","取消")+'</div></form>';
    }
    function renderTasks(dayRows, aliases) {
      const tasks=read("tasks"), mine=Object.values(tasks).filter(t=>t.day===day).sort((a,b)=>a.at-b.at);
      const candidate=dayRows.filter(r=>!r.seg.untranscribed && commitCue.test(r.seg.text) && !tasks[r.key] && r.key!==edit);
      let out='<section class="paper"><h2>已确认待办</h2>';
      out+= mine.length ? mine.map(t=>{
        const r=lookup(t.key);
        return '<article class="dv-quote"><div class="dv-meta">'+escape(t.done?"已完成":"待完成")+' · '+escape(t.owner || "负责人未定")+' · '+escape(t.due || "截止日未定")+'</div><h3>'+escape(t.title)+'</h3><p class="dv-meta">依据 · '+escape(t.source)+' · '+escape(t.time)+'</p><blockquote>'+escape(t.quote)+'</blockquote><div class="dv-actions">'
          +button("play","回听依据",t.key,"outline",!hasAudio(r))+button("toggle",t.done?"恢复待办":"标记完成",t.key)
          +button("edit","编辑",t.key)+button("undo","撤回确认",t.key)+'</div>'+(edit===t.key?taskEditor(r,t,aliases):"")+'</article>';
      }).join(""):'<p class="hint">这一天还没有你确认的待办。</p>';
      out+='</section><section class="paper"><h2>待核原句</h2><p class="hint">根据承诺和行动措辞提出候选，确认后才会进入待办。也可以从全天原文任选一句添加。</p>';
      const manual = edit && !tasks[edit] ? lookup(edit) : null;
      if (manual) candidate.unshift(manual);
      return out+candidate.slice(0,limit).map(r=>quote(r,aliases,button("edit","审阅候选",r.key))
          +(edit===r.key?taskEditor(r,null,aliases):"")).join("")
        +(candidate.length===0?'<p class="hint">这一天没有命中行动措辞。</p>':"")
        +(candidate.length>limit?button("more","查看更多候选"):"")+'</section>';
    }
    function renderTranscript(dayRows,aliases) {
      const term=query.trim().toLocaleLowerCase();
      const hits=dayRows.filter(r=>[r.seg.text,r.s.title,r.seg.sourceLabel,textRow(r,aliases),r.time].join(" ").toLocaleLowerCase().includes(term));
      return '<p class="dv-meta">'+hits.length+' 段</p>'+hits.slice(0,limit).map(r=>quote(r,aliases,
        (r.seg.untranscribed?"":button("from-row","加入待办",r.key))+button("speaker","校订说话人",r.key))+
        (aliasEdit===r.key?speakerEditor(r,aliases):"")).join("")+(hits.length>limit?button("more","显示更多原句"):"");
    }
    function renderReview(dayRows,aliases) {
      const groups=conversations(dayRows);
      const highlights=extracts(groups);
      const overview=highlights.slice(0,groupLimit).map(r=>quote(r,aliases,button("locate","定位原句",r.key))).join("");
      let out='<section class="paper"><h2>全天摘要</h2><p class="hint">本机逐字摘录。每组优先选择含决定或确认措辞的第一句，其次是行动措辞，再其次取首句。点击原声判断语境。</p>'
         +(overview || '<p class="hint">没有带原文的片段。先在导入页添加音频和字幕。</p>')
         +(groups.length>groupLimit?button("more-groups","展开更多录音段落"):"")+'</section>';
      out+='<section class="paper"><h2>对话回顾</h2><p class="hint">按来源分组，同一录音中相隔超过 15 分钟的原句另起一组。</p>';
      return out+groups.slice(0,groupLimit).map(g=>'<details class="dv-group"><summary><strong>'+escape(g.s.title || "未命名录音")+'</strong> · '+escape(g.start.time)+'–'+escape(parts(g.s,(g.end-g.s.startMs)/1000).time)+' · '+g.rows.length+' 段</summary>'
        +g.rows.slice(0,4).map(r=>quote(r,aliases)).join("")+(g.rows.length>4?button("group","查看这组全部原句",g.start.key):"")+'</details>').join("")+'</section>';
    }
    let groupKeys=options.sessionId ? new Set(all.filter(r=>r.s.id===options.sessionId && (!options.segmentId || r.seg.id===options.segmentId)).map(r=>r.key)) : null;
    function render() {
      const dayRows=current(), aliases=read("aliases");
      const tasks=Object.values(read("tasks"));
      const dates=[...new Set([...all.map(r=>r.day),...tasks.map(t=>t.day),day])].sort().reverse();
      container.innerHTML='<div class="dv-shell"><div class="dv-heading"><div><h2>全天回顾</h2><p class="hint">'+(synthetic?"合成演示":"个人记录")+' · '+new Set(dayRows.map(r=>r.s.id)).size+' 条录音 · '+dayRows.length+' 段</p></div><label>回顾日期 <select data-dv-day>'+dates.map(d=>'<option'+(d===day?" selected":"")+'>'+escape(d)+'</option>').join("")+'</select></label></div>'
        +'<div class="dv-tabs" aria-label="全天视图">'+[["review","摘要与对话"],["text","全天原文"],["tasks","待办"]].map(([id,label])=>button("tab-"+id,label,"",mode===id?"primary":"outline")).join("")+'</div>'
        +'<p class="dv-notice" role="status">'+escape(notice)+'</p>'
        +(mode==="review"?renderReview(dayRows,aliases):mode==="tasks"?renderTasks(dayRows,aliases):
          '<section class="paper"><h2>'+escape(groupKeys && options.sessionId ? sessions.find(s=>s.id===options.sessionId)?.title || "录音原文" : "全天原文")+'</h2><label class="field">搜索原话、来源或说话人<input data-dv-query type="search" value="'+escape(query)+'"></label>'
          +(groupKeys?button("clear-group","清除段落定位"):"")+'<div data-dv-results>'+renderTranscript(groupKeys?dayRows.filter(r=>groupKeys.has(r.key)):dayRows,aliases)+'</div></section>')+'</div>';
    }
    function click(ev) {
      const btn=ev.target.closest("[data-dv-action]");
      if(!btn || !container.contains(btn)) return;
      const action=btn.dataset.dvAction, key=btn.dataset.key, row=lookup(key);
      notice="";
      if(action==="play"){ play(row); return; }
      if(action.startsWith("tab-")) { mode=action.slice(4); edit=aliasEdit=null; groupKeys=null; limit=50; }
      else if(action==="edit" || action==="from-row"){ edit=key; aliasEdit=null; mode="tasks"; }
      else if(action==="speaker"){ aliasEdit=key; edit=null; }
      else if(action==="cancel"){ edit=aliasEdit=null; }
      else if(action==="more"){ limit+=50; }
      else if(action==="more-groups"){ groupLimit+=6; }
      else if(action==="clear-group"){ groupKeys=null; query=""; }
      else if(action==="locate" || action==="group"){
        const group=conversations(current()).find(g=>g.rows.some(r=>r.key===key));
        groupKeys=new Set(action==="group"?group.rows.map(r=>r.key):[key]); query=""; mode="text"; limit=50;
      }
      else if(action==="undo" || action==="toggle"){
        const tasks=read("tasks");
        if(!tasks[key]) return;
        if(action==="undo") delete tasks[key]; else tasks[key].done=!tasks[key].done;
        if(save("tasks",tasks)) notice=action==="undo"?"已撤回确认，原句仍可回看。":"任务状态已保存。";
        edit=null;
      }
      render();
    }
    function submit(ev) {
      const form=ev.target.closest("[data-dv-form]");
      if(!form) return;
      ev.preventDefault();
      const fd=new FormData(form), key=form.dataset.key, row=lookup(key);
      if(form.dataset.dvForm==="speaker" && row){
        const aliases=read("aliases"), alias=String(fd.get("name")||"").trim();
        if(alias) aliases[aliasKey(row)]=alias; else delete aliases[aliasKey(row)];
        if(save("aliases",aliases)){ aliasEdit=null; notice="说话人显示名已保存。"; }
      } else {
        const tasks=read("tasks"), existing=tasks[key];
        if(!existing && !row) return;
        const title=String(fd.get("title")||"").trim(); if(!title) return;
        tasks[key]={...(existing || {key,day,at:row.at,time:row.time,source:[row.s.title,row.seg.sourceLabel].filter(Boolean).join(" · "),quote:row.seg.text,done:false}),
                    title,owner:String(fd.get("owner")||"").trim(),due:String(fd.get("due")||"")};
        if(save("tasks",tasks)){ edit=null; notice="已保存本人确认的待办。"; }
      }
      render();
    }
    function change(ev) {
      if(ev.target.hasAttribute("data-dv-day")){
        day=ev.target.value; edit=aliasEdit=groupKeys=null; limit=50; groupLimit=6; query=""; stop();
        onDate?.(day); if(mounts.get(container)===dispose) render();
      }
    }
    function input(ev) {
      if(!ev.target.hasAttribute("data-dv-query")) return;
      query=ev.target.value; limit=50;
      const rows=current();
      container.querySelector("[data-dv-results]").innerHTML=renderTranscript(groupKeys?rows.filter(r=>groupKeys.has(r.key)):rows,read("aliases"));
    }
    function storageEvent(ev){ if(ev.key?.startsWith(prefix) && !edit && !aliasEdit) render(); }
    container.addEventListener("click",click); container.addEventListener("submit",submit);
    container.addEventListener("input",input); container.addEventListener("change",change);
    window.addEventListener("storage",storageEvent);
    function dispose() {
      stop(); container.removeEventListener("click",click); container.removeEventListener("submit",submit);
      container.removeEventListener("input",input); container.removeEventListener("change",change);
      window.removeEventListener("storage",storageEvent);
      mounts.delete(container);
    }
    dispose.pause=stop;
    mounts.set(container,dispose); render();
    return dispose;
  }
  host.MemoryDay={mount,pause:container=>mounts.get(container)?.pause(),unmount:container=>mounts.get(container)?.(),rowsFor,conversations,extracts};
  if(typeof module!=="undefined") module.exports=host.MemoryDay;
})(globalThis);
