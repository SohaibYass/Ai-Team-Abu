param([switch]$Stop,[switch]$NoBrowser)
$ErrorActionPreference='Stop'
$folder=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'AiKnowmads\Nadim'
$info=Join-Path $folder 'stage.json'
$log=Join-Path $folder 'status.log'
$base='http://127.0.0.1:4178'
$found=$false
if(Test-Path -LiteralPath $info) {
  $old=Get-Content -LiteralPath $info -Raw | ConvertFrom-Json
  $proc=Get-Process -Id $old.pid -ErrorAction SilentlyContinue
  if ($proc -and $proc.ProcessName -eq 'node' -and ($proc.StartTime.ToUniversalTime().Ticks.ToString() -eq $old.started)) {
    $found=$true
    $secure=ConvertTo-SecureString $old.secret
    $key=([System.Net.NetworkCredential]::new('', $secure)).Password
  }
}
if ($Stop) {
  if($found) {
    $null=Invoke-WebRequest -Method Post -Uri "$base/stop" -Headers @{Authorization="Bearer $key"} -UseBasicParsing -TimeoutSec 6
    if(-not $proc.WaitForExit(12000)){throw "Nadim is still closing. Leave any active call to finish."}
  }
  Write-Output 'Nadim stopped.'
  return
}
if(-not $found) {
  $bins=@((Get-Command node.exe -All -ErrorAction SilentlyContinue).Source)
  $bins+=@('C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt\dependencies\node\bin\node.exe',(Join-Path $env:USERPROFILE '.codex\skills\excalidraw-diagram\references\.venv\Lib\site-packages\playwright\driver\node.exe'))
  $node=$bins | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) -and (Get-Item -LiteralPath $_).VersionInfo.ProductVersion -match '^24\.(1[5-9]|[2-9][0-9])\.' } | Select-Object -First 1
  if(-not $node){throw 'Nadim requires Node 24.15 or a newer 24.x runtime.'}
  $profilePath=Join-Path $PSScriptRoot 'backend\.private\phone-settings.dpapi'
  $protected=ConvertTo-SecureString (Get-Content -LiteralPath $profilePath -Raw)
  $null=New-Item -ItemType Directory -Force -Path (Join-Path $PSScriptRoot 'backend\.runtime')
  $null=New-Item -ItemType Directory -Force -Path $folder
  [System.IO.File]::WriteAllText($log,'')
  $bytes=New-Object 'byte[]' 32
  $rng=[Security.Cryptography.RandomNumberGenerator]::Create()
  try{$rng.GetBytes($bytes)}finally{$rng.Dispose()}
  $key=[Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+','-').Replace('/','_')
  $secret=ConvertFrom-SecureString (ConvertTo-SecureString -String $key -AsPlainText -Force)
  $env:NADIM_STAGE_KEY=$key
  $env:LOCALAPPDATA=[Environment]::GetFolderPath('LocalApplicationData')
  try {
    $env:NADIM_TWILIO=$null
    $routeFile=Join-Path $PSScriptRoot 'backend\.private\voice-route.dpapi'
    if(Test-Path -LiteralPath $routeFile){
      $r=ConvertTo-SecureString (Get-Content -LiteralPath $routeFile -Raw)
      $route=([System.Net.NetworkCredential]::new('', $r)).Password | ConvertFrom-Json
      $r.Dispose()
      if($route.enabled){
        $p=ConvertTo-SecureString (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'backend\.private\twilio.dpapi') -Raw)
        $profile=([System.Net.NetworkCredential]::new('', $p)).Password | ConvertFrom-Json
        $p.Dispose()
        if($route.account -ne $profile.account -or $route.number -ne $profile.number){throw 'Twilio profile mismatch.'}
        $env:NADIM_TWILIO=@{account=$profile.account;token=$profile.token;number=$profile.number;origin=$route.origin} | ConvertTo-Json -Compress
      }
    }
    $env:NADIM_PHONE_SETTINGS=([System.Net.NetworkCredential]::new('', $protected)).Password
    $proc=Start-Process -FilePath $node -WorkingDirectory $PSScriptRoot -ArgumentList @('--no-warnings','nadim-live.mjs') -WindowStyle Hidden -PassThru
  } finally {
    Remove-Item -LiteralPath Env:NADIM_STAGE_KEY,Env:NADIM_PHONE_SETTINGS,Env:NADIM_TWILIO -ErrorAction SilentlyContinue
    $protected.Dispose()
  }
  @{pid=$proc.Id;started=$proc.StartTime.ToUniversalTime().Ticks.ToString();secret=$secret} | ConvertTo-Json | Set-Content -LiteralPath $info -Encoding ascii
}
for($i=0;$i -lt 100;$i++){
  if($proc.HasExited){break}
  $line=Get-Content -LiteralPath $log -Tail 1
  if ($line -match ' ready$'){
    Write-Output "Nadim local display and phone route ready. PID $($proc.Id)"
    if(-not $NoBrowser){Start-Process -FilePath "$base/live#$key"}
    return
  }
  Start-Sleep -Milliseconds 300
}
Get-Content -LiteralPath $log -Tail 4
throw 'The phone route is not ready. Do not call yet.'
