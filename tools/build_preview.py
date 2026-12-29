"""Build a local trial from the public source. No user recordings, tokens or network."""
from pathlib import Path
import argparse
import base64
import json
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
DOCS = ROOT / "docs"
CAP = ROOT / "tools" / "local-library" / "capture"

def read(p):
    return p.read_text(encoding="utf-8")

def b64(data):
    return base64.b64encode(data).decode("ascii")

def uri(path, mime):
    return f"data:{mime};base64,{b64(path.read_bytes())}"

def safe(source):
    return source.replace("</script", r"<\/script")

def capture():
    html = read(CAP/"index.html").replace("<body>", "<body data-portable>")
    html = html.replace('<link rel="stylesheet" href="/capture/capture.css">',
                        "<style>"+read(CAP/"capture.css")+"</style>")
    for name in ("korvo","hrs","check","capture"):
        html = html.replace(f'<script src="/capture/{name}.js"></script>',
                            "<script>"+safe(read(CAP/(name+".js")))+"</script>")
    html = html.replace("<head>", """<head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob:; object-src 'none'; base-uri 'none'; form-action 'none'">""")
    return html

def build(out_dir):
    out_dir.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=out_dir) as tmp:
        studio = Path(tmp) / "public-studio.html"
        subprocess.run([sys.executable,"-B",str(ROOT/"build_offline.py"),str(studio)],check=True,cwd=ROOT)
        public=studio.read_bytes()
        if public != (DOCS/"studio.html").read_bytes():
            raise ValueError("Rebuild the public docs/studio.html with no private inputs before packaging.")
    html=read(DOCS/"index.html")
    html=re.sub(r'<meta http-equiv="Content-Security-Policy"[^>]*>',"""<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none'">""",html)
    html=html.replace('<link rel="stylesheet" href="replay.css">',"<style>"+read(DOCS/"replay.css")+"""
    #workbench {padding:0; margin:0; border:0; width:100%; max-width:none; height:100%; max-height:none;
      background:var(--paper); color:var(--ink)}
    #workbench[open] {display:flex; flex-direction:column}
    #workbench iframe {flex:1;min-height:0;width:100%;border:none}
    #workbench header {padding:0 18px;display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid var(--border)}
    #workbench small {color:var(--muted)}
    #returnDemo {font-size:15px;color:var(--leaf)}
    body:has(#workbench[open]) {overflow:hidden}
    #device {font-weight:600;color:var(--leaf)}
    </style>""")
    mark=uri(DOCS/"mark.svg","image/svg+xml")
    html=html.replace('="mark.svg"', '="'+mark+'"')
    html=html.replace('href="media/sample-kit.zip"', 'href="'+uri(DOCS/"media"/"sample-kit.zip","application/zip")+'"')
    audio={lang:uri(DOCS/"media"/f"meeting-{lang}.mp3","audio/mpeg") for lang in ("zh","en")}
    html=html.replace('<script defer src="sample.js"></script>',"").replace('<script defer src="replay.js"></script>',"")
    html=html.replace('<a id="guide"', '<a id="device" href="honest-body-check.html" target="_blank" rel="noopener" data-copy="device">真机对时自测</a>\n    <a id="guide"')
    js=read(DOCS/"replay.js").replace('"media/meeting-" + lang + ".mp3"',"localAudio[lang]")
    js=js.replace('url.searchParams.get("lang")','url.searchParams.get("lang") || "zh"')
    js=js.replace('brand:"Honest Body",','brand:"Honest Body", device:"Device check · 中文",')
    # An isolated, in-memory copy keeps the full Chinese studio usable with no web server.
    html=html.replace("</body>", """<dialog id="workbench" aria-label="本地工作台">
    <header><button id="returnDemo" type="button">‹ 返回演示</button><small>本地试用 · 文件只在本机读取</small></header>
    <iframe title="诚实的身体 · 中文工作台"></iframe>
    </dialog>
    <script type="application/octet-stream" id="studioBytes">"""+b64(public)+"""</script>
    <script>
    const localAudio="""+json.dumps(audio)+""";
    """+safe(read(DOCS/"sample.js"))+"\n"+safe(js)+"""
    (() => {
      const dialog=document.getElementById("workbench"), frame=dialog.querySelector("iframe");
      let studio;
      for(const a of document.querySelectorAll('a[href^="studio.html#"]')) {
        const hash=a.hash;
        a.href=hash;
        a.addEventListener("click",e=>{
          e.preventDefault();
          document.getElementById("audio").pause();
          if(!studio) {
            const raw=atob(document.getElementById('studioBytes').textContent.trim());
            const bytes=Uint8Array.from(raw, c=>c.charCodeAt(0));
            studio=new TextDecoder().decode(bytes);
          }
          if(!frame.hasAttribute("srcdoc"))frame.srcdoc=studio.replace('<body class="studio">','<body class="studio" data-entry="'+hash.slice(1)+'">');
          else frame.contentWindow.postMessage("honest-body:"+hash,"*");
          dialog.showModal();
        });
      }
      function back() {
        dialog.close();
      }
      document.getElementById("returnDemo").onclick=back;
      dialog.addEventListener("close",()=>{
        frame.contentWindow.postMessage("honest-body:pause","*");
      });
    })();
    </script>
    </body>""")
    (out_dir/"honest-body.html").write_bytes(html.encode("utf-8"))
    (out_dir/"honest-body-check.html").write_bytes(capture().encode("utf-8"))

if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out",type=Path)
    build(parser.parse_args().out.resolve())
