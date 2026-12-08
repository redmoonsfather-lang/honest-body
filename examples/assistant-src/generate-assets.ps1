# Optional authoring tool. Run with Windows PowerShell 5.1, a zh-CN voice and FFmpeg.
param([string]$Output = (Join-Path $PSScriptRoot "assets"))
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Speech
$audioDir = Join-Path $Output "audio"
[void][IO.Directory]::CreateDirectory($audioDir)
$canvas = New-Object Drawing.Bitmap 850,350
$paint = [Drawing.Graphics]::FromImage($canvas)
$paint.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
$paint.Clear([Drawing.Color]::FromArgb(42,67,217))
$pen = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(122,135,193,255)),0.9
try {
    # Project the meridians of a tilted torus; the original illustration is generated locally.
    for ($i=0; $i -lt 100; $i++) {
        $u = 2 * [Math]::PI * $i / 100
        $points = New-Object 'Drawing.PointF[]' 49
        for ($j=0; $j -le 48; $j++) {
            $v = 2 * [Math]::PI * $j / 48
            $x = (115 + 40 * [Math]::Cos($v)) * [Math]::Cos($u)
            $y = ((115 + 40 * [Math]::Cos($v)) * [Math]::Sin($u)) * 0.55 + 40 * [Math]::Sin($v)
            $points[$j] = New-Object Drawing.PointF ([single](670 + 1.1 * $x - 0.44 * $y)),([single](172 + 0.45 * $x + 1.03 * $y))
        }
        $paint.DrawLines($pen,$points)
    }
    $canvas.Save((Join-Path $Output "orbit.png"),[Drawing.Imaging.ImageFormat]::Png)
} finally {
    $pen.Dispose()
    $paint.Dispose()
    $canvas.Dispose()
}
$say = New-Object System.Speech.Synthesis.SpeechSynthesizer
$temp = Join-Path ([IO.Path]::GetTempPath()) ("schedule-assistant-example-" + [Guid]::NewGuid().ToString("N") + ".wav")
try {
    $voice = $say.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq "zh-CN" } | Select-Object -First 1
    if (!$voice) { throw "Install a local zh-CN speech voice before regenerating these examples." }
    $say.SelectVoice($voice.VoiceInfo.Name)
    $say.Rate = 1
    $source = [IO.File]::ReadAllText((Join-Path $PSScriptRoot "app/companion.js"))
    $quotes = [regex]::Matches($source,"quote:'([^']+)'")
    if ($quotes.Count -lt 2) { throw "Missing sample scripts in companion.js" }
    $names = "recorder.mp3","band.mp3"
    for ($i=0; $i -lt 2; $i++) {
        $say.SetOutputToWaveFile($temp)
        $say.Speak($quotes[$i].Groups[1].Value)
        $say.SetOutputToNull()
        & ffmpeg -y -v error -i $temp -map_metadata -1 -c:a libmp3lame -b:a 48k (Join-Path $audioDir $names[$i])
        if ($LASTEXITCODE -ne 0) { throw "FFmpeg failed to encode the local speech sample" }
    }
} finally {
    $say.Dispose()
    if ([IO.File]::Exists($temp)) { [IO.File]::Delete($temp) }
}
