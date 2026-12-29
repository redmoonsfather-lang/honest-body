(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const { duration, segments, pressure, heart, waveform } = window.honestBodySample;
  const peaks = segments.filter(s => s.peak !== undefined);
  const audio = $("audio"), seek = $("seek"), canvas = $("waveform");
  const context = canvas.getContext("2d");
  const zh = {
    researcher:"研究员", designer:"设计师", play:"播放", pause:"暂停", resume:"继续",
    start:"从句首播放", retry:"重试", score:"分", second:"秒", peak:"高点",
    position:"跳到录音时间", playing:"播放中", focus:"原话", done:"已播完", single:"重听原话",
    title:"诚实的身体 · Honest Body | 回听演示"
  };
  const en = {
    brand:"Honest Body", heading:"Who promised a Friday retest?",
    own:"Use my audio · 中文", pressureTab:"Stress", heartTab:"Heart rate", audioTab:"Search",
    hrLabel:"Synthetic HR · BPM", hrLevel:"Baseline 70 → 85", hrPlay:"Hear a sentence from this interval",
    find:"Search the transcript", hearMatch:"Play the first match", download:"Sample ZIP",
    intro:"Tap peak 3 to hear the promise. No wearable? Search the transcript.",
    meeting:"Back button usability test", sample:"Synthetic demo", stress:"Stress score", units:"0–3 scale",
    playAll:"Play all", restart:"From start", summary:"Summary",
    overview:"Two people missed the back button. The team will pin it to the top left and run the test again on Friday.",
    quotes:"What they said", transcript:"Full transcript", more:"Try importing the sample files",
    moreText:"Unzip both recordings, subtitles and separate sensor files. Follow the included guide in the Chinese workspace.",
    studio:"Chinese workspace", privacy:"All speech, transcripts and readings are synthetic. No sign-in or upload. Timing alone cannot establish emotions or causes.",
    guide:"Guide", feedback:"Feedback", error:"Audio unavailable. Try again or open the file.", openAudio:"Open audio",
    researcher:"Researcher", designer:"Designer", play:"Play", pause:"Pause", resume:"Resume",
    start:"Play from sentence start", retry:"Retry", score:"", second:"s", peak:"Peak",
    position:"Seek through the recording", playing:"Playing", focus:"Quote", done:"Finished", single:"Replay",
    title:"Honest Body · 诚实的身体 | Interactive audio timeline"
  };
  for (const node of document.querySelectorAll("[data-copy]")) zh[node.dataset.copy] = node.textContent;
  const url = new URL(location.href);
  const requested = url.searchParams.get("lang");
  let lang = ["en", "zh"].includes(requested) ? requested : (/^zh/i.test(navigator.language) ? "zh" : "en");
  const modes = ["pressure","heart","audio"];
  let mode = modes.includes(url.searchParams.get("mode")) ? url.searchParams.get("mode") : "pressure";
  let copy, rows = [], pins = [], single = null, finished = false, playing = false;
  let position = 0, pending = null, frame = 0, version = 0, caption = "";
  const percent = t => (t / duration * 100) + "%";
  const clock = t => "0:" + String(Math.floor(t)).padStart(2, "0");
  const precise = t => clock(t) + t.toFixed(2).slice(-3).replace(/0+$/, "").replace(/\.$/, "");
  // Hold the last subtitle across the short pauses between turns.
  const current = () => single || (finished || (!playing && !position) ? null :
    segments.findLast(s => position >= s.start) || segments[0]);
  const points = pressure.map(([time, value]) => [(time * 600 / duration).toFixed(2), (150 - value * 50).toFixed(2)]);
  const curve = "M" + points.map(p => p.join(",")).join("L");
  $("curve").setAttribute("d", curve);
  $("fill").setAttribute("d", curve + "L600,150H0Z");
  for (const t of [10,20,30,40]) {
    const tick = document.createElement("span");
    tick.textContent = clock(t);
    tick.style.left = percent(t);
    document.querySelector(".axis").append(tick);
  }

  function drawWave() {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    const samples = waveform[lang], count = Math.min(samples.length, Math.floor(width / 3));
    const cursor = position / duration * width;
    for (let i = 0; i < count; i++) {
      const start = Math.floor(i * samples.length / count), end = Math.floor((i + 1) * samples.length / count);
      const amplitude = Math.max(...samples.slice(start, end));
      const h = 2 + (height - 8) * amplitude / 100;
      const x = (i + .5) * width / count;
      context.fillStyle = x < cursor ? "#d2f4a9" : "#a8c6b9";
      context.fillRect(x - 1, (height - h) / 2, 2, h);
    }
    context.fillStyle = "white";
    context.fillRect(Math.min(width - 2, cursor), 0, 2, height);
  }

  function makeRow(s, numbered) {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "row";
    row.dataset.start = s.start;
    row.innerHTML = '<span class="copy"><span class="meta"></span><span class="words"></span></span>' +
      '<span class="row-play"><svg aria-hidden="true"><use href="#play"/></svg></span>';
    const info = row.querySelector(".meta");
    function field(value, className) {
      const span = document.createElement("span");
      span.textContent = value;
      if (className) span.className = className;
      info.append(span);
    }
    if (numbered) field(peaks.indexOf(s) + 1, "number");
    field(copy[s.speaker]);
    field(precise(numbered ? s.peak : s.start));
    if (numbered) field(lang === "en" ? "Score " + s.score.toFixed(2) : s.score.toFixed(2) + " 分");
    row.querySelector(".words").textContent = s[lang];
    row.addEventListener("click", () => toggleSegment(s));
    rows.push({ row, s, icon:row.querySelector("use") });
    return row;
  }

  const pick = segments[heart.index];
  const hrX = t => (t + 660) / 1200 * 600;
  $("bpmLine").setAttribute("d", "M" + heart.points.map(([t,bpm]) => hrX(t)+","+(88-(bpm-70)*4.4)).join("L"));
  $("period").setAttribute("x",hrX(heart.rise.start));
  $("period").setAttribute("width",hrX(heart.rise.end)-hrX(heart.rise.start));
  const instructions = {
    zh: {
      pressure:[zh.intro, zh.quotes, "高点来自一份独立的压力表。录音和心率都不会生成压力分数。"],
      heart:["点「听时段内的一句」，再听它的前后文。","同期原话与上下文","15:10 至 15:12，心率持续升高。录音只覆盖其中 46 秒。按承诺等文字线索选句，无法据此判断原因。"],
      audio:["试搜「周五」，也可以改搜「返回键」。","搜索结果","只用录音与字幕即可搜索。没有字幕时，仍可在工作台拖动进度回听。"]
    },
    en: {
      pressure:[en.intro, en.quotes, "An independent stress file supplies the peaks. Audio and heart rate never generate a stress score."],
      heart:["Play a sentence from the interval, then listen to what came before and after.","Nearby sentences","Heart rate rose from 15:10 to 15:12. The recording covers 46 seconds of that interval. Wording helps pick a sentence. Timing does not tell us why."],
      audio:["Try “Friday” or search for “back button”.","Search results","Search uses audio and subtitles only. With audio alone you can still scrub through the recording in the workspace."]
    }
  };
  let matches=[];
  function showResults() {
    const word = $("find").value.trim().toLowerCase();
    matches=segments.filter(s=>(s[lang]+" "+copy[s.speaker]).toLowerCase().includes(word));
    $("hits").textContent = lang==="zh" ? (matches.length ? "找到 "+matches.length+" 句" : "没有匹配的句子，换个词试试。") :
      (matches.length ? matches.length + (matches.length===1?" match":" matches") : "No matches. Try another word.");
    $("hearMatch").disabled=!matches.length;
    rows=rows.filter(({row})=>!$("quotes").contains(row));
    $("quotes").replaceChildren(...matches.map(s=>makeRow(s,false)));
    caption="";
    refresh();
  }
  $("find").addEventListener("input",showResults);
  $("hearMatch").addEventListener("click",()=>{if(matches.length)toggleSegment(matches[0]);});
  $("hearInterval").addEventListener("click",()=>toggleSegment(pick));
  function renderLocale() {
    copy = lang === "zh" ? zh : en;
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.title = copy.title;
    for (const node of document.querySelectorAll("[data-copy]")) node.textContent = copy[node.dataset.copy];
    for (const button of document.querySelectorAll("[data-lang]")) {
      button.setAttribute("aria-pressed", button.dataset.lang === lang);
    }
    for (const button of document.querySelectorAll("[data-mode]")) button.setAttribute("aria-pressed",button.dataset.mode===mode);
    $("stressPanel").hidden = mode!=="pressure";
    $("heartPanel").hidden = mode!=="heart";
    $("audioPanel").hidden = mode!=="audio";
    const [instruction, quotes,scope]=instructions[lang][mode];
    document.querySelector("[data-copy=intro]").textContent=instruction;
    $("quotesTitle").textContent=quotes;
    $("scope").textContent=scope;
    $("guide").href = "https://github.com/redmoonsfather-lang/honest-body" +
      (lang === "en" ? "/blob/main/README.en.md" : "#readme");
    $("raw").href = "media/meeting-" + lang + ".mp3";
    audio.src = $("raw").href;
    seek.max = duration;
    seek.setAttribute("aria-label", copy.position);
    rows = [];
    pins = peaks.map((s, index) => {
      const pin = document.createElement("button");
      pin.className = "pin";
      pin.type = "button";
      const label = document.createElement("span");
      label.textContent = index + 1;
      pin.append(label);
      pin.style.left = percent(s.peak);
      pin.style.top = (1 - s.score / 3) * 100 + "%";
      pin.addEventListener("click", event => { event.stopPropagation(); toggleSegment(s); });
      return pin;
    });
    $("markers").replaceChildren(...pins);
    $("quotes").replaceChildren();
    if (mode==="pressure") $("quotes").replaceChildren(...peaks.map(s => makeRow(s, true)));
    if (mode==="heart") {
      const neighbors=segments.slice(heart.index-1, heart.index+2);
      $("quotes").replaceChildren(...neighbors.map(s => {
        const row=makeRow(s,false);
        if(s===pick) {
          const tag=document.createElement("span");
          tag.className="candidate";
          tag.textContent=lang==="zh"?"时段候选":"Suggested";
          row.querySelector(".meta").prepend(tag);
        }
        return row;
      }));
    }
    if(mode==="audio") {
      $("find").value=$("find").placeholder=lang==="zh"?"周五":"Friday";
      showResults();
    }
    $("all").replaceChildren(...segments.map(s => makeRow(s, false)));
    caption = "";
    refresh();
  }

  // The highlighted band is the spoken sentence. The pin is the instant of the peak.
  function refresh() {
    const s = current();
    const key = [s?.start, playing, finished, single?.start, $("error").hidden].join("-");
    if (caption !== key) {
      caption = key;
      $("toggle").querySelector("use").setAttribute("href", playing ? "#pause" : "#play");
      $("toggle").querySelector("span").textContent = !$("error").hidden ? copy.retry :
        playing ? copy.pause : (finished && single) ? copy.single :
        (position > 0 && !finished) ? copy.resume : copy.playAll;
      for(const [id,target,label] of [["hearInterval",pick,copy.hrPlay],["hearMatch",matches[0],copy.hearMatch]]) {
        const active=playing && single===target;
        $(id).querySelector("use").setAttribute("href",active?"#pause":"#play");
        $(id).querySelector("span").textContent=active ? copy.pause : label;
      }
      $("restart").hidden = position === 0 && !playing && !single;
      const segment = $("segment");
      segment.hidden = !s;
      if (s) {
        segment.style.left = percent(s.start);
        segment.style.width = percent(s.end - s.start);
      }
      $("captionLabel").textContent = s ? [copy[s.speaker], precise(s.start), playing ? copy.playing :
        finished ? copy.done : copy.focus].join(" · ") : copy.summary;
      $("captionText").textContent = s ? s[lang] : copy.overview;
      for (const [i, pin] of pins.entries()) {
        const p = peaks[i];
        pin.classList.toggle("is-current", p === s);
        const action = single === p && playing ? copy.pause : copy.start;
        pin.setAttribute("aria-label", [copy.peak + " " + (i+1), precise(p.peak), action, p[lang]].join(", "));
      }
      for (const { row, s:target, icon } of rows) {
        row.classList.toggle("is-current", s === target);
        const pause = target === single && playing;
        icon.setAttribute("href", pause ? "#pause" : "#play");
        row.setAttribute("aria-label", [pause ? copy.pause : copy.start, copy[target.speaker],
          precise(target.start), target[lang]].join(", "));
      }
    }
    $("elapsed").textContent = clock(position);
    $("line").hidden = position === 0;
    $("line").style.left = percent(position);
    seek.value = position;
    seek.setAttribute("aria-valuetext", precise(position) + " / " + clock(duration));
    drawWave();
  }

  function stop() {
    version++;
    playing = false;
    cancelAnimationFrame(frame);
    audio.pause();
  }
  function finish() {
    stop();
    position = single ? single.end : duration;
    finished = true;
    refresh();
  }
  function update() {
    if (!playing || pending !== null || audio.seeking) return;
    position = Math.min(audio.currentTime, duration);
    if (single && position >= single.end) finish();
    else refresh();
  }
  function tick() {
    update();
    if (playing) frame = requestAnimationFrame(tick);
  }
  function failed() {
    stop();
    pending = null;
    $("error").hidden = false;
    refresh();
  }
  function seekTo(t) {
    position = t;
    pending = t;
    if (audio.readyState >= 1) {
      audio.currentTime = t;
      pending = null;
    }
  }
  function start(at, clip) {
    stop();
    const token = version;
    $("error").hidden = true;
    if (audio.error) audio.load();
    single = clip;
    finished = false;
    playing = true;
    seekTo(at);
    refresh();
    // Keep play() inside the originating user gesture on touch browsers.
    audio.play().catch(() => { if (version === token) failed(); });
    frame = requestAnimationFrame(tick);
  }
  function toggleSegment(s) {
    if (playing && single === s) { stop(); refresh(); }
    else start(s.start, s);
  }
  $("toggle").addEventListener("click", () => {
    if (playing) { stop(); refresh(); }
    else if (finished) start(single?.start ?? 0, single);
    else start(position >= duration ? 0 : position, single);
  });
  $("restart").addEventListener("click", () => start(0, null));
  $("plot").addEventListener("click", event => {
    const bounds = $("plot").getBoundingClientRect();
    const t = (event.clientX - bounds.left) * duration / bounds.width;
    const closest = peaks.reduce((a, b) => Math.abs(a.peak - t) < Math.abs(b.peak - t) ? a : b);
    toggleSegment(closest);
  });
  seek.addEventListener("input", () => {
    single = null;
    finished = false;
    seekTo(Number(seek.value));
    refresh();
  });
  seek.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      seek.value = position + (e.key === "ArrowLeft" ? -1 : 1);
      seek.dispatchEvent(new Event("input"));
    }
  });
  audio.addEventListener("loadedmetadata", () => { if (pending !== null) seekTo(pending); });
  audio.addEventListener("timeupdate", update);
  audio.addEventListener("ended", () => { if (playing) finish(); });
  audio.addEventListener("pause", () => {
    if (playing && audio.paused && !audio.ended && pending === null) { stop(); refresh(); }
  });
  audio.addEventListener("error", () => { if (audio.error) failed(); });
  for (const button of document.querySelectorAll("[data-lang]")) {
    button.addEventListener("click", () => {
      if (button.dataset.lang === lang) return;
      stop();
      lang = button.dataset.lang;
      url.searchParams.set("lang", lang);
      if (location.protocol !== "file:") history.replaceState(null, "", url);
      $("error").hidden = true;
      if (single) position = single.start;
      finished = false;
      pending = position;
      renderLocale();
    });
  }
  for(const button of document.querySelectorAll("[data-mode]")) {
    button.addEventListener("click",()=>{
      if(mode===button.dataset.mode) return;
      stop();
      mode=button.dataset.mode;
      url.searchParams.set("mode",mode);
      if(location.protocol !== "file:") history.replaceState(null,"",url);
      position=0; single=null; finished=false; pending=null;
      $("error").hidden=true;
      $("transcript").open=false;
      renderLocale();
    });
  }
  renderLocale();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(drawWave).observe(canvas);
  else window.addEventListener("resize", drawWave);
})();
