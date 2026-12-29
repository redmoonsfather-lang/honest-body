(function application() {
  "use strict";
  const $ = (selector) => document.querySelector(selector);
  const E = window.MemoryEngine;
  const review = window.MemoryReview;
  // The same conversation can be reviewed with all three entry points.
  if (window.MemoryBriefSample?.synthetic) window.MemoryBriefSample.heart = review.sampleHeart();
  let active;
  const available = [
    ...(window.MemoryPressurePrivate || []),
    window.MemoryPersonal,
    ...(window.MemoryBoards || []),
    window.MemoryBriefSample,
    window.MemorySample,
    ...(window.MemorySampleDay || []),
  ].filter(Boolean);
  const bundledIds = new Set(available.map((item) => item.id));
  const sourcePreference = "view-source|" + location.pathname;
  let data = available[0],
    day = data.date,
    page = "today",
    result,
    focusId,
    search = "",
    filter = "",
    chartMinutes = 15,
    playerId = null,
    stopAt = 0,
    playToken = 0;
  const labels = {
    life: "日内回看",
    pressure: "录音回顾",
    day: "全天转写",
    today: "心率选段",
    timeline: "时间线",
    blind: "盲评",
    import: "导入",
  };
  const libraryRoutes = [
    {route:"pressure",title:"录音回顾",hint:"沿压力高点回听说到的那句话"},
    {route:"timeline",title:"时间线",hint:"按原话、时间或身体状态查找"},
    {route:"today",title:"心率选段",hint:"回听当天的心率候选片段"},
    {route:"blind",title:"盲评",hint:"匿名比较片段挑选方法"},
    {route:"import",title:"导入记录",hint:"添加本机音频、字幕和身体数据"},
  ];
  const studioGlyphs = {
    life:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
    pressure:'<path d="M3 12h2.3m2-3.2v6.5m3-10.2v13.7m3.1-16v18m3.1-12.5v7.2m3-5.5v3.9m2-2h.6"/>',
    day:'<path d="M6.8 3.8h8.7l3.7 3.8v12a.9.9 0 0 1-.9.9H6.8a1.6 1.6 0 0 1-1.6-1.6V5.4a1.6 1.6 0 0 1 1.6-1.6Z"/><path d="M14.8 4.5v3.9h3.6M8.5 12h7m-7 3.7h5"/>',
    library:'<path d="M3.4 7.3V6A1.7 1.7 0 0 1 5.1 4.3H10l2.3 2.5h6.6A1.8 1.8 0 0 1 20.7 8.6v9.1a1.8 1.8 0 0 1-1.8 1.8H5.1a1.8 1.8 0 0 1-1.8-1.8V9.5h17.1"/>',
    timeline:'<path d="M6.2 3.2v2m0 4.4v4.3m0 4.4v2.4m5-13h8m-8 8.4H18"/><circle cx="6.2" cy="7.5" r="2.1"/><circle cx="6.2" cy="16.1" r="2.1"/>',
    today:'<path d="m11.7 3.2 2.3 6.1 6.2 2.4-6.2 2.4-2.3 6.2-2.4-6.2-6.1-2.4 6.1-2.4z"/>',
    blind:'<path d="M3.5 9.6c4.2-2.8 13.1-2.8 17 0v3.2c0 3.8-3.7 5.6-6.5 2.7l-1.3-1.6h-1.4L10 15.5c-2.8 2.9-6.5 1.1-6.5-2.7z"/>',
    import:'<path d="M12 3.4v10.8m-3.8-3.8 3.8 3.8 3.8-3.8M4.5 15v3.2A1.8 1.8 0 0 0 6.3 20h11.4a1.8 1.8 0 0 0 1.8-1.8V15"/>',
  };
  function studioIcon(name) {
    return '<svg class="studio-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+studioGlyphs[name]+'</svg>';
  }
  const sheet=$("#librarySheet");
  let sheetTrigger=null;
  let exampleFromLibrary=false;
  function setupNavigation() {
    $("#nav").innerHTML=["life","day","library"].map(key=>{
      const action=key==="library"?'data-library-open aria-haspopup="dialog" aria-controls="librarySheet" aria-expanded="false"':'data-go="'+key+'"';
      return '<button type="button" '+action+' data-studio-tab="'+key+'">'+studioIcon(key)+'<span>'+(labels[key]||"资料库")+'</span></button>';
    }).join("");
    $("#libraryLinks").innerHTML=libraryRoutes.map(item=>'<button type="button" data-go="'+item.route+'"><span class="studio-tool-icon">'+studioIcon(item.route)+'</span><span class="studio-tool-copy"><strong>'+item.title+'</strong><small>'+item.hint+'</small></span><span class="studio-chevron" aria-hidden="true">›</span></button>').join("");
  }
  function syncNavigation() {
    const here=page==="day"?"day":page==="life"||page==="pressure"?"life":"library";
    $("#nav").style.setProperty("--studio-slot",String(["life","day","library"].indexOf(here)));
    $("#nav").querySelectorAll("[data-studio-tab]").forEach(button=>{
      const active=button.dataset.studioTab===here;
      button.classList.toggle("active",active);
      if(active)button.setAttribute("aria-current",here==="library"?"location":"page");
      else button.removeAttribute("aria-current");
    });
    sheet.querySelectorAll("[data-go]").forEach(button=>{
      if(button.dataset.go===page)button.setAttribute("aria-current","page");
      else button.removeAttribute("aria-current");
    });
  }
  function openLibrary(trigger) {
    if(sheet.open)return;
    sheetTrigger=trigger;
    trigger.setAttribute("aria-expanded","true");
    sheet.showModal();
    (sheet.querySelector('[aria-current="page"]') || sheet.querySelector("[data-go]")).focus({preventScroll:true});
  }
  const states = {
    beforeSleep: "睡前一小时",
    afterWake: "醒后一小时",
    exercise: "运动中",
    afterExercise: "运动后一小时",
    response: "心率上扬时",
    calm: "心率平稳时",
  };
  const groups = {
    random: "随机片段",
    audio: "只看录音",
    combined: "录音加心率",
  };
  const player = $("#player"),
    dlg = $("#modal");
  const fmtTime = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const fmtDate = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
  });
  function escapeHTML(value) {
    return String(value ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  }
  const x = escapeHTML;
  const clock = (t) => fmtTime.format(data.startMs + t * 1000);
  const seg = (id) => data.segments.find((s) => s.id === id);
  const daily = () =>
    data.segments.filter(
      (s) => fmtDate.format(data.startMs + s.start * 1000) === day,
    );
  function read(key, fallback) {
    try {
      return (
        JSON.parse(localStorage.getItem("memory-timeline.3." + key)) ?? fallback
      );
    } catch {
      return fallback;
    }
  }
  function write(key, value) {
    try {
      localStorage.setItem("memory-timeline.3." + key, JSON.stringify(value));
    } catch {
      toast("浏览器未允许保存，当前页面仍可使用。");
    }
  }
  function toast(message) {
    $("#notice").textContent = message;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => ($("#notice").textContent = ""), 3600);
  }
  let rules = read("rules", {
    delta: 12,
    sustain: 120,
    perGroup: 3,
    clipSeconds: 12,
  });
  let saveSet = read("saved", {}),
    ratings = read("ratings", {}),
    exposure = read("viewed", {}),
    misses = read("misses", {});
  function key() {
    return [data.id, day, rules.delta, rules.sustain, rules.clipSeconds].join(
      "|",
    );
  }
  function recalc() {
    result = E.analyze(data, { ...rules, date: day });
    active = review.channels(data,day);
    focusId = (result.moments || [])[0] || daily()[0]?.id || null;
  }
  let boostBoardAudio = false;
  function changeData(which) {
    boostBoardAudio = false;
    halt();
    data = which;
    day = data.date;
    if (bundledIds.has(which.id))
      write(sourcePreference, { id: which.id, day });
    search = "";
    filter = "";
    recalc();
  }
  function markViewed() {
    if (result?.moments?.length && !exposure[key()]) {
      exposure[key()] = true;
      write("viewed", exposure);
    }
  }
  function go(where, changeHash = true) {
    if (!labels[where]) where = "life";
    if (page !== where) halt();
    page = where;
    const visit={route:where,source:data.id,date:day,entry:where==="day"?dayEntry:{}};
    // An embedded single-file workspace has no address of its own.
    if (location.protocol!=="about:") {
      if (changeHash && location.hash !== "#" + where) history.pushState(visit,"","#"+where);
      else history.replaceState(visit,"");
    }
    render();
  }
  function stopButtons() {
    document.querySelectorAll("[data-play]").forEach((b) => {
      const on = b.dataset.play === playerId;
      b.classList.toggle("playing", on);
      b.textContent = on
        ? "Ⅱ"
        : b.classList.contains("circle")
          ? "▶"
          : "▶ 回听原声";
      b.setAttribute("aria-label", on ? "暂停回听" : "回听原声");
    });
  }
  function halt() {
    playToken++;
    player.pause();
    playerId = null;
    stopAt = 0;
    stopButtons();
  }
  document.addEventListener("play", e=>{
    if(e.target.matches?.(".channels audio") && !player.paused)halt();
  },true);
  function play(id, range) {
    document.querySelector(".channels audio")?.pause();
    if (playerId === id && !player.paused) {
      halt();
      return;
    }
    halt();
    const token = playToken,
      s = seg(id);
    if (!s) return;
    const url = s.audioUrl || (boostBoardAudio && data.boostUrl) || data.audioUrl;
    if (!url) {
      toast("这段记录没有可播放的音频。");
      return;
    }
    const a = range?.start ?? s.start,
      b = range?.end ?? s.end;
    const clipStart = s.audioUrl ? (s.audioStart ?? s.start) : 0;
    const from = Math.max(0, a - clipStart);
    stopAt = Math.max(from + 0.05, b - clipStart);
    playerId = id;
    const onReady = async () => {
      if (token !== playToken) return;
      try {
        const actual = Number.isFinite(player.duration)
          ? player.duration
          : stopAt;
        if (from >= actual - 0.01) throw Error("起点超出可播放时长");
        stopAt = Math.min(stopAt, actual);
        player.currentTime = from;
        await player.play();
        if (token === playToken) stopButtons();
      } catch {
        if (token === playToken) {
          halt();
          toast("播放失败，请检查音频格式与文件位置。");
        }
      }
    };
    player.onloadedmetadata = onReady;
    player.onerror = () => {
      if (token === playToken) {
        halt();
        toast("无法读取这段音频。");
      }
    };
    player.src = url;
    player.load();
  }
  player.ontimeupdate = () => {
    if (stopAt && player.currentTime >= stopAt) halt();
  };
  player.onended = halt;
  function openDialog(title, body) {
    dlg.classList.toggle("wide", title === "日程助理示例");
    $("#dlgTitle").textContent = title;
    $("#dlgBody").innerHTML = body;
    if (!dlg.open) dlg.showModal();
  }
  function chartModel(s, mins) {
    const center = (s.start + s.end) / 2,
      lo = center - mins * 60,
      hi = center + mins * 60;
    const pts = data.heart
      .filter((p) => p.t >= lo && p.t <= hi && Number.isFinite(p.bpm))
      .sort((a, b) => a.t - b.t);
    const floor = pts.length
        ? Math.floor(
            (pts.reduce((m, p) => Math.min(m, p.bpm), Infinity) - 3) / 5,
          ) * 5
        : 50,
      ceil = pts.length
        ? Math.ceil(
            (pts.reduce((m, p) => Math.max(m, p.bpm), -Infinity) + 3) / 5,
          ) * 5
        : 100;
    return { center, lo, hi, pts, floor, ceil };
  }
  function chart(s, mins = chartMinutes) {
    if (!s) return "";
    const c = chartModel(s, mins);
    if (!c.pts.length)
      return '<p class="chartblank">这一时段没有带时间戳的心率点。</p>';
    const X = (t) => 44 + ((t - c.lo) / (c.hi - c.lo)) * 660,
      Y = (v) => 102 - ((v - c.floor) / (c.ceil - c.floor)) * 80;
    let line = "";
    const parts = [];
    c.pts.forEach((p, i) => {
      if (i && p.t - c.pts[i - 1].t > 45) {
        parts.push(line);
        line = "";
      }
      line +=
        (line ? " L" : "M") + X(p.t).toFixed(1) + " " + Y(p.bpm).toFixed(1);
    });
    if (line) parts.push(line);
    const bands = result.rises.filter(r => r.end>c.lo && r.start<c.hi).map(r=>
      `<rect x="${X(Math.max(c.lo,r.start))}" y="11" width="${X(Math.min(c.hi,r.end))-X(Math.max(c.lo,r.start))}" height="93" fill="#f6bd82" fill-opacity=".24"/>`).join("");
    const pointDots = c.pts
      .filter(
        (_, i) =>
          c.pts.length < 220 ||
          i === 0 ||
          i === c.pts.length - 1 ||
          c.pts[i].t - c.pts[i - 1].t > 45 ||
          c.pts[i + 1].t - c.pts[i].t > 45,
      )
      .map(
        (p) => `<circle cx="${X(p.t)}" cy="${Y(p.bpm)}" r="2" fill="#a8dfad"/>`,
      )
      .join("");
    return `<svg class="chart" viewBox="0 0 740 134" role="img" aria-label="所选原话前后${mins}分钟的心率，空档断开"><g>${bands}${[c.floor, Math.round((c.floor + c.ceil) / 2), c.ceil].map((v) => `<path d="M44 ${Y(v)}H705" stroke="#406357" stroke-dasharray="3 5"/><text x="10" y="${Y(v) + 3}">${v}</text>`).join("")}<path d="M${X(c.center)} 11V104" stroke="#ffbc87" stroke-dasharray="3 4"/>${parts.map((p) => `<path d="${p}" stroke="#a8dfad" stroke-width="2.2" fill="none"/>`).join("")}${pointDots}${[c.lo, c.center, c.hi].map((t, i) => `<text x="${X(t)}" text-anchor="${["start", "middle", "end"][i]}" y="125">${clock(t).slice(0, 5)}</text>`).join("")}</g></svg>`;
  }
  function chartPanel(s) {
    if (!s) return "";
    if (!data.heart.length)
      return `<section class="paper"><p class="eyebrow">同期身体记录</p><h2>暂无逐时心率</h2><p class="hint">${data.kind === "board" ? "这两次双麦台架只采集声音。" : data.intervals.length ? "已有区间记录可用于状态筛选。区间汇总无法画出一句话前后的心率曲线。" : "可在导入时加入有时间戳的 BPM 采样。"}</p></section>`;
    return `<section class="chartbox"><header><div><p class="overline">同期身体记录</p><h2>${clock((s.start+s.end)/2).slice(0, 5)} 附近的心率</h2></div><button class="tiny" data-action="window">前后 ${chartMinutes} 分钟 ▾</button></header>${chart(s)}<div class="chart-legend"><span><i></i>心率采样 · BPM</span><span><i></i>所选片段中点</span>${result.rises.length?"<span>浅色带 · 持续升高时段</span>":""}</div></section>`;
  }
  function stateTags(id) {
    return (result.byId[id]?.stateKeys || [])
      .map((k) => `<span class="chip">${x(states[k] || k)}</span>`)
      .join("");
  }
  function row(s) {
    return `<article class="card moment ${s.id === focusId ? "selected" : ""}"><button class="choose" data-select="${x(s.id)}"><span class="time">${clock(s.start)}</span><div class="quote">${x(s.text)}</div><div class="tags">${stateTags(s.id)}${saveSet[data.id + "|" + s.id] ? '<span class="chip">已收藏</span>' : ""}</div></button><button class="circle" aria-label="回听原声" data-play="${x(s.id)}" ${s.audioUrl || data.audioUrl ? "" : "disabled"}>▶</button></article>`;
  }
  function detail(s) {
    if (!s) return "";
    const info = result.byId[s.id] || {},
      marked = saveSet[data.id + "|" + s.id];
    return `<section class="paper detail"><p class="eyebrow">所选片段</p><h2>${clock(s.start)} <span class="subtle">· ${x(s.speaker || "发言人待确认")}</span></h2><p class="quote">${x(s.text)}</p><p class="hint">${x(info.reason || "可按时间和原声核对。")}</p><div class="tags">${stateTags(s.id)}</div><div class="actions"><button class="primary" data-play="${x(s.id)}" ${s.audioUrl || data.audioUrl ? "" : "disabled"}>▶ 回听原声</button><button class="secondary ${marked ? "on" : ""}" data-action="save">${marked ? "已收藏 ✓" : "收藏"}</button>${s.untranscribed || data.kind === "board" ? "" : '<button class="outline" data-action="card">导出原句摘录卡</button>'}${!s.untranscribed && page==="timeline"?`<button class="secondary" data-read="${x(s.id)}">查看转写与待办</button>`:""}</div></section>`;
  }
  function rulesBox() {
    return `<section class="paper"><div class="rowhead"><h2>挑选依据</h2><button class="tiny" data-action="rules">调整规则</button></div><p class="hint">与此前 10 分钟的个人心率中位数比较，上升至少 ${rules.delta} BPM 并持续 ${rules.sustain} 秒。与已知运动、步行重合的候选会被排除。</p><p class="hint">${x(result.quality.message)}</p></section>`;
  }
  function channelBar() {
    const choices = [["timeline","按录音"],["today","心率时段"],["pressure","压力读数"]];
    const notes = review.note(data,active,result);
    const info = [active.captions.length ? active.captions.length+" 句字幕" : "无字幕",
      active.samples.length ? active.samples.length+" 个同期心率点" : "无同期心率",
      active.scores ? active.scores+" 条独立压力记录" : "无独立压力记录"];
    return `<section class="channels" aria-label="这段录音的回听方式">
      <div class="channel-options">${choices.map(([key,label])=>`<button data-go="${key}" ${page===key ? 'aria-current="page"' : ""}>${label}</button>`).join("")}</div>
      <p>${x(info.join(" · "))}</p>${notes.map(m=>`<p class="channel-note">${x(m)}</p>`).join("")}
      ${page==="timeline" && !active.captions.length && data.audioUrl ? `<audio controls preload="metadata" aria-label="整段录音" src="${x(data.audioUrl)}"></audio><p>拖动进度条回听。加字幕后可检索原话。</p>` : ""}
    </section>`;
  }
  function adjacent(s) {
    if(!s || s.untranscribed) return "";
    const rows=review.context(data,s);
    return `<section class="paper adjacent"><h2>回听上下文</h2>
      ${rows.map(r=>`<div class="near-line ${s.id===r.id?"is-focus":""}"><div><small>${clock(r.start)} · ${x(r.speaker || "说话人待确认")}${s.id===r.id ? " · 所选句" : ""}</small>
      <p>${x(r.text)}</p></div><button class="circle" data-play="${x(r.id)}" ${r.audioUrl||data.audioUrl?"":"disabled"}>▶</button></div>`).join("")}
      <button class="secondary" data-read="${x(s.id)}">打开转写，核对待办 →</button></section>`;
  }
  function today() {
    markViewed();
    const s = seg(focusId), mom = result.moments.map(seg).filter(Boolean);
    const selected = mom.map(r=>{
      const rise = result.byId[r.id].rise;
      const timing = `${clock(rise.start)}–${clock(rise.end)} · ${Math.round(rise.base)} → ${Math.round(rise.base+rise.amount)} BPM`;
      return `<div class="rise-choice"><p>${timing}</p>${row(r)}</div>`;
    });
    const raw = !mom.length && data.audioUrl && active.samples.length && result.rises.length
      ? result.rises.slice(0,12).map(r => `<div class="raw-window"><strong>${clock(r.start)}–${clock(r.end)} · ${Math.round(r.base)} → ${Math.round(r.base+r.amount)} BPM</strong>
          <button class="secondary" data-hear-at="${Math.max(active.lo,r.start)}">从 ${clock(Math.max(active.lo,r.start))} 回听附近录音</button></div>`).join("") : "";
    const explain = mom.length ? "每个时段选一句与其重叠的原话。提问、承诺等线索会影响排序。心率无法说明是哪句话引起了变化。" :
      raw ? "发现持续升高的时段。没有匹配到字幕，可直接听该时段的前 15 秒。" :
      active.samples.length ? "采样点已画在曲线上。仍可按时间回听，也可以补充字幕。" : "导入带时间戳的 BPM 采样，才能在此查看心率。";
    return `<div class="board"><div>${chartPanel(s)}
      <div class="section-head"><h2>${raw ? "心率上扬 · "+result.rises.length+" 个时段" : "同期原话 · "+mom.length+" 条候选"}</h2><button class="tiny" data-go="timeline">全部片段 →</button></div>
      <p class="hint">${explain}</p>${selected.join("") || `<section class="blank">${raw}<button class="secondary" data-go="timeline">按录音回听 →</button></section>`}
      ${adjacent(s)}</div><aside class="side">${detail(s)}${rulesBox()}<section class="paper"><h2>比较入选片段</h2><p class="hint">听同一场记录里的候选，逐段判断是否值得回来再听。</p><button class="secondary" data-go="blind">进入盲评 →</button></section></aside></div>`;
  }
  function listRows() {
    const term = search.trim().toLowerCase();
    return daily().filter(
      (s) =>
        (!term ||
          (s.text + " " + (s.speaker || "")).toLowerCase().includes(term)) &&
        (!filter ||
          (filter === "saved"
            ? saveSet[data.id + "|" + s.id]
            : (result.byId[s.id]?.stateKeys || []).includes(filter))),
    );
  }
  function overview() {
    const items = daily(),
      len = Math.max(1, data.duration);
    const active = data.intervals.filter((i) => i.start < len && i.end > 0);
    const hits = items
      .map(
        (s) =>
          `<span aria-hidden="true" class="tick ${s.id === focusId ? "active" : ""}" style="left:${Math.min(98, Math.max(2, (s.start / len) * 100)).toFixed(2)}%"></span>`,
      )
      .join("");
    const bars = active
      .map(
        (i) =>
          `<span class="range" style="left:${Math.max(0, (100 * i.start) / len)}%;width:${(100 * (Math.min(len, i.end) - Math.max(0, i.start))) / len}%"></span>`,
      )
      .join("");
    const isBoard = data.kind === "board";
    return `<section class="overview"><div class="rowhead"><div><p class="overline">${isBoard ? "双麦实录" : "原声时间轴"}</p><h2>${x(data.title)}</h2></div><span class="chip">${items.length} 段</span></div><div class="rail">${bars}${hits}${items.length?`<input type="range" min="0" max="${len}" step="any" id="cueSeek" aria-label="按时间定位原话" value="${seg(focusId)?.start??0}" aria-valuetext="${clock(seg(focusId)?.start??0)}">`:""}</div><div class="rail-times"><span>${clock(0)}</span><span>${clock(len)}</span></div>${isBoard ? `<p class="hint">${x(data.textBasis || "板端 WAV 经 USB 回读，时间以主机收到开始标记为准。")}</p><button class="tiny" data-action="fullAudio">▶ 听完整台架录音 · ${len} 秒</button> ${data.boostUrl ? '<button class="tiny" data-action="boostBoard" aria-pressed="' + boostBoardAudio + '">' + (boostBoardAudio ? '回听增益 +24 dB · 还原' : '原始音量 · 增强回听 +24 dB') + '</button>' : ''}` : `<p class="hint">${active.length ? "绿色区间为已记录活动或睡眠。" : ""}点时间刻度可定位到对应原声。</p>`}</section>`;
  }
  function timeline() {
    const rows = listRows();
    if (!rows.some((s) => s.id === focusId)) focusId = rows[0]?.id ?? null;
    const s = seg(focusId);
    return `<div class="board"><div>${overview()}<div class="filterbar"><input type="search" id="search" aria-label="搜索原话或发言人" placeholder="搜索原话或发言人" value="${x(search)}"></div><div class="filterbar">${[["", "全部"], ...(result.availableStates || []).map((k) => [k, states[k]]), ["saved", "已收藏"]].map(([k, label]) => `<button class="filter ${filter === k ? "active" : ""}" data-filter="${k}">${x(label)}</button>`).join("")}</div><p class="result-count">找到 ${rows.length} 段 · 按录音时间排列</p>${rows.map(row).join("") || '<div class="blank">没有匹配的片段。可清除筛选或更换记录。</div>'}</div><aside class="side">${detail(s)}${chartPanel(s)}</aside></div>`;
  }
  function round() {
    return ratings[key()] || {};
  }
function cumulative(){
    const kind = data.synthetic ? "合成" : "本机";
    const completed = Object.values(read("completed", {})).filter(r => r.kind === kind && r.delta === rules.delta && r.sustain === rules.sustain && r.clip === rules.clipSeconds);
    const totals = [];
    for (const [name,label] of Object.entries(groups)) {
      const entries = completed.flatMap(r=>r.items.filter(item=>item.groups.includes(name)));
      if(entries.length) totals.push(label + " " + entries.filter(item=>item.vote).length + "/" + entries.length);
    }
    return `<details class="spaced"><summary>同类数据、同参数累计 · ${completed.length} 轮</summary><p class="hint">${totals.join("　·　")}</p></details>`;
}
  function blindPage() {
    const queue = result.blind || [],
      votes = round(),
      count = queue.filter((q) => votes[q.id] !== undefined).length,
      q = queue.find((q) => votes[q.id] === undefined);
    if (!queue.length)
      return `<section class="paper blind-box"><h2>这场记录还没有可盲评的等长片段</h2><p>${x(result.quality.message)}</p><p class="hint">每段盲评使用同样长的音频。短台架录音仍可在时间线逐段听取。</p><button class="secondary" data-go="timeline">查看现有片段</button></section>`;
    if (q) {
      const s = seg(q.id);
      return `<section class="paper blind-box"><div class="rowhead"><h2>只听片段，自己判断</h2><span class="time">${count + 1} / ${queue.length}</span></div><div class="progress spaced"><span style="width:${(100 * count) / queue.length}%"></span></div>${exposure[key()] ? '<p class="hint">这一天的推荐已经展示过，这轮评分会标记为「看过推荐」。</p>' : ""}<p class="hint">${result.quality.blindComparable ? "三组对照 · 随机、录音、录音加心率" : "两组对照 · 随机、录音。此记录缺少可用于第三组的逐时心率。"}</p><blockquote>这段原声，值得回来再听吗？</blockquote><details><summary class="subtle">查看对应字幕</summary><p>${x(s.text)}</p></details><div class="spaced"></div><button class="secondary" data-play="${x(s.id)}">▶ 回听原声</button><hr><div class="actions"><button class="primary" data-vote="yes">值得回看</button><button class="outline" data-vote="no">不值得</button>${count ? '<button class="tiny" data-action="undoVote">撤回上一票</button>' : ""}</div><p class="hint">全部评完后显示来源。重合片段只出现一次。</p></section>`;
    }
    const stats = Object.entries(groups)
      .filter(([g]) => result.groups[g].length)
      .map(([g, label]) => {
        const ids = result.groups[g];
        return `<div class="stat"><span>${label}</span><strong>${ids.filter((id) => votes[id] === true).length} / ${ids.length}</strong></div>`;
      })
      .join("");
    return `<section class="paper blind-box"><p class="eyebrow">本轮已评完</p><h2>被你标为「值得回看」的片段</h2><div class="grid3 spaced">${stats}</div><p class="hint">分母为该方法入选数，重合片段的同一票分别计入相应方法。</p><hr>${cumulative()}<hr>${queue.map((b) => `<p><strong>${votes[b.id] ? "✓" : "–"} ${x(seg(b.id).text)}</strong><br><span class="subtle">${b.groups.map((g) => groups[g]).join(" / ")}</span></p>`).join("")}<label class="field">你原本想回看、却漏掉了什么？<textarea id="miss" rows="2" placeholder="可留空">${x(misses[key()] || "")}</textarea></label><div class="actions spaced"><button class="primary" data-action="csv">导出累计评分 CSV</button><button class="tiny" data-action="undoVote">撤回上一票</button></div></section>`;
  }
  function importPage() {
    return `<section class="paper"><h2>选录音，填开始时间</h2><p class="hint">选录音即可试听，填开始时间可对齐数据。加 SRT 或 VTT 可搜原话、核对待办。录音和字幕只在本机读取，刷新后需要重选。收藏与评分留在浏览器。</p>
    <div class="trial-strip"><strong>先试合成样例</strong><button type="button" data-trial="timeline">搜原话</button><button type="button" data-trial="today">看心率时段</button><button type="button" data-trial="pressure">听压力高点</button></div><form id="importForm" class="formgrid"><label class="field">录音开始时间（上海时间）<input type="datetime-local" name="start" step="0.001" required></label><label class="field">原声音频<input name="audio" type="file" accept="audio/*,.wav,.m4a,.mp3,.webm,.ogg,.opus" required></label><label class="field">记录名称（可选）<input name="title" placeholder="默认使用录音文件名"></label><label class="field">字幕（可选）<input name="subtitles" type="file" accept=".vtt,.srt"></label><label class="field">心率或活动数据（可选）<input name="heart" type="file" accept=".csv,.json,.zip,.xml"><small>逐点 BPM CSV 或 Apple 健康 export.xml。WHOOP 活动均值只标活动区间。</small></label><label class="field">睡眠、步行或运动区间（可选）<input name="intervals" type="file" accept=".csv,.json"></label><div class="full"><label><input name="self" type="checkbox"> 我已核对，整场字幕均为我本人的话</label></div><div class="actions full"><button class="primary" type="submit">读取并打开记录</button><button class="tiny" type="button" data-action="format">格式示例</button></div><div class="full hint" id="importMsg" role="status"></div></form></section>${window.MemoryExample ? "" : '<section class="paper spaced"><h2>本机资料库与采集</h2><p class="hint">历史资料库包括字幕校订、电脑录音、蓝牙心率与 USB 串口采集入口。长期保存请在 tools/local-library 中运行 start.cmd。</p><a class="studyLink" href="tools/local-library/app/index.html">打开会议回顾工具 →</a></section>'}`;
  }
  function attachImportOptions() {
    const form = $("#importForm");
    const target = form.querySelector(".full");
    form.insertAdjacentHTML("beforebegin", '<details class="batch-take"><summary>从真机自测导入</summary><p>一起选择本次下载的录音、检查报告 JSON 和心率 CSV（可选）。先自动填入时间和文件，确认后再打开。</p><input type="file" aria-label="选择自测文件" id="takeFiles" multiple accept="audio/*,.webm,.m4a,.wav,.ogg,.mp3,.csv,.json"><p id="batchNote" role="status"></p></details>');
    const own=form.elements.audio;
    const sendButton=form.querySelector('[type="submit"]');
    const currentSelection=()=>page==="import" && form.isConnected && !sendButton.disabled;
    const audition=document.createElement("audio");
    audition.hidden=true; audition.controls=true; audition.preload="metadata";
    audition.setAttribute("aria-label","试听所选录音");
    own.closest(".field").append(audition);
    own.onchange=()=>{
      if(audition.src)URL.revokeObjectURL(audition.src);
      const file=own.files[0];audition.hidden=!file;
      if(file)audition.src=URL.createObjectURL(file);else audition.removeAttribute("src");
    };
    target.insertAdjacentHTML("beforebegin", '<label class="field">设备压力评分（可选）<input name="pressure" type="file" accept=".csv"><small>单独的 timestamp,stress 表。区间值加 precision_seconds 列并填持续秒数，时间为区间起点。</small></label><label class="field">压力表的满分<select name="stressScale"><option value="3">3 分</option><option value="100">100 分</option></select></label>');
    $("#takeFiles").onchange=async e=>{
      const note=$("#batchNote");
      note.textContent="正在核对文件名和开始时间…";
      try {
        const prepared=await review.readCapture([...e.target.files]);
        if(!currentSelection())return;
        const v=form.elements;
        const fill=(input,file)=>{
          const transfer=new DataTransfer();
          if(file)transfer.items.add(file);
          input.files=transfer.files;
          input.dispatchEvent(new Event("change"));
        };
        for(const input of [v.pressure,v.intervals,v.subtitles])fill(input,null);
        fill(v.audio,prepared.audio);
        fill(v.heart,prepared.csv);
        v.start.value=prepared.localTime;
        v.title.value=prepared.title;
        v.self.checked=false;
        note.textContent="已填入上海时间 "+prepared.localTime.replace("T"," ")+"。"+prepared.message;
        $("#importMsg").textContent="";
      }catch(err){note.textContent=err.message || "请分别选择录音和心率表。";}
    };
    target.insertAdjacentHTML("beforebegin", '<div id="localASR" class="full hint"></div>');
    const asr = form.querySelector("#localASR");
    asr.textContent = "已有字幕可以直接导入。要从原声自动生成中文字幕，请在工程目录运行 python start_local.py，然后在本机页面导入音频。";
    if (location.protocol === "http:" && ["localhost","127.0.0.1"].includes(location.hostname)) {
      fetch("/api/local/status").then(r => r.ok ? r.json() : null).then(r => {
        if (!asr.isConnected || r?.app !== "memory-timeline-local") return;
        asr.innerHTML = r.transcription ? '<label><input type="checkbox" name="autoASR"> 没有字幕时，用本机模型转写原声</label>' : "本机工作台已启动。选择字幕即可导入；要自动转写，请设置本地 Whisper 模型并重启工作台。";
      }).catch(()=>{});
    }
    form.insertAdjacentHTML("afterend", '<hr><h2>整日录音包</h2><p class="hint">一次读入一天的多段录音、转写及说话人标签。可选择全天录本机导出工具生成的文件夹。</p><label class="field">选择含 manifest.json 的文件夹<input type="file" id="dayFolder" webkitdirectory multiple></label><p id="folderStatus" class="hint" role="status"></p><details><summary>从全天录接入</summary><p class="hint">在工程目录运行 <code>python tools/alldayrec_bridge.py --help</code>，从自己的全天录实例导出指定日期，然后在此选择导出文件夹。原系统的设备同步与实时转写可继续在自己的实例使用。</p></details>');
    form.parentNode.querySelector("#dayFolder").onchange = async e => {
      const status = document.getElementById("folderStatus");
      status.textContent = "正在核对清单和文件…";
      try {
        const sessions = await MemoryDayBundle.load(Array.from(e.target.files));
        for(const session of sessions) {
          const i = available.findIndex(prior=>prior.id===session.id);
          if(i<0) available.push(session); else available[i]=session;
        }
        changeData(sessions[0]);
        go("day"); toast("已打开 "+sessions.length+" 条录音记录。");
      } catch(error) {status.textContent=error.message;}
    };
  }
  let dayEntry = {};
  function openDay(mode="review", session=null, segmentId=null) {
    dayEntry={mode,sessionId:session?.id,segmentId};
    go("day");
    window.scrollTo(0,0);
    $("#heading").focus({preventScroll:true});
  }
  function openRecording(id, segmentId) {
    const next=available.find(item=>item.id===id);
    if(!next)return;
    changeData(next);
    if(segmentId || !next.pressure && !active.samples.length) {
      openDay("text",next,segmentId);
      return;
    }
    go(active.route);
    window.scrollTo(0,0);
    $("#heading").focus({preventScroll:true});
  }
  function render() {
    const preview = document.querySelector("#importForm audio");
    if(preview?.src){preview.pause();URL.revokeObjectURL(preview.src);}
    document.querySelector(".channels audio")?.pause();
    document.body.dataset.page = page;
    const oldLife=document.getElementById("lifeMount");
    if(oldLife)window.MemoryLife?.unmount?.(oldLife);
    window.MemoryBriefView?.unmount?.();
    window.MemoryPressureView?.unmount?.();
    const oldDay = document.getElementById("dayMount");
    if (oldDay) {
      oldDay.querySelectorAll("audio").forEach(a => a.pause());
      window.MemoryDay?.unmount?.(oldDay);
    }
    document.title = labels[page] + " · 诚实的身体";
    syncNavigation();
    const dateScope = page === "day" || page === "life";
    const options = dateScope
      ? available.filter((s,i)=>available.findIndex(a=>!!a.synthetic===!!s.synthetic)===i)
      : available;

    $("#dataset").innerHTML = options
      .map(
        (a, i) =>
          `<option value="${available.indexOf(a)}" ${(dateScope ? !!a.synthetic===!!data.synthetic : a===data) ? "selected" : ""}>${dateScope ? (a.synthetic ? "合成演示 · 全部录音" : "本机资料 · 全部录音") : x(a.title)}</option>`,
      )
      .join("");
    const origin=page==="import" ? "本机读取" : data.synthetic
      ? (data.pressure?.synthetic===false && page!=="day" ? "合成录音 · 导入压力" : "全合成演示")
      : page==="day" ? "本机资料" : data.kind==="board" ? "ESP32 物理实录" : "本机导入";
    const sourceChip=$("#sourceChip");
    sourceChip.textContent=origin;
    sourceChip.dataset.origin=data.synthetic?"demo":"local";
    const titles={life:"日记",pressure:"录音回顾",day:"全部录音",today:"资料库",timeline:"资料库",blind:"资料库",import:"资料库"};
    $("#viewTag").innerHTML=page==="pressure"?'<button type="button" class="back-to-life" data-go="life">‹ 日内回看</button>':titles[page];
    const dayDate = new Date(day+"T12:00:00+08:00");
    const prettyDate = new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"long",day:"numeric"}).format(dayDate);
    const possibleDays=E.days(data);
    $("#dateTag").innerHTML='<time datetime="'+x(day)+'">'+x(prettyDate)+'</time>'+(page!=="day" && possibleDays.length>1
      ? ' <select class="daypick" id="dayPick" aria-label="选择日期">'+possibleDays.map(d=>'<option '+(day===d?'selected':'')+'>'+x(d)+'</option>').join("")+'</select>':"");
    $("#heading").textContent = page === "pressure" ? data.title : page === "import" ? "用自己的录音" : labels[page];
    $("#dateTag").hidden = page==="import";
    $("#subtitle").textContent = {
      pressure:"",
      life:"",
      day:"",
      today:data.title,
      timeline:data.title,
      blind:"将同一场的候选片段打乱后回听、打分。",
      import:"",
    }[page];
    const control=$("#dataset");
    const controlLabel=dateScope?"切换资料":"切换录音";
    control.parentNode.toggleAttribute("hidden",page==="import" || (dateScope && options.length===1));
    document.querySelector('label[for="dataset"]').textContent=controlLabel;
    control.setAttribute("aria-label",controlLabel+"，当前为"+control.options[control.selectedIndex]?.textContent);
    $("#view").innerHTML = {
      life: () => '<div id="lifeMount"></div>',
      pressure: () => '<div id="pressureMount"></div>',
      day: () => '<div id="dayMount"></div>',
      today,
      timeline,
      blind: blindPage,
      import: importPage,
    }[page]();
    if(page==="life"){
      window.MemoryLife.mount($("#lifeMount"),{sessions:available,date:day,synthetic:!!data.synthetic,onOpenRecording:openRecording,onOpenDay:openDay});
    }
    if (page === "pressure") {
      window.MemoryBriefView.mount($("#pressureMount"), {data, day, onData(next) {
        const index = available.indexOf(data);
        if (index >= 0) available[index] = next;
        data = next;
        recalc();
        render();
      }});
      if(daily().some(s=>s.text && !s.untranscribed)){
        const open=document.createElement("button");
        open.className="transcript-entry";
        open.type="button";
        open.textContent="阅读本段完整转写 ›";
        open.onclick=()=>openDay("text",data);
        $("#pressureMount").querySelector(".brief-reading").after(open);
      }
    }
    if (page === "day") {
      window.MemoryDay.mount($("#dayMount"), {sessions: available, date: day, synthetic: !!data.synthetic, ...dayEntry, onDate(nextDay) {
        dayEntry={};
        const source = available.find(item => !!item.synthetic === !!data.synthetic && E.days(item).includes(nextDay));
        if (source && !E.days(data).includes(nextDay)) changeData(source);
        day = nextDay;
        recalc();
        render();
      }});
    }
    if (page === "import") attachImportOptions();
    if (["pressure","today","timeline"].includes(page)) {
      $("#view").insertAdjacentHTML("afterbegin", channelBar());
    } else if (data.warnings?.length && page !== "import") {
      const warn = document.createElement("p");
      warn.className = "alert";
      warn.textContent = data.warnings.join(" ");
      if (page === "pressure") $("#view").append(warn);
      else $("#view").prepend(warn);
    }
    stopButtons();
  }
  function rulesDialog() {
    openDialog(
      "调整挑选规则",
      `<form id="rulesForm" class="rules"><label>相对基线上升（BPM）<input type="number" name="delta" min="1" max="60" value="${rules.delta}" required></label><label>至少持续（秒）<input type="number" name="sustain" min="120" max="600" step="10" value="${rules.sustain}" required></label><p class="hint">基线取此前 10 分钟。更改参数将开启单独的一轮评分。</p><button class="primary">应用规则</button></form>`,
    );
  }
  function download(blob, name) {
    const a = document.createElement("a"),
      url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }
  function csvExport() {
    const history = read("completed", {}),
      headers = [
        "记录",
        "日期",
        "上升BPM",
        "持续秒",
        "听段秒",
        "数据类型",
        "看过推荐",
        "片段",
        "来源",
        "值得回看",
        "漏选备注",
      ];
    const rows = [headers];
    for (const h of Object.values(history))
      for (const b of h.items)
        rows.push([
          h.title,
          h.day,
          h.delta,
          h.sustain,
          h.clip,
          h.kind,
          h.seen ? "是" : "否",
          b.id,
          b.groups.map((g) => groups[g]).join("/"),
          b.vote ? "是" : "否",
          h.miss || "",
        ]);
    const protect = (v) => {
      const s = String(v ?? "");
      return (
        '"' +
        (/^[=+@\-\t\r]/.test(s) ? "'" : "") +
        s.replaceAll('"', '""') +
        '"'
      );
    };
    download(
      new Blob(
        ["\uFEFF" + rows.map((r) => r.map(protect).join(",")).join("\r\n")],
        { type: "text/csv;charset=utf-8" },
      ),
      "memory-review-ratings.csv",
    );
  }
  function snapshot() {
    const all = read("completed", {}),
      votes = round(),
      queue = result.blind;
    if (queue?.length && queue.every((b) => votes[b.id] !== undefined)) {
      all[key()] = {
        title: data.title,
        day,
        delta: rules.delta,
        sustain: rules.sustain,
        clip: rules.clipSeconds,
        kind: data.synthetic ? "合成" : "本机",
        seen: all[key()]?.seen ?? !!exposure[key()],
        miss: misses[key()],
        items: queue.map((b) => ({
          id: b.id,
          groups: b.groups,
          vote: votes[b.id],
        })),
      };
    } else delete all[key()];
    write("completed", all);
  }
  function exportCard(s, confirmed) {
    if (!s || s.untranscribed || (!s.self && !confirmed)) return;
    const c = chartModel(s, chartMinutes),
      canvas = document.createElement("canvas");
    canvas.width = 1024;
    const ctx = canvas.getContext("2d");
    function wrap(str, max) {
      const out = [];
      let ln = "";
      for (const ch of str) {
        if (ch === "\n" || (ln && ctx.measureText(ln + ch).width > max)) {
          out.push(ln);
          ln = "";
        }
        if (ch !== "\n") ln += ch;
      }
      if (ln) out.push(ln);
      return out;
    }
    ctx.font = '600 32px "Microsoft YaHei", sans-serif';
    const lines = wrap(s.text, 888);
    canvas.height = 375 + lines.length * 47;
    const h = canvas.height;
    ctx.fillStyle = "#f6f6ed";
    ctx.fillRect(0, 0, 1024, h);
    ctx.fillStyle = "#174a3e";
    ctx.fillRect(0, 0, 1024, 72);
    ctx.fillStyle = "#ffffff";
    ctx.font = '600 23px "Microsoft YaHei", sans-serif';
    ctx.fillText("诚实的身体  /  原句摘录卡", 48, 45);
    ctx.fillText(data.synthetic ? "合成示例" : "本机导入", 793, 45);
    ctx.fillStyle = "#3e6557";
    ctx.font = '21px "Microsoft YaHei", sans-serif';
    ctx.fillText(day + "  " + clock(s.start) + "  ·  上海时间", 50, 119);
    ctx.fillStyle = "#172f28";
    ctx.font = '600 32px "Microsoft YaHei", sans-serif';
    lines.forEach((l, i) => ctx.fillText(l, 50, 178 + 47 * i));
    const top = h - 177,
      left = 80,
      right = 964;
    ctx.fillStyle = "#4d625b";
    ctx.font = '18px "Microsoft YaHei", sans-serif';
    ctx.fillText("同期心率  ·  前后各 " + chartMinutes + " 分钟", 50, top - 5);
    if (c.pts.length) {
      const X = (t) => left + ((t - c.lo) / (c.hi - c.lo)) * (right - left),
        Y = (v) => h - 55 - ((v - c.floor) / (c.ceil - c.floor)) * 85;
      ctx.lineWidth = 2;
      for (const v of [c.floor, c.ceil]) {
        ctx.fillStyle = "#53675e";
        ctx.fillText(v, 35, Y(v) + 5);
        ctx.strokeStyle = "#c1cec0";
        ctx.beginPath();
        ctx.moveTo(left, Y(v));
        ctx.lineTo(right, Y(v));
        ctx.stroke();
      }
      ctx.strokeStyle = "#bb7245";
      ctx.beginPath();
      ctx.moveTo(X(c.center), h - 145);
      ctx.lineTo(X(c.center), h - 54);
      ctx.stroke();
      ctx.strokeStyle = "#24725b";
      let prev = null;
      for (const p of c.pts) {
        ctx.beginPath();
        if (prev && p.t - prev.t <= 45) ctx.moveTo(X(prev.t), Y(prev.bpm));
        else ctx.moveTo(X(p.t) - 1, Y(p.bpm));
        ctx.lineTo(X(p.t) + 1, Y(p.bpm));
        ctx.stroke();
        prev = p;
      }
      ctx.fillText(clock(c.lo), left, h - 21);
      ctx.textAlign = "right";
      ctx.fillText(clock(c.hi), right, h - 21);
    } else {
      ctx.fillText("这段时间没有带时间戳的心率采样。", 50, top + 65);
    }
    canvas.toBlob((b) => {
      if (b)
        download(
          b,
          "moment-" + day + "-" + clock(s.start).replaceAll(":", "") + ".png",
        );
    }, "image/png");
    dlg.close();
  }
  function beginCard() {
    const s = seg(focusId);
    if (!s || s.untranscribed) return;
    openDialog(
      "导出原句摘录卡",
      `<p>${x(s.text)}</p><p class="hint">卡片包含这句原话、时间、前后 ${chartMinutes} 分钟的心率和数据类型。</p>${s.self || data.synthetic ? "" : '<label><input type="checkbox" id="confirmVoice"> 我已回听并确认，所选原话仅包含我本人的发言。</label>'}<div class="actions spaced"><button class="primary" id="downloadCard" ${s.self || data.synthetic ? "" : "disabled"}>下载 PNG</button></div>`,
    );
  }
  document.addEventListener("click", (e) => {
    // Some mobile browsers send input and click without change on a track tap.
    if(e.target.id==="cueSeek"){jumpToCue(nearestCue(Number(e.target.value)));return;}
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-library-open")) {
      openLibrary(b);
      return;
    }
    if (b.hasAttribute("data-library-close")) {
      sheet.close("dismiss");
      return;
    }
    if (b.hasAttribute("data-close")) {
      dlg.close();
      return;
    }
    if (b.dataset.trial) {
      changeData(window.MemoryBriefSample);
      go(b.dataset.trial);
      window.scrollTo(0,0);
      $("#heading").focus({preventScroll:true});
      return;
    }
    if (b.dataset.read) { openDay("text",data,b.dataset.read); return; }
    if (b.dataset.hearAt !== undefined) {
      const offset = Number(b.dataset.hearAt);
      const first = daily()[0];
      if (first && Number.isFinite(offset)) play(first.id, {start:offset,end:Math.min(data.duration,offset+15)});
      return;
    }
    if (b.dataset.go) {
      if(b.dataset.go==="day")dayEntry={};
      if (sheet.open && sheet.contains(b)) sheet.close("navigate");
      go(b.dataset.go);
      window.scrollTo(0,0);
      $("#heading").focus({preventScroll:true});
      return;
    }
    if (b.dataset.select) {
      halt();
      focusId = b.dataset.select;
      render();
      if (matchMedia("(max-width:680px)").matches)
        document.querySelector(".detail")?.scrollIntoView({ block: "center" });
      return;
    }
    if (b.dataset.filter !== undefined) {
      halt();
      filter = b.dataset.filter;
      render();
      return;
    }
    if (b.dataset.play) {
      play(
        b.dataset.play,
        page === "blind"
          ? result.blind.find((q) => q.id === b.dataset.play)
          : null,
      );
      return;
    }
    if (b.dataset.vote) {
      const q = result.blind.find((q) => round()[q.id] === undefined);
      if (!q) return;
      halt();
      (ratings[key()] ??= {})[q.id] = b.dataset.vote === "yes";
      write("ratings", ratings);
      snapshot();
      render();
      return;
    }
    if (b.id === "downloadCard") {
      exportCard(seg(focusId), data.synthetic || $("#confirmVoice")?.checked);
      return;
    }
    const a = b.dataset.action;
    if (a === "boostBoard") { halt(); boostBoardAudio = !boostBoardAudio; render(); return; }
    if (a === "fullAudio") {
      const s = seg(focusId) || daily()[0];
      if (s) play(s.id, { start: 0, end: data.duration });
      return;
    }
    if (a === "save") {
      const k = data.id + "|" + focusId;
      saveSet[k] = !saveSet[k];
      write("saved", saveSet);
      render();
    }
    if (a === "rules") rulesDialog();
    if (a === "window")
      openDialog(
        "心率曲线的时间范围",
        `<div class="actions">${[5, 10, 15, 30].map((v) => `<button class="secondary" data-mins="${v}">前后 ${v} 分钟</button>`).join("")}</div>`,
      );
    if (b.dataset.mins) {
      chartMinutes = Number(b.dataset.mins);
      dlg.close();
      render();
    }
    if (a === "card") beginCard();
    if (a === "undoVote") {
      const ids = Object.keys(round());
      if (ids.length) {
        delete ratings[key()][ids.at(-1)];
        write("ratings", ratings);
        snapshot();
        halt();
        render();
      }
    }
    if (a === "csv") {
      snapshot();
      csvExport();
    }
    if (a === "format")
      openDialog(
        "可导入的记录格式",
        "<p>字幕可用 SRT 或 VTT，时间从录音起点算。身体数据中的绝对时间请带时区，例如 <code>2026-12-05T14:30:00+08:00</code>。</p><p>心率 CSV 表头 <code>timestamp,bpm</code>。运动、睡眠区间使用 <code>type,start,end</code>，类型为 <code>exercise</code>、<code>walking</code>、<code>sleep</code>。</p><p>整场活动的平均心率只能用于活动说明。</p>",
      );
    if (b.id === "example") {
      if(sheet.open){
        exampleFromLibrary=!!window.MemoryExample;
        sheet.close("example");
      }
      if (window.MemoryExample) {
        openDialog(
          "日程助理示例",
          '<iframe title="日程助理交互示例" style="width:100%;height:66vh;border:0"></iframe>',
        );
        const frame = dlg.querySelector("iframe");
        frame.srcdoc = window.MemoryExample;
      } else window.open("examples/assistant.html", "_blank", "noopener");
    }
  });
  function jumpToCue(s) {
    if(!s)return;
    halt();
    filter=search="";
    focusId=s.id;
    render();
    $("#cueSeek")?.focus({preventScroll:true});
  }
  document.addEventListener("keydown",e=>{
    if(e.target.id!=="cueSeek")return;
    const items=daily().sort((a,b)=>a.start-b.start);
    const i=items.findIndex(s=>s.id===focusId);
    const key={ArrowLeft:i-1,ArrowDown:i-1,ArrowRight:i+1,ArrowUp:i+1,Home:0,End:items.length-1}[e.key];
    if(!Number.isInteger(key))return;
    e.preventDefault();
    jumpToCue(items[Math.max(0,Math.min(items.length-1,key))]);
  });
  function nearestCue(value) {
    return daily().reduce((best,s)=>!best || Math.abs(s.start-value)<Math.abs(best.start-value)?s:best,null);
  }
  document.addEventListener("input", (e) => {
    if(e.target.id==="cueSeek"){
      const s=nearestCue(Number(e.target.value));
      if(s) {
        e.target.setAttribute("aria-valuetext",clock(s.start));
        const ticks=document.querySelectorAll(".rail .tick");
        daily().forEach((item,i)=>ticks[i]?.classList.toggle("active",item.id===s.id));
      }
    }
    if (e.target.id === "search") {
      const pos = e.target.selectionStart;
      search = e.target.value;
      render();
      const el = $("#search");
      el.focus();
      try {
        el.setSelectionRange(pos, pos);
      } catch {}
    }
    if (e.target.id === "miss") {
      misses[key()] = e.target.value;
      write("misses", misses);
      snapshot();
    }
  });
  document.addEventListener("change", (e) => {
    if(e.target.id==="cueSeek"){jumpToCue(nearestCue(Number(e.target.value)));return;}
    if (e.target.id === "dataset") {
      changeData(available[Number(e.target.value)]);
      const nextView = page === "import" || (page === "blind" && !result.blind.length) || (data.kind === "board" && !["pressure","day"].includes(page)) ? "timeline" : page;
      go(nextView);
    }
    if (e.target.id === "dayPick") {
      halt();
      day = e.target.value;
      if (bundledIds.has(data.id))
        write(sourcePreference, { id: data.id, day });
      filter = "";
      recalc();
      render();
    }
    if (e.target.id === "confirmVoice")
      $("#downloadCard").disabled = !e.target.checked;
  });
  document.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.id === "rulesForm") {
      rules.delta = Number(f.elements.delta.value);
      rules.sustain = Number(f.elements.sustain.value);
      write("rules", rules);
      halt();
      recalc();
      dlg.close();
      render();
      return;
    }
    if (f.id !== "importForm") return;
    f.querySelector("audio")?.pause();
    const msg = $("#importMsg"),
      btn = f.querySelector('[type="submit"]');
    btn.disabled = true;
    msg.textContent = "正在本机读取文件…";
    try {
      const v = f.elements;
      let subtitles = v.subtitles.files[0];
      if (!subtitles && v.autoASR?.checked) {
        msg.textContent = "本机模型正在转写，长录音可能需要几分钟…";
        const result = await fetch("/api/local/transcribe", {method:"POST",headers:{"Content-Type":"application/octet-stream"},body:v.audio.files[0]});
        const body = await result.text();
        if (!result.ok) throw new Error(body.slice(0,350));
        subtitles = new File([body], "local.srt", {type:"text/plain"});
      }
      let next = await E.importSession({
        audio: v.audio.files[0],
        zone: "+08:00",
        subtitles,
        heart: v.heart.files[0],
        intervals: v.intervals.files[0],
        start: v.start.value,
        title: v.title.value,
        self: v.self.checked,
      });
      if (v.pressure?.files[0]) {
        try {
          next = await MemoryPressure.importCsv(v.pressure.files[0], next, {scaleMax:Number(v.stressScale.value),unit:"分",source:"本机导入的设备评分"});
        } catch (error) {
          if (next.audioUrl?.startsWith("blob:")) URL.revokeObjectURL(next.audioUrl);
          throw error;
        }
      }
      if(!f.isConnected) {
        if(next.audioUrl?.startsWith("blob:")) URL.revokeObjectURL(next.audioUrl);
        return;
      }
      const prior = available.findIndex((s) => s.id === next.id);
      if (prior >= 0 && available[prior].audioUrl?.startsWith("blob:")) URL.revokeObjectURL(available[prior].audioUrl);
      if (prior >= 0) available[prior] = next;
      else available.push(next);
      changeData(next);
      go(active.route);
      window.scrollTo(0,0);
      $("#heading").focus({preventScroll:true});
      toast("已导入这场记录。");
    } catch (error) {
      msg.textContent = error.message || "文件读取失败。";
      btn.disabled = false;
    }
  });
  window.addEventListener("hashchange", () => {
    if(sheet.open)sheet.close("navigate");
    const visit=history.state;
    if(visit?.source){
      const prior=available.find(s=>s.id===visit.source);
      if(prior && prior!==data)changeData(prior);
      if(E.days(data).includes(visit.date) && day!==visit.date){day=visit.date;recalc();}
      dayEntry=visit.entry || {};
    }
    go(location.hash.slice(1) || (data.synthetic?"life":"pressure"), false);
  });
  dlg.addEventListener("close",()=>{
    if(exampleFromLibrary){
      exampleFromLibrary=false;
      $("#nav [data-library-open]").focus({preventScroll:true});
    }
  });
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) {
      const r = dlg.getBoundingClientRect();
      if (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      )
        dlg.close();
    }
  });
  // The single-file preview embeds this workspace in a local frame.
  // Only accept fixed navigation events from its direct parent. No files cross it.
  if(parent!==window) window.addEventListener("message",e=>{
    if(e.source!==parent)return;
    if(e.data==="honest-body:pause"){
      halt();
      document.querySelectorAll("audio").forEach(a=>a.pause());
      window.MemoryBriefView?.pause?.();
      window.MemoryPressureView?.pause?.();
      window.MemoryDay?.pause?.($("#dayMount"));
    } else if(e.data==="honest-body:#import" || e.data==="honest-body:#life"){
      const target=e.data.split("#")[1];
      if(page!==target)go(target);
      window.scrollTo(0,0);
    }
  });
  setupNavigation();
  sheet.addEventListener("cancel",()=>{sheet.returnValue="dismiss";});
  sheet.addEventListener("click",event=>{
    if(event.target!==sheet)return;
    const rect=sheet.getBoundingClientRect();
    if(event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom)
      sheet.close("dismiss");
  });
  sheet.addEventListener("keydown",event=>{
    if(event.key!=="Tab")return;
    const buttons=[...sheet.querySelectorAll("button:not(:disabled)")];
    const first=buttons[0],last=buttons.at(-1);
    if(event.shiftKey && document.activeElement===first){event.preventDefault();last.focus();}
    else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first.focus();}
  });
  sheet.addEventListener("close",()=>{
    sheetTrigger?.setAttribute("aria-expanded","false");
    if(sheet.returnValue==="navigate")$("#heading").focus({preventScroll:true});
    else if(!dlg.open)sheetTrigger?.focus({preventScroll:true});
    sheetTrigger=null;
  });
  $(".studio-skip").addEventListener("click",event=>{
    event.preventDefault();
    $("#mainContent").focus();
  });
  $(".studio-brand").addEventListener("click",event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    event.preventDefault();go("life");window.scrollTo(0,0);$("#heading").focus({preventScroll:true});
  });
  const lastSource = read(sourcePreference, null),
    priorSource = available.find((s) => s.id === lastSource?.id);
  if (priorSource) {
    data = priorSource;
    day = E.days(priorSource).includes(lastSource.day)
      ? lastSource.day
      : priorSource.date;
  }
  recalc();
  go(
    document.body.dataset.entry || location.hash.slice(1) || (data.synthetic ? "life" : "pressure"),
    false,
  );
})();
