param([Parameter(Mandatory=$true)][ValidateSet('Backup','Enable','Restore')][string]$Action)
$ErrorActionPreference='Stop'
$private=Join-Path $PSScriptRoot 'backend\.private'
$profileFile=Join-Path $private 'twilio.dpapi'
$backupFile=Join-Path $private 'voice-route.dpapi'
function Read-LocalRecord($file){
  $secret=ConvertTo-SecureString (Get-Content -LiteralPath $file -Raw)
  try{return (([Net.NetworkCredential]::new('', $secret)).Password | ConvertFrom-Json)}
  finally{$secret.Dispose()}
}
function Save-RouteRecord($record){
  $secret=ConvertTo-SecureString -String ($record | ConvertTo-Json -Compress) -AsPlainText -Force
  try{
    $encoded=ConvertFrom-SecureString $secret
    $temp=Join-Path $private ([IO.Path]::GetRandomFileName())
    [IO.File]::WriteAllText($temp,$encoded,[Text.Encoding]::ASCII)
    if(Test-Path -LiteralPath $backupFile){[IO.File]::Replace($temp,$backupFile,($backupFile+'.previous'))}
    else{[IO.File]::Move($temp,$backupFile)}
  }finally{$secret.Dispose()}
}
if(!(Test-Path -LiteralPath $profileFile)){throw 'Use Twilio-Profile.ps1 locally first.'}
$profile=Read-LocalRecord $profileFile
if($profile.account -cnotmatch '^AC[\da-fA-F]{32}$' -or $profile.number -notmatch '^\+[1-9]\d{6,14}$'){throw 'Invalid Twilio account or number.'}
$base='https://api.twilio.com/2010-04-01/Accounts/'+$profile.account+'/IncomingPhoneNumbers'
$auth='Basic '+[Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($profile.account+':'+$profile.token))
function Invoke-NumberApi($suffix,$fields=$null){
  $options=@{Uri=$base+$suffix;Headers=@{Authorization=$auth};MaximumRedirection=0;TimeoutSec=15}
  if($null -ne $fields){$options.Method='Post';$options.Body=$fields;$options.ContentType='application/x-www-form-urlencoded'}
  try{return Invoke-RestMethod @options}catch{throw 'Twilio did not confirm the requested operation. Inspect the number in the console.'}
}
function Get-CurrentRoute {
  $list=Invoke-NumberApi ('.json?PhoneNumber='+[Uri]::EscapeDataString($profile.number))
  $matching=@($list.incoming_phone_numbers | Where-Object {$_.phone_number -eq $profile.number -and $_.account_sid -eq $profile.account})
  if($matching.Count -ne 1 -or $matching[0].sid -cnotmatch '^PN[\da-fA-F]{32}$'){throw 'The number is not on this Twilio account.'}
  return $matching[0]
}
function Get-OfficeOrigin {
  $status=(& "$env:ProgramFiles\Tailscale\tailscale.exe" status --json | ConvertFrom-Json)
  $dns=$status.Self.DNSName.TrimEnd('.').ToLowerInvariant()
  if($dns -notmatch '^[a-z0-9.-]+\.ts\.net$'){throw 'Missing Tailscale host.'}
  return 'https://'+$dns
}
$current=Get-CurrentRoute
if(!(Test-Path -LiteralPath $backupFile)){
  if($Action -eq 'Restore'){throw 'No saved route.'}
  if($current.trunk_sid -cnotmatch '^TK[\da-fA-F]{32}$' -or $current.voice_application_sid){throw 'Expected the original SIP trunk.'}
  $route=[pscustomobject]@{
    enabled=$false;account=$profile.account;number=$profile.number;sid=$current.sid;origin=Get-OfficeOrigin
    trunk=$current.trunk_sid;url=$current.voice_url;method=$current.voice_method
    fallback=$current.voice_fallback_url;fallbackMethod=$current.voice_fallback_method
  }
  Save-RouteRecord $route
}
$route=Read-LocalRecord $backupFile
if($route.sid -ne $current.sid -or $route.account -ne $profile.account -or $route.number -ne $profile.number){throw 'Backup mismatch.'}
if($Action -eq 'Backup'){Write-Output 'Original route saved locally. No routing changes.';return}
$url=$route.origin+'/voice/office'
$onBridge=(!$current.trunk_sid -and !$current.voice_application_sid -and $current.voice_url -eq $url)
$onOriginal=($current.trunk_sid -eq $route.trunk -and !$current.voice_application_sid)
if(!$onOriginal -and !$onBridge){throw 'Route was changed externally. Refusing to overwrite it.'}
$launcher=Join-Path $PSScriptRoot 'Nadim.ps1'
$item='/'+$route.sid+'.json'
if($Action -eq 'Restore'){
  if($onBridge -or ($onOriginal -and $current.voice_url -eq $url)){
    $result=Invoke-NumberApi $item @{TrunkSid=$route.trunk;VoiceUrl=[string]$route.url;VoiceMethod=$route.method;VoiceFallbackUrl=[string]$route.fallback;VoiceFallbackMethod=$route.fallbackMethod}
    if($result.trunk_sid -ne $route.trunk){throw 'Twilio did not confirm the original trunk.'}
  }
  & $launcher -Stop
  $route.enabled=$false;Save-RouteRecord $route
  & $launcher
  Write-Output 'Original SIP route restored.'
  return
}
if($route.origin -ne (Get-OfficeOrigin)){throw 'The saved Funnel address changed.'}
if($onOriginal -and ($current.voice_url -ne $route.url -or $current.voice_fallback_url -ne $route.fallback)){throw 'Voice settings changed since backup.'}
try{
  & $launcher -Stop
  $route.enabled=$true;Save-RouteRecord $route
  & $launcher
  $log=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'AiKnowmads\Nadim\status.log'
  if(!(Select-String -Quiet -LiteralPath $log -Pattern ' office-bridge-listening$')){throw 'Voice bridge is not listening.'}
}catch{
  if(!$onBridge -and $route.enabled){
    $route.enabled=$false;Save-RouteRecord $route
    & $launcher -Stop
    & $launcher
  }
  throw 'Could not start the new bridge. No Twilio routing change requested.'
}
if(!$onBridge){
  $result=Invoke-NumberApi $item @{TrunkSid='';VoiceUrl=$url;VoiceMethod='POST';VoiceFallbackUrl=''}
  if($result.trunk_sid -or $result.voice_url -ne $url -or $result.voice_method -ne 'POST'){
    throw 'Twilio did not confirm the requested route. Check the console and restore the saved route.'
  }
}
Write-Output 'Twilio confirmed the incoming office route.'
