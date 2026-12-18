# Motor de voz: usa las voces instaladas en Windows.
# Recibe una peticion JSON (en base64) por linea y responde con una linea JSON.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false

Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
[void][Windows.Media.SpeechSynthesis.SpeechSynthesisStream, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
[void][Windows.Media.Core.SpeechCue, Windows.Media.Core, ContentType = WindowsRuntime]

$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and
  $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1
$asTask = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])

function Get-VoiceList {
  @([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | ForEach-Object {
    @{ id = $_.Id; name = $_.DisplayName; lang = $_.Language; gender = "$($_.Gender)" }
  })
}

function New-Speech($request) {
  $synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
  try {
    $voice = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices |
      Where-Object { $_.Id -eq $request.voice } | Select-Object -First 1
    if ($voice) { $synth.Voice = $voice }
    $synth.Options.SpeakingRate = [Math]::Max(0.5, [Math]::Min(6.0, [double]$request.rate))
    $synth.Options.AudioPitch = [Math]::Max(0.0, [Math]::Min(2.0, [double]$request.pitch))
    $synth.Options.IncludeWordBoundaryMetadata = $true

    $task = $asTask.Invoke($null, @($synth.SynthesizeTextToStreamAsync([string]$request.text)))
    $stream = $task.GetAwaiter().GetResult()

    $words = New-Object System.Collections.ArrayList
    foreach ($track in $stream.TimedMetadataTracks) {
      if ($track.Id -ne 'SpeechWord') { continue }
      foreach ($cue in $track.Cues) {
        [void]$words.Add(@($cue.StartTime.TotalSeconds, $cue.StartPositionInInput, $cue.EndPositionInInput))
      }
    }

    $reader = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($stream)
    $memory = New-Object System.IO.MemoryStream
    $reader.CopyTo($memory)
    $reader.Dispose()
    @{ audio = [Convert]::ToBase64String($memory.ToArray()); words = $words }
  } finally { $synth.Dispose() }
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $id = $null
  try {
    $request = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)) | ConvertFrom-Json
    $id = $request.id
    if ($request.type -eq 'voices') { $result = @{ voices = @(Get-VoiceList) } }
    else { $result = New-Speech $request }
    $result.id = $id
  } catch {
    $result = @{ id = $id; error = "$($_.Exception.Message)" }
  }
  [Console]::Out.WriteLine((ConvertTo-Json $result -Compress -Depth 5))
}
