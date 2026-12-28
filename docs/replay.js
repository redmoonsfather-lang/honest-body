(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const { duration, segments, pressure, waveform } = window.honestBodySample;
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
    brand:"Honest Body", heading:"What was said when stress peaked?",
    intro:"Tap a number on the curve to hear the sentence from the start.",
    meeting:"Back button usability test", sample:"Synthetic demo", stress:"Stress score", units:"0–3 scale",
    playAll:"Play all", restart:"From start", summary:"Summary",
    overview:"Two people missed the back button. The team will pin it to the top left and run the test again on Friday.",
    quotes:"What they said", transcript:"Full transcript", more:"See the whole day",
    moreText:"Explore the day’s timeline, replay other recordings or turn a quote into a task.",
    studio:"Full demo in Chinese", privacy:"All speech, transcripts and scores are synthetic. No sign-in or uploads. The timeline matches timestamps and cannot tell you what caused a change in stress.",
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

  function renderLocale() {
    copy = lang === "zh" ? zh : en;
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.title = copy.title;
    for (const node of document.querySelectorAll("[data-copy]")) node.textContent = copy[node.dataset.copy];
    for (const button of document.querySelectorAll("[data-lang]")) {
      button.setAttribute("aria-pressed", button.dataset.lang === lang);
    }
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
    $("quotes").replaceChildren(...peaks.map(s => makeRow(s, true)));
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
  renderLocale();
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(drawWave).observe(canvas);
  else window.addEventListener("resize", drawWave);
})();
