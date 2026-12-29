'use strict';
const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id, node]));
const portable = location.protocol==="file:" || document.body.hasAttribute("data-portable");
const hasMic = Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const hasBluetooth = Boolean(window.isSecureContext && navigator.bluetooth);
let device, characteristic, stream, recorder, run, draft;
let phase = 'boot', pairing = false, timer, lastMeasurement, database;
let resultURLs = [];
const board=new KorvoPort(), hasSerial=Boolean(window.isSecureContext && navigator.serial);
let boardPairing=false, boardTake=null;

let decoderBusy=false;
ui.capability.textContent = ["浏览器接口检查","麦克风"+(hasMic?"可请求":"不可用"),"蓝牙"+(hasBluetooth?"可请求":"不可用"),"尚未验证设备"].join(" · ");
if(portable) {
  ui.notice.textContent="本地试用 · 文件只保留在本页，结束后请下载。请只录自己的声音或先取得在场者同意。";
  document.querySelector(".brand").removeAttribute("href");
  document.querySelector(".brand").textContent="诚实的身体";
  document.querySelector(".back").remove();
  ui.audioSource.closest(".card").querySelector(".sourcelabel").hidden=ui.audioSource.hidden=true;
}
function message(text) { ui.status.textContent = text; }
function updateButtons() {
  const useBoard=ui.audioSource.value==='korvo';
  ui.boardPanel.hidden=!useBoard;
  ui.boardConnect.disabled=!hasSerial || boardPairing || phase!=='ready';
  ui.boardConnect.textContent=board.connected?'断开开发板':'选择开发板';
  ui.audioSource.disabled=phase!=='ready'||boardPairing;
  ui.go.disabled = (useBoard?!board.connected:!hasMic) || phase !== 'ready' || pairing || boardPairing || decoderBusy;
  ui.timing.hidden=phase!=="recording" || useBoard;
  ui.go.textContent=useBoard?'开始板载录音':'开始录音';
  ui.go.hidden = ['recording','stopping','exporting'].includes(phase);
  ui.stop.hidden = phase !== 'recording'||useBoard;
  ui.boardRetry.hidden=!(boardTake&&board.connected&&phase==='pending');
  ui.pair.disabled = !hasBluetooth || pairing || ['boot','starting','stopping','saving'].includes(phase);
  ui.pair.textContent = device?.gatt.connected && characteristic ? '断开连接' : '连接心率设备';
  ui.title.disabled = phase!=='ready';
}
ui.audioSource.addEventListener('change',async()=>{
  if(ui.audioSource.value!=='korvo' && board.connected){await board.close();ui.boardState.textContent='尚未连接';}
  if(ui.audioSource.value==='korvo'&&!hasSerial)ui.boardHelp.textContent='当前浏览器无法连接 USB 串口。请使用电脑 Chrome 或 Edge，也可以回到时间线导入已录制的 WAV。';
  updateButtons();
});
ui.boardConnect.addEventListener('click',async()=>{
  if(board.connected){await board.close();ui.boardState.textContent='尚未连接';updateButtons();return;}
  boardPairing=true;updateButtons();ui.boardState.textContent='等待选择串口…';
  try{ui.boardState.textContent=await board.open();}
  catch(e){ui.boardState.textContent=e.name==='NotFoundError'?'尚未选择串口':'连接未完成，请确认电源、数据线和固件。';}
  finally{boardPairing=false;updateButtons();}
});
function utc(ms) { return new Date(ms).toISOString(); }
function reading(event) {
  const receipt = performance.now();
  const bpm = heartRateBpm(event.target.value);
  if (bpm === null || bpm>300) {
    lastMeasurement = null;
    ui.hr.textContent = '—';
    return;
  }
  ui.hr.textContent = bpm;
  lastMeasurement = receipt;
  if (phase === 'recording' && run && receipt >= run.mono) {
    run.samples.push([receiptTimestamp(receipt, run), bpm]);
    run.sensors.add('BLE HRS');
    ui.count.textContent = run.samples.length;
  }
}
function clearSensor(disconnect) {
  if(phase==="recording" && device && run?.interruptions) run.interruptions.push({
    at:(performance.now()-run.mono)/1000,reason:disconnect?"disconnected":"lost"
  });
  if (characteristic) characteristic.removeEventListener('characteristicvaluechanged', reading);
  if (device) {
    device.removeEventListener('gattserverdisconnected', lost);
    if (disconnect && device.gatt.connected) device.gatt.disconnect();
  }
  characteristic = device = null;
  lastMeasurement = null;
  ui.hr.textContent = '—';
  ui.sensor.textContent = '尚未连接';
  updateButtons();
}
function lost() {
  clearSensor(false);
  ui.sensor.textContent = '连接已断开';
  message(phase === 'recording' ? '录音仍在继续。心率缺失时段会留空，可重新连接。' : '心率设备已断开，可以重新连接。');
}
ui.pair.addEventListener('click', async () => {
  if (device?.gatt.connected && characteristic) { lostUserConnection(); return; }
  pairing = true; updateButtons();
  ui.sensor.textContent = '正在选择设备…';
  try {
    device = await navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }] });
    device.addEventListener('gattserverdisconnected', lost);
    const server = await device.gatt.connect();
    const service = await server.getPrimaryService('heart_rate');
    characteristic = await service.getCharacteristic('heart_rate_measurement');
    characteristic.addEventListener('characteristicvaluechanged', reading);
    await characteristic.startNotifications();
    ui.sensor.textContent = (device.name || '蓝牙心率设备') + ' · 已连接';
  } catch (e) {
    clearSensor(true);
    ui.sensor.textContent = e.name === 'NotFoundError' ? '尚未选择设备' : '连接未成功，可再次连接';
    if (e.name !== 'NotFoundError') message('检查电脑蓝牙和手环心率广播，也可以只录音。');
  } finally { pairing = false; updateButtons(); }
});
function lostUserConnection() {
  clearSensor(true);
  if (phase === 'recording') message('录音仍在继续，后续无心率的时段会留空。');
}
function mediaExtension(type) {
  if (type.includes('mp4')) return 'm4a';
  if (type.includes('ogg')) return 'ogg';
  return 'webm';
}
function ticker() {
  if (lastMeasurement != null && performance.now() - lastMeasurement > 10000) ui.hr.textContent = '—';
  if (phase !== 'recording' || !run) return;
  const seconds = Math.floor((performance.now() - run.mono) / 1000);
  if(run.marks) {
    ui.stage.textContent=seconds<60?"开始对时 · 可播放第一个短音":seconds<600?"安静基线 · 前 10 分钟":seconds<1140?"日常说话 · 可说几句待办":seconds<1200?"结束对时 · 请播放最后一个短音":"已满 20 分钟 · 请手动结束";
    if(lastMeasurement==null || performance.now()-lastMeasurement>10000) ui.stage.textContent+=" · 暂无实时心率";
  }
  ui.elapsed.textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}
function stopStream() {
  if (stream) { for (const track of stream.getTracks()) track.stop(); stream = null; }
}
ui.go.addEventListener('click', async () => {
  if (phase !== 'ready') return;
  if(ui.audioSource.value==='korvo'){await recordBoard();return;}
  phase = 'starting'; updateButtons(); message('等待麦克风权限…');
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const type = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    const chunks = [];
    run = { wall:Date.now(), mono:performance.now(), stop:null, samples:[], sensors:new Set(), marks:[], interruptions:[],
      title:ui.title.value.trim() || '同步采集', problem:null };
    recorder.addEventListener('dataavailable', e => { if (e.data.size) chunks.push(e.data); });
    recorder.addEventListener('error', () => {
      run.problem = '录音设备中断，已保留收到的内容。';
      if (recorder.state !== 'inactive') finish();
    });
    recorder.addEventListener('stop', () => finalized(chunks), {once:true});
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => {
      if (phase === 'recording') { run.problem = '麦克风已断开，已结束采集。'; finish(); }
    }, {once:true});
    run.wall = Date.now();
    run.mono = performance.now();
    recorder.start(1000);
    ui.markLog.textContent=ui.stage.textContent="";
    ui.mark.disabled=false;
    draft = null;
    clearDownloads();
    ui.result.hidden = true; ui.elapsed.textContent = '00:00'; ui.count.textContent = '0';
    phase = 'recording'; message(portable?'正在录音。请保持此页面打开，结束后下载文件。':'正在录音。结束后保存到本机的“我的记录”。'); updateButtons(); ticker();
  } catch (error) {
    stopStream(); recorder = run = null; phase = 'ready'; updateButtons();
    const text = {NotAllowedError:'麦克风权限未授予。请允许此本机页面访问麦克风，然后重试。',
      NotFoundError:'电脑没有可用的麦克风。接入或启用麦克风后可以重试。',
      NotReadableError:'麦克风无法打开，请检查是否被其他应用独占。'};
    message(text[error.name] || '无法开始录音，请检查本机麦克风和浏览器支持。');
  }
});
function finish() {
  if (phase !== 'recording') return;
  run.stop = performance.now();
  run.wallEnd = Date.now();
  phase = 'stopping'; updateButtons(); message('正在整理音频和心率…');
  if (recorder.state !== 'inactive') recorder.stop();
}
ui.stop.addEventListener('click', finish);

async function finalized(chunks) {
  const finishAt = run.stop ?? performance.now();
  const mime = recorder.mimeType || chunks[0]?.type || 'audio/webm';
  const audio = new Blob(chunks, {type:mime});
  stopStream();
  const filenameTime = utc(run.wall).replace(/[:.]/g, '-');
  draft = { capture:'microphone', start:utc(run.wall), duration:Math.max(0.001,(finishAt-run.mono)/1000), title:run.title, audio,
    filename:'capture-' + filenameTime + '.' + mediaExtension(mime), samples:run.samples, sensors:[...run.sensors],
    marks:run.marks,interruptions:run.interruptions,
    wallMinusElapsedMs:run.wallEnd==null?null:Math.round(run.wallEnd-run.wall-(finishAt-run.mono)),
    warning:run.problem, audioSaved:false, heartSaved:false };
  run = recorder = null;
  await persist(draft);
  showResult();
  await save();
}
async function recordBoard(){
  if(!board.connected)return;
  phase='starting';updateButtons();message('正在等待开发板开始采样…');
  clearDownloads();ui.result.hidden=true;ui.count.textContent='0';ui.elapsed.textContent='00:00';
  try{
    const info=await board.record(()=>{
      run={wall:Date.now(),mono:performance.now(),samples:[],sensors:new Set(),title:ui.title.value.trim()||'Korvo 双麦录音'};
      phase='recording';updateButtons();message('板载双麦正在录音，完成后会自动从开发板读取原声。');
    });
    phase='exporting';updateButtons();
    const stop=run.wall+info.duration*1000;
    const samples=run.samples.filter(([s])=>Date.parse(s)<stop);
    ui.count.textContent=samples.length;
    ui.elapsed.textContent='00:'+String(Math.floor(info.duration)).padStart(2,'0');
    draft={capture:'korvo', start:utc(run.wall),duration:info.duration,title:run.title,
      audio:new Blob([],{type:'audio/wav'}),filename:'korvo-'+utc(run.wall).replace(/[:.]/g,'-')+'.wav',
      samples,sensors:[...run.sensors],audioSaved:false,heartSaved:false,board:{store:info.store,size:info.size},
      warning:null};
    run=null;boardTake=info;
    await persist(draft);
    await exportTake();
  } catch(e) {
    run=null;boardTake=null;await board.close();ui.boardState.textContent='已释放串口';
    phase='ready';message('此次采集未完成。'+e.message);updateButtons();
  }
}
async function exportTake(){
  phase='exporting';updateButtons();message('正在从开发板读取原声…');
  try{
    draft.audio=await board.exportAudio(boardTake,p=>message('正在从开发板读取原声 · '+p+'%'));
    draft.board={...boardTake};
    draft.warning=null;boardTake=null;await persist(draft);
    showResult();await save();
  }catch(e){
    if(!board.safeRetry){await board.close();boardTake=null;ui.boardState.textContent='已释放串口';}
    draft.warning=e.message;await persist(draft);showResult();phase='pending';
    ui.retry.hidden=!draft.samples.length||draft.heartSaved;ui.discard.hidden=false;ui.open.hidden=!(draft.heartSaved||draft.audioSaved);
    message(e.message+(boardTake?' 可重新读取同一次录音。':' 可下载时间信息和心率。若已写卡，可手动导入卡上的 WAV。'));
    updateButtons();
  }
}
ui.boardRetry.addEventListener('click',()=>{if(phase==='pending'&&boardTake&&board.connected)exportTake();});
function db() {
  if (!database) database = new Promise((resolve,reject) => {
    if (!window.indexedDB) { reject(new Error()); return; }
    const req=indexedDB.open('memory-timeline-capture',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('drafts');
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
  return database;
}
async function persist(value) {
  if(portable)return true;
  try {
    const store = await db();
    await new Promise((resolve,reject)=>{
      const tx=store.transaction('drafts','readwrite'), os=tx.objectStore('drafts');
      if(value) os.put(value,'current'); else os.delete('current');
      tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error); tx.onabort=()=>reject(tx.error);
    });
    return true;
  } catch { return false; }
}
async function loadDraft() {
  if(portable)return null;
  try {
    const store=await db();
    return await new Promise((resolve,reject)=>{
      const request=store.transaction('drafts').objectStore('drafts').get('current');
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
  } catch { return null; }
}
function toCSV(data) {
  return ['timestamp,heart_rate,time_source',...data.samples.map(([timestamp,bpm])=>timestamp+','+bpm+',ble_notification_receipt')].join('\r\n')+'\r\n';
}
function clearDownloads() {
  ui.listen.pause(); ui.listen.removeAttribute('src'); ui.listen.load();
  for(const u of resultURLs) URL.revokeObjectURL(u);
  resultURLs=[];
}
function download(node, blob, filename) {
  const uri=URL.createObjectURL(blob); resultURLs.push(uri); node.href=uri; node.download=filename;
  return uri;
}
function showResult() {
  clearDownloads();
  const d=draft;
  if (!d) return;
  ui.result.hidden=false;
  ui.downAudio.hidden = ui.listen.hidden = !d.audio.size;
  if (d.audio.size) ui.listen.src=download(ui.downAudio,d.audio,d.filename);
  ui.downHR.hidden=!d.samples.length;
  const basename=d.filename.slice(0,d.filename.lastIndexOf('.'));
  if (d.samples.length) download(ui.downHR,new Blob([toCSV(d)],{type:'text/csv'}),'hr-'+basename+'.csv');
  ui.decodeStatus.textContent="";
  showChecks(d);
  ui.saved.textContent = new Date(d.start).toLocaleString('zh-CN',{hour12:false})+' 开始 · '+d.duration.toFixed(1)+' 秒 · '+d.samples.length+' 条实时心率';
}
function showChecks(d) {
  const report = CaptureCheck.report(d);
  const list=[];
  const basename=d.filename.slice(0,d.filename.lastIndexOf('.'));
  list.push((report.fullLength?"已满 20 分钟":"未满 20 分钟")+" · 计时 "+report.duration+" 秒");
  list.push(report.whole.count?"有效心率 "+report.whole.count+" 个 · 含首尾的最长空档 "+report.whole.longestGap+" 秒 · 超过 45 秒的空档 "+report.whole.gapsOver45.length+" 处":"未收到有效心率，请确认广播、佩戴和连接。");
  list.push("前 10 分钟采样覆盖"+(report.firstTenMinutesCovered?"符合连续性规则":"不足")+" · 断开 "+report.interruptions.length+" 次");
  if(d.capture==="microphone"){
    list.push("首尾标记"+(report.bookends?"均已发出":"不齐")+" · 电脑时钟与录音计时差 "+(report.wallMinusElapsedMs==null?"未知":report.wallMinusElapsedMs+" 毫秒"));
  }
  if(report.decoded){
    const a=report.decoded;
    list.push("文件解码时长 "+a.seconds+" 秒 · 与采集计时差 "+Math.round(1000*(a.seconds-d.duration))+" 毫秒");
    a.marks.forEach((m,i)=>list.push("短音 "+(i+1)+" · "+(m.audioAt==null?"未可靠检出":m.audioAt+" 秒，较计划偏移 "+m.offsetMs+" 毫秒")));
    if(a.changeMs!=null) list.push("最后与首次短音的偏移差 "+a.changeMs+" 毫秒。包含扬声器和麦克风延迟，未测手环延迟。");
  }
  ui.checks.replaceChildren(...list.map(text=>{const li=document.createElement("li");li.textContent=text;return li;}));
  ui.importClock.textContent="导入工作台时填上海时间 "+new Date(Date.parse(d.start)+28800000).toISOString().slice(0,23).replace("T"," ")+"。心率按蓝牙通知接收时间保存。";
  const info={start:d.start,duration:d.duration,title:d.title,audio:d.filename,heartRateSamples:d.samples.length,checks:report,
    sensors:d.sensors,capture:d.capture||'microphone',board:d.board,
    timing:d.capture==='korvo'?'The computer timestamps KSTART receipt and BLE notification receipt. Serial, codec warm-up, and sensor latency are uncalibrated.':'Audio start and BLE notification receipt use one local monotonic clock anchored to UTC. Sensor and microphone latency are uncalibrated.'};
  download(ui.downMeta,new Blob([JSON.stringify(info,null,2)],{type:'application/json'}),basename+'.json');
}
ui.mark.addEventListener("click",async()=>{
  if(phase!=="recording" || !run?.marks || ui.mark.disabled) return;
  const take=run; ui.mark.disabled=true;
  let output;
  try {
    output=new AudioContext();
    await output.resume();
    if(run!==take || phase!=="recording")return;
    const t0=output.currentTime+.1, target=(performance.now()-take.mono)/1000+.1;
    for (const [i,hz] of CaptureCheck.frequencies.entries()){
      const osc=output.createOscillator(),gain=output.createGain(),t=t0+.1*i;
      osc.frequency.value=hz;
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(.1,t+.008);
      gain.gain.setValueAtTime(.1,t+.06);
      gain.gain.linearRampToValueAtTime(0,t+.07);
      osc.connect(gain).connect(output.destination);osc.start(t);osc.stop(t+.075);
    }
    take.marks.push(target);
    ui.markLog.textContent="对时音计划时刻（秒） "+take.marks.map(t=>t.toFixed(2)).join(" / ");
    await new Promise(resolve=>setTimeout(resolve,700));
  } catch {ui.markLog.textContent="无法播放对时音。仍可检查心率覆盖与文件时长。";}
  finally {if(output)output.close().catch(()=>{});if(take===run)ui.mark.disabled=take.marks.length>=8;}
});
ui.decode.addEventListener("click", async()=>{
  if(!draft || decoderBusy)return;
  const d=draft;
  decoderBusy=ui.decode.disabled=true;updateButtons();
  ui.decodeStatus.textContent="正在本机解码…";
  try {
    const context=new OfflineAudioContext(1,1,8000);
    const buffer=await context.decodeAudioData(await d.audio.arrayBuffer());
    if(draft!==d)return;
    d.decoded=CaptureCheck.auditAudio(buffer.getChannelData(0),buffer.sampleRate,d.marks||[]);
    showChecks(d);
    ui.decodeStatus.textContent="检查结果已更新，可重新下载 JSON。只有检出的短音才能用于估计偏移。";
  }catch{ui.decodeStatus.textContent="当前浏览器未能解码此文件。请下载原声和检查报告，保留原始计时。";}
  finally {decoderBusy=ui.decode.disabled=false;updateButtons();}
});
async function send(path, args, body) {
  const response = await fetch(path+'?'+new URLSearchParams(args),{method:'POST',body});
  const result=await response.json().catch(()=>({}));
  if(!response.ok || !result.ok) throw new Error(result.error || '本机服务未能保存。');
  return result;
}
async function save() {
  if(!draft || phase==='saving') return;
  if(portable) {
    phase="ready";
    if(device?.gatt.connected)clearSensor(true);
    message((draft.warning||"")+"录音结束。请下载原声、心率与检查报告，再关闭页面或开始下一次。");
    updateButtons();return;
  }
  phase='saving'; ui.discard.hidden=ui.retry.hidden=true; ui.open.hidden=true; updateButtons();
  const d=draft;
  const errors=[];
  if(d.audio.size && !d.audioSaved) {
    try {
      const outcome=await send('/api/import/audio',{filename:d.filename,start:d.start,title:d.title,duration:d.duration,capture:d.capture||'microphone'},d.audio);
      d.audioSaved=true;d.id=outcome.id; await persist(d);
    } catch(e){errors.push('原声：'+e.message);}
  }
  if(d.samples.length && !d.heartSaved) {
    try{
      await send('/api/import/health',{filename:'BLE-HR-'+d.filename+'.csv'},new Blob([toCSV(d)],{type:'text/csv'}));d.heartSaved=true;await persist(d);
    }catch(e){errors.push('心率：'+e.message);}
  }
  if(!d.audio.size) errors.push('没有可用的音频字节。');
  ui.open.hidden=!(d.audioSaved||d.heartSaved);
  if(errors.length){
    phase='pending';ui.discard.hidden=ui.retry.hidden=false;
    message((d.warning||'')+errors.join(' ')+' 可重试保存，或下载原始文件和时间信息。');
  } else {
    await persist(null);phase='ready';
    message((d.warning||'')+(d.samples.length?'原声和心率已保存到“我的记录”。':'原声已保存到“我的记录”。本次未收到心率样本。'));
  }
  updateButtons();
}
ui.retry.addEventListener('click',save);
ui.discard.addEventListener('click',async()=>{
  if (phase!=='pending' || !confirm('清除本浏览器的待存草稿？尚未保存的音频或心率将被移除，已存入时间线的记录会保留。')) return;
  if (!await persist(null)) { message('无法清除浏览器草稿，请先下载备份。'); return; }
  draft=null;boardTake=null;clearDownloads();ui.result.hidden=true;ui.discard.hidden=ui.retry.hidden=true;
  phase='ready';message('本机草稿已清除。');updateButtons();
});
window.addEventListener('beforeunload',event=>{
  if(['recording','stopping','saving','pending','exporting'].includes(phase)){event.preventDefault();event.returnValue='';}
});
window.addEventListener('pagehide',()=>{clearInterval(timer); stopStream(); if(device?.gatt.connected) device.gatt.disconnect();});
(async()=>{
  timer=setInterval(ticker,500);
  draft=await loadDraft();
  if(draft){phase='pending';showResult();ui.discard.hidden=ui.retry.hidden=false;message('已找回上次待保存的采集，可以重试或下载。');}
  else {phase='ready';message(hasMic?'准备就绪。请在大家同意录音后开始。':'请从本机启动入口在 Chrome 或 Edge 中打开此页，并启用麦克风权限。');}
  if(!hasBluetooth)ui.sensor.textContent='当前浏览器未提供蓝牙心率连接';
  updateButtons();
})();
