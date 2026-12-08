'use strict';
const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id, node]));
const hasMic = Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const hasBluetooth = Boolean(window.isSecureContext && navigator.bluetooth);
let device, characteristic, stream, recorder, run, draft;
let phase = 'boot', pairing = false, timer, lastMeasurement, database;
let resultURLs = [];
const board=new KorvoPort(), hasSerial=Boolean(window.isSecureContext && navigator.serial);
let boardPairing=false, boardTake=null;

function message(text) { ui.status.textContent = text; }
function updateButtons() {
  const useBoard=ui.audioSource.value==='korvo';
  ui.boardPanel.hidden=!useBoard;
  ui.boardConnect.disabled=!hasSerial || boardPairing || phase!=='ready';
  ui.boardConnect.textContent=board.connected?'断开开发板':'选择开发板';
  ui.audioSource.disabled=phase!=='ready'||boardPairing;
  ui.go.disabled = (useBoard?!board.connected:!hasMic) || phase !== 'ready' || pairing || boardPairing;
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
  if (bpm === null) {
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
    run = { wall:Date.now(), mono:performance.now(), stop:null, samples:[], sensors:new Set(),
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
    draft = null;
    clearDownloads();
    ui.result.hidden = true; ui.elapsed.textContent = '00:00'; ui.count.textContent = '0';
    phase = 'recording'; message('正在录音。结束后保存到本机的“我的记录”。'); updateButtons();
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
  const info={start:d.start,duration:d.duration,title:d.title,audio:d.filename,heartRateSamples:d.samples.length,
    sensors:d.sensors,capture:d.capture||'microphone',board:d.board,
    timing:d.capture==='korvo'?'The computer timestamps KSTART receipt and BLE notification receipt. Serial, codec warm-up, and sensor latency are uncalibrated.':'Audio start and BLE notification receipt use one local monotonic clock anchored to UTC. Sensor and microphone latency are uncalibrated.'};
  download(ui.downMeta,new Blob([JSON.stringify(info,null,2)],{type:'application/json'}),basename+'.json');
  ui.saved.textContent = new Date(d.start).toLocaleString('zh-CN',{hour12:false})+' 开始 · '+d.duration.toFixed(1)+' 秒 · '+d.samples.length+' 条实时心率';
}
async function send(path, args, body) {
  const response = await fetch(path+'?'+new URLSearchParams(args),{method:'POST',body});
  const result=await response.json().catch(()=>({}));
  if(!response.ok || !result.ok) throw new Error(result.error || '本机服务未能保存。');
  return result;
}
async function save() {
  if(!draft || phase==='saving') return;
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
