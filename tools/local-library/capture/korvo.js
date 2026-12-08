'use strict';
// Serial commands match the existing Korvo-2 recorder firmware (115200, 8N1).
class KorvoPort {
  constructor() { this.port=null; this.reader=null; this.writer=null; this.input=''; this.connected=false; }
  async open() {
    this.port=await navigator.serial.requestPort({filters:[{usbVendorId:0x10c4,usbProductId:0xea60}]});
    try {
      await this.port.open({baudRate:115200,dataBits:8,stopBits:1,parity:'none',flowControl:'none',bufferSize:16384});
      await this.port.setSignals({dataTerminalReady:false,requestToSend:false});
      this.reader=this.port.readable.getReader(); this.writer=this.port.writable.getWriter();
      this.input=''; this.decoder=new TextDecoder();
      await new Promise(resolve=>setTimeout(resolve,800));
      await this.send('PROBE');
      const deadline=performance.now()+8000;
      for(;;){
        const line=await this.line(deadline);
        if (/^KPROBE SD (OK|UNAVAILABLE(?: .*)?)$/.test(line)) {
          this.connected=true;
          return line==='KPROBE SD OK'?'已连接 · 存储卡可用':'已连接 · 存储卡不可用，固件将尝试内存录音';
        }
      }
    } catch(e) { await this.close();throw e; }
  }
  async close() {
    this.connected=false;
    if(this.reader){try{await this.reader.cancel();}catch{} this.reader.releaseLock();this.reader=null;}
    if(this.writer){this.writer.releaseLock();this.writer=null;}
    if(this.port){try{await this.port.close();}catch{} this.port=null;}
    this.input='';
  }
  async send(command) {
    await this.writer.write(new TextEncoder().encode('KORVO '+command+'\n'));
  }
  async line(deadline) {
    for(;;){
      const nl=this.input.indexOf('\n');
      if(nl>=0){
        const line=this.input.slice(0,nl).replace(/\x1b\[[0-9;]*m/g,'').trim();
        this.input=this.input.slice(nl+1);
        if(line.length>8192)throw Error('开发板返回行过长。');
        if(line)return line;
        continue;
      }
      if(this.input.length>8192)throw Error('开发板返回行过长。');
      const remaining=deadline-performance.now();
      if(remaining<=0)throw Error('等待开发板响应超时。');
      let timer;
      try {
        const result=await Promise.race([this.reader.read(),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('等待开发板响应超时。')),remaining);
        })]);
        if(result.done)throw Error('开发板串口已断开。');
        this.input+=this.decoder.decode(result.value,{stream:true});
      }finally{clearTimeout(timer);}
    }
  }
  async record(onStart) {
    await this.send('RECORD');
    let store=null;
    const deadline=performance.now()+35000;
    for(;;){
      const line=await this.line(deadline);
      if(line.startsWith('KFAIL'))throw Error('开发板录音失败：'+line.slice(0,100));
      const start=/^KSTART (SD|RAM)$/.exec(line);
      if(start){if(store)throw Error('开发板重复报告开始。');store=start[1];onStart(store);continue;}
      const result=/^KRESULT (SD|RAM) (\d+)$/.exec(line);
      if(result){
        const size=Number(result[2]);
        if(!store||store!==result[1]||size<=44||size>640044||(size-44)%4!==0)
          throw Error('录音的来源或长度校验失败。');
        return {store,size,duration:(size-44)/64000};
      }
    }
  }
  async exportAudio(info,onProgress) {
    this.safeRetry=false;
    await this.send('EXPORT');
    const deadline=performance.now()+250000;
    const data=new Uint8Array(info.size);
    let offset=0,started=false,issue='',progress=-1;
    // Consume the complete response before allowing a retry. A corrupt transfer
    // cannot get mistaken for the start of the next export.
    for(;;){
      const line=await this.line(deadline);
      if(line.startsWith('KFAIL')){this.safeRetry=true;throw Error('板端未能导出本段录音。');}
      if(line.startsWith('KBEGIN ')){
        const m=/^KBEGIN (SD|RAM) (\S+) (\d+)$/.exec(line);
        if(started||!m||m[1]!==info.store||Number(m[3])!==info.size||(info.file&&info.file!==m[2]))
          issue='导出头与本次录音不一致。';
        else {started=true;info.file=m[2];}
      }else if(line.startsWith('KDATA ')){
        if(issue)continue;
        const m=/^KDATA ([\da-f]{8}) ([\da-f]+)$/i.exec(line);
        if(!started||!m||Number.parseInt(m[1],16)!==offset||m[2].length%2||offset+m[2].length/2>data.length){
          issue='音频块缺失、越界或顺序错误。';continue;
        }
        for(let i=0;i<m[2].length;i+=2)data[offset++]=Number.parseInt(m[2].slice(i,i+2),16);
        const pct=Math.floor(offset/data.length*10)*10;
        if(pct!==progress){progress=pct;onProgress(pct);}
      }else if(line.startsWith('KEND ')){
        this.safeRetry=true;
        if(issue)throw Error(issue);
        const m=/^KEND (\d+) ([\da-f]{8})$/i.exec(line);
        if(!started||!m||offset!==data.length||Number(m[1])!==offset)throw Error('音频传输不完整。');
        const crc=KorvoPort.crc32(data);
        if(crc!==Number.parseInt(m[2],16))throw Error('录音 CRC32 校验失败。');
        KorvoPort.validateWav(data);info.crc32=m[2].toLowerCase();
        return new Blob([data],{type:'audio/wav'});
      }
    }
  }
  static crc32(data) {
    let crc=-1;
    for(const byte of data){crc^=byte;for(let b=0;b<8;b++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    return (crc^-1)>>>0;
  }
  static validateWav(data) {
    const v=new DataView(data.buffer,data.byteOffset,data.byteLength),str=(offset,n)=>String.fromCharCode(...data.slice(offset,offset+n));
    if(str(0,4)!=='RIFF'||str(8,4)!=='WAVE'||str(12,4)!=='fmt '||str(36,4)!=='data'||
      v.getUint32(4,true)!==data.length-8||v.getUint32(16,true)!==16||v.getUint16(20,true)!==1||
      v.getUint16(22,true)!==2||v.getUint32(24,true)!==16000||v.getUint32(28,true)!==64000||
      v.getUint16(32,true)!==4||v.getUint16(34,true)!==16||v.getUint32(40,true)!==data.length-44)
      throw Error('音频与 Korvo 双声道 PCM WAV 格式不一致。');
  }
}
