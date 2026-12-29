(function (root, factory) {
  const engine = factory();
  root.MemoryEngine = engine;
  if (typeof module !== "undefined" && module.exports) module.exports = engine;
})(globalThis, function () {
  "use strict";
  const BASE = 600;
  const GAP = 45;
  const STATES = ["beforeSleep", "afterWake", "exercise", "afterExercise", "response", "calm"];
  const numeric = (value) => typeof value === "number" && Number.isFinite(value);
  const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
  function median(numbers) {
    const sorted = numbers.slice().sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }
  function dayAt(data, second) {
    const time = data.startMs + second * 1000;
    if (numeric(data.utcOffsetMinutes)) {
      return new Date(time + data.utcOffsetMinutes * 60000).toISOString().slice(0, 10);
    }
    const date = new Date(time);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")].join("-");
  }
  function days(data) {
    return [...new Set([data.date || dayAt(data, 0), ...data.segments.map(s => dayAt(data, s.start))])].sort();
  }
  // Duplicate sample timestamps are one observation. No value is imputed across a gap.
  function normalizeHeart(input) {
    const buckets = new Map();
    for (const {t, bpm} of input || []) {
      if (!numeric(t) || !numeric(bpm) || bpm <= 0 || bpm > 300) continue;
      if (!buckets.has(t)) buckets.set(t, []);
      buckets.get(t).push(bpm);
    }
    return [...buckets].map(([t, values]) => ({t, bpm: median(values)})).sort((a,b) => a.t-b.t);
  }
  function lower(points, time) {
    let a = 0, b = points.length;
    while (a < b) {
      const m = Math.floor((a + b) / 2);
      if (points[m].t < time) a = m + 1;
      else b = m;
    }
    return a;
  }
  function covered(points, from, to) {
    if (points.length < 2 || points[0].t > from + GAP || points.at(-1).t < to - GAP) return false;
    return points.every((p, i) => i === 0 || p.t - points[i-1].t <= GAP);
  }
  function overlap(a, b, x, y) { return a < y && b > x; }
  function moving(intervals, start, end) {
    return intervals.some(i => (i.type === "exercise" || i.type === "walking") && overlap(start,end,i.start,i.end));
  }
  function motionFreeSamples(points, intervals) {
    return points.filter(p => !moving(intervals, p.t, p.t + 0.001));
  }
  function episodes(points, intervals, delta, sustain) {
    const result = [];
    // Test every observed onset. A ten-second grid misses a two-minute rise
    // whose first sample falls just after a grid boundary. Maintain the sorted
    // preceding window incrementally instead of sorting it at every tick.
    const history=[];
    let left=0, lastGap=-1, skipUntil=-1;
    function rank(value) {
      let lo=0, hi=history.length;
      while(lo<hi) {
        const mid=(lo+hi)>>>1;
        if(history[mid]<value)lo=mid+1;
        else hi=mid;
      }
      return lo;
    }
    for (let i = 0; i < points.length; i++) {
      const first=points[i];
      if(i>0) {
        const prior=points[i-1];
        history.splice(rank(prior.bpm),0,prior.bpm);
        if(first.t-prior.t>GAP) lastGap=i;
      }
      while(left<i && points[left].t<first.t-BASE) {
        history.splice(rank(points[left].bpm),1);
        left++;
      }
      if(i<=skipUntil || history.length<2 || lastGap>left || points[left].t>first.t-BASE+GAP) continue;
      const mid=history.length>>>1;
      const base=history.length%2 ? history[mid] : (history[mid-1]+history[mid])/2;
      if (first.bpm - base < delta) continue;
      let last = i;
      while (last + 1 < points.length && points[last+1].t - points[last].t <= GAP
             && points[last+1].bpm - base >= delta
             && !moving(intervals, points[last].t, points[last+1].t + 0.001)) last++;
      if (points[last].t - first.t < sustain || moving(intervals, first.t, points[last].t + 0.001)) continue;
      const amount = median(points.slice(i, last + 1).map(p => p.bpm)) - base;
      result.push({start:first.t, end:points[last].t, base, amount});
      skipUntil = last;
    }
    return result;
  }
  function soundScore(segment) {
    const str = segment.text || "";
    let score = 0;
    if (/(我来|我负责|我会|我答应|我记下|交给我|由我|答应|约定|承诺|待办)/.test(str)) score += 3;
    if (/(谁|哪[个些一]|为什么|怎么|是否|能不能|确认一下|再问|[？?])/.test(str)) score += 2;
    if (/([0-9]+|[一二三四五六七八九十]+[天份组次周个点分钟])/u.test(str)) score++;
    if (/\b(i['’]ll|i will|i promise|i can take|let me|i agree)\b/i.test(str)) score+=3;
    if (/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|deadline)\b/i.test(str)) score++;
    if (segment.soundRise === true) score++;
    return score;
  }
  function hash(text) {
    let value = 2166136261;
    for (const c of String(text)) value = Math.imul(value ^ c.charCodeAt(0), 16777619);
    value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
    value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
    return (value ^ (value >>> 16)) >>> 0;
  }
  function analyze(data, options = {}) {
    const delta = clamp(Number(options.delta) || 12, 1, 80);
    const sustain = clamp(Number(options.sustain) || 120, 120, 900);
    const count = clamp(Math.floor(Number(options.perGroup) || 3), 1, 12);
    const seconds = clamp(Number(options.clipSeconds) || 12, 2, 60);
    const date = options.date || data.date || dayAt(data, 0);
    const intervals = (data.intervals || []).filter(i => numeric(i.start) && numeric(i.end) && i.end > i.start);
    const raw = normalizeHeart(data.heart);
    const hr = motionFreeSamples(raw, intervals);
    const rises = episodes(hr, intervals, delta, sustain);
    const byId = Object.create(null);
    const rows = data.segments.filter(s => dayAt(data, s.start) === date).slice().sort((a,b) => a.start - b.start);
    const speech = rows.filter(s => !s.untranscribed && s.end > s.start && (s.text || "").trim());
    for (const s of rows) {
      const point = s.start;
      const center = (s.start + s.end) / 2;
      const baseline = hr.slice(lower(hr, point - BASE), lower(hr, point));
      const nearby = hr.slice(lower(hr, point - 60), lower(hr, point + 60.001));
      const during = raw.slice(lower(raw,s.start), lower(raw,s.end + 0.001));
      const hasBaseline = covered(baseline, point - BASE, point) && !moving(intervals, point - BASE, point);
      const stableCoverage = covered(nearby, point - 60, point + 60) && !moving(intervals, point - 60, point + 60);
      const base = hasBaseline ? median(baseline.map(a => a.bpm)) : null;
      const rise = rises.find(r => overlap(s.start,s.end,r.start,r.end + 0.001));
      const flags = new Set();
      for (const i of intervals) {
        if (i.type === "sleep") {
          if (point >= i.start - 3600 && point < i.start) flags.add("beforeSleep");
          if (point >= i.end && point < i.end + 3600) flags.add("afterWake");
        } else if (i.type === "exercise" || i.type === "walking") {
          if (overlap(s.start,s.end,i.start,i.end)) flags.add("exercise");
          if (point >= i.end && point < i.end + 3600) flags.add("afterExercise");
        }
      }
      if (rise && !flags.has("exercise")) flags.add("response");
      else if (hasBaseline && stableCoverage && !flags.has("exercise")
               && nearby.every(p => Math.abs(p.bpm - base) <= Math.min(5, delta / 2))) flags.add("calm");
      const windowStart = s.audioUrl ? s.start : clamp(center - seconds/2, 0, Math.max(0,data.duration - seconds));
      const windowEnd = Math.min(windowStart + seconds, data.duration, s.audioUrl ? s.start + (s.clipDuration || 0) : Infinity);
      const amount = rise ? rise.amount : (during.length && base !== null ? median(during.map(p=>p.bpm))-base : null);
      const reason = flags.has("response") ? `连续 ${Math.round(rise.end-rise.start)} 秒高于此前十分钟基线，时段心率中位数高出 ${Math.round(rise.amount)} 次/分。`
        : flags.has("exercise") ? "这段话与已记录的活动时段重合。"
        : flags.has("calm") ? "附近两分钟的心率采样均接近此前十分钟的个人基线。"
        : hasBaseline && stableCoverage ? "采样覆盖可用，本段未达到持续升高或平稳条件。" : "此处的连续心率覆盖不足。";
      byId[s.id] = {stateKeys:[...flags], audioScore:soundScore(s), meanBpm:during.length ? Math.round(during.reduce((n,p)=>n+p.bpm,0)/during.length) : null,
        delta:amount, baseline:rise ? rise.base : base, reason, windowStart, windowEnd, rise:rise || null,
        comparable:!flags.has("exercise") && (!!rise || (hasBaseline && stableCoverage))};
    }
    const seed = data.id + "|" + date;
    const key = (name,s) => hash(seed + "|" + name + "|" + s.id);
    const uniqueWindows = [];
    for (const s of speech) {
      const v = byId[s.id], previous = uniqueWindows.at(-1);
      if (v.windowEnd-v.windowStart < seconds - 0.01 || !(s.audioUrl || data.audioUrl)) continue;
      if (!previous || v.windowStart >= byId[previous.id].windowEnd) uniqueWindows.push(s);
    }
    const common = uniqueWindows.filter(s => byId[s.id].comparable);
    const pool = common.length ? common : uniqueWindows.filter(s => !byId[s.id].stateKeys.includes("exercise"));
    const rank = (getScore) => pool.slice().sort((a,b) => getScore(b)-getScore(a) || key("tie",a)-key("tie",b));
    const choose = ranked => {
      const picks = [];
      for (const s of ranked) {
        if (picks.every(previous => Math.abs(previous.start - s.start) >= 180)) picks.push(s);
        if (picks.length === count) break;
      }
      return picks.map(s=>s.id);
    };
    const groups = {
      random:choose(pool.slice().sort((a,b) => key("random",a)-key("random",b))),
      audio:choose(rank(s=>byId[s.id].audioScore)),
      combined:common.length ? choose(rank(s => byId[s.id].audioScore + (byId[s.id].rise ? 4 + Math.min(3, byId[s.id].rise.amount / 12) : 0))) : []
    };
    const selected = [...new Set(Object.values(groups).flat())];
    const blind = selected.map(id => ({id, groups:Object.keys(groups).filter(g=>groups[g].includes(id)),
      start:byId[id].windowStart, end:byId[id].windowEnd})).sort((a,b)=>key("order",a)-key("order",b));
    const ranked = speech.filter(s=>byId[s.id].rise && !byId[s.id].stateKeys.includes("exercise"))
      .sort((a,b) => byId[b.id].rise.amount - byId[a.id].rise.amount || byId[b.id].audioScore - byId[a.id].audioScore || a.start - b.start);
    const seen = new Set();
    const moments = ranked.filter(s => {
      const r = byId[s.id].rise;
      if (seen.has(r.start)) return false;
      seen.add(r.start);
      return true;
    }).slice(0,count).map(s=>s.id);
    const hasMotion = intervals.some(i => i.type === "exercise" || i.type === "walking");
    let message = !speech.length ? "未提供可定位的字幕。可以回听原始音频，加入 SRT 或 VTT 后可做片段对照。"
      : !raw.length ? "没有逐点心率。可回听、检索，也可做随机与录音线索两组盲评。"
      : !common.length ? "当前录音没有满足连续覆盖及统一回听时长的片段，未生成心率对照组。"
      : `三组使用同一次录音中的 ${common.length} 个可比片段，统一回听 ${seconds} 秒；重合片段只评一次。`;
    if (raw.length && !hasMotion && speech.length) message += " 未提供走动或运动区间，活动影响未知。";
    if (hasMotion && speech.length) message += " 仅排除了已记录的活动。";
    const midnight = (Date.parse(date+"T00:00:00Z")-data.startMs)/1000 -
      (numeric(data.utcOffsetMinutes) ? data.utcOffsetMinutes : -new Date(data.startMs).getTimezoneOffset())*60;
    const visibleRises = rises.filter(r => overlap(r.start,r.end,Math.max(0,midnight),Math.min(data.duration,midnight+86400)));
    return {moments, rises:visibleRises, groups, blind, byId, availableStates:STATES.filter(x=>rows.some(s=>byId[s.id].stateKeys.includes(x))),
      quality:{message,heartCount:raw.length,segmentCount:speech.length,eligibleCount:uniqueWindows.length,commonCount:common.length,
        maxGap:GAP,hasMotion,blindComparable:common.length > 0}, settings:{delta,sustain,perGroup:count,clipSeconds:seconds,date}};
  }
  return {analyze, days, normalizeHeart, hash};
});
