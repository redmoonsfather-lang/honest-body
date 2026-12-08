function drawStressPlot(container, samples, episodes, selectedId, onSelect) {
  const first = 420, last = 820, top = 20, bottom = 140, height = 170;
  const width = last - first;
  const y = score => bottom - (bottom - top) * score / 3;
  const x = minute => (minute - first) / width * 100 + '%';
  const time = minute => Math.floor(minute / 60).toString().padStart(2, '0') + ':' + (minute % 60).toString().padStart(2, '0');
  const svgNS = 'http://www.w3.org/2000/svg';
  function node(parent, name, attrs, text) {
    const item = document.createElementNS(svgNS, name);
    for (const [key, value] of Object.entries(attrs)) item.setAttribute(key, value);
    if (text !== undefined) item.textContent = text;
    parent.append(item);
    return item;
  }
  const previouslyFocused = container.contains(document.activeElement)
    ? document.activeElement.getAttribute('data-stress-mark') : null;
  const frame = document.createElement('div');
  frame.className = 'nb-stress-plot';
  const axis = node(frame, 'svg', {'aria-hidden':'true', class:'nb-stress-y', height});
  const plot = node(frame, 'svg', {role:'group', 'aria-label':'07:00 至 13:40 的压力读数，0 至 3 分', class:'nb-stress-graph', height});
  node(plot, 'desc', {}, '曲线在缺测处断开。琥珀色表示 2 分及以上。选择峰值可查看该时段。');
  for (let score = 0; score <= 3; score++) {
    node(axis, 'text', {x:'100%', y:y(score), dy:4, 'text-anchor':'end'}, score + '分');
    node(plot, 'line', {class:'nb-stress-rule', x1:0, x2:'100%', y1:y(score), y2:y(score)});
  }
  const ticks = [first, 480, 540, 600, 660, 720, 780, last];
  for (const minute of ticks) {
    const anchor = minute === first ? 'start' : minute === last ? 'end' : 'middle';
    const minor = [480,600,720,780].includes(minute);
    node(plot, 'text', {x:x(minute), y:164, 'text-anchor':anchor, class:minor ? 'nb-stress-minor' : ''}, time(minute));
  }

  // Only neighboring measured minutes can share a line segment.
  const values = new Map(samples.map(sample => [sample.minute, sample.score]));
  const runs = [];
  let run = [];
  for (let minute = first; minute <= last; minute++) {
    const score = values.get(minute);
    if (Number.isFinite(score) && score >= 0 && score <= 3) {
      if (!run.length) runs.push(run);
      run.push([minute - first, y(score)]);
    } else {
      run = [];
    }
  }
  // Scale path coordinates horizontally. Axis type and point radii stay in CSS pixels.
  const geometry = node(plot, 'svg', {width:'100%', height, viewBox:'0 0 ' + width + ' ' + height, preserveAspectRatio:'none', 'aria-hidden':'true'});
  const highY = y(2);
  const high = node(plot, 'svg', {width:'100%', height:highY, viewBox:'0 0 ' + width + ' ' + highY, preserveAspectRatio:'none', overflow:'hidden', 'aria-hidden':'true'});
  for (const points of runs) {
    if (points.length === 1) {
      const [px, py] = points[0];
      node(plot, 'circle', {cx:x(px + first), cy:py, r:2.3, class:py <= highY ? 'nb-stress-high-dot' : 'nb-stress-base-dot'});
      continue;
    }
    const d = 'M' + points.map(([px,py]) => px + ',' + py.toFixed(2)).join(' L');
    node(geometry, 'path', {class:'nb-stress-line', d});
    node(high, 'path', {class:'nb-stress-fill', d:d + ' L' + points.at(-1)[0] + ',' + highY + ' L' + points[0][0] + ',' + highY + ' Z'});
    node(high, 'path', {class:'nb-stress-line nb-stress-high-line', d});
  }
  if (!runs.length) node(plot, 'text', {x:'50%',y:90,'text-anchor':'middle'}, '暂无压力读数');

  const marks = new Map();
  for (const episode of episodes) {
    const {id,start,end,peakMinute} = episode;
    const peak = values.get(peakMinute);
    if (!Number.isFinite(peak) || peak < 2 || peak > 3 || peakMinute < start || peakMinute >= end ||
        peakMinute < first || peakMinute > last) continue;
    const selected = id === selectedId;
    const label = time(start) + ' 至 ' + time(end) + '，' + time(peakMinute) + ' 峰值 ' + peak + ' 分';
    const mark = node(plot, 'g', {class:'nb-stress-mark', 'data-stress-mark':id, role:'button', tabindex:0,
      'aria-pressed':String(selected), 'aria-label':label});
    marks.set(String(id), id);
    node(mark, 'title', {}, label);
    const left = Math.max(start,first), right = Math.min(end,last);
    node(mark, 'rect', {x:x(left), y:top-6, width:(right-left) / width * 100 + '%', height:bottom-top+6, class:'nb-stress-hit'});
    const cx = x(peakMinute), cy = y(peak);
    node(mark, 'circle', {cx,cy,r:13,class:'nb-stress-hit'});
    node(mark, 'circle', {cx,cy,r:8,class:'nb-stress-ring'});
    node(mark, 'circle', {cx,cy,r:selected ? 4.5 : 3.5,class:'nb-stress-peak'});
    if (selected) {
      const edge = peakMinute < first + 32 ? 'start' : peakMinute > last - 32 ? 'end' : 'middle';
      node(mark, 'text', {x:cx, y:cy-11, 'text-anchor':edge, class:'nb-stress-readout'}, peak + ' 分');
    }
  }
  function activate(event) {
    const target = event.target.closest('[data-stress-mark]');
    if (!target || (event.type === 'keydown' && !['Enter',' '].includes(event.key))) return;
    if (event.type === 'keydown') event.preventDefault();
    onSelect(marks.get(target.getAttribute('data-stress-mark')));
  }
  plot.addEventListener('click', activate);
  plot.addEventListener('keydown', activate);
  container.replaceChildren(frame);
  if (previouslyFocused !== null) {
    Array.from(plot.querySelectorAll('[data-stress-mark]')).find(mark =>
      mark.getAttribute('data-stress-mark') === previouslyFocused)?.focus({preventScroll:true});
  }
}
