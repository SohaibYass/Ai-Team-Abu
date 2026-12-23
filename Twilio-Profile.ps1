param([string]$Number='')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$private=Join-Path $PSScriptRoot 'backend\.private'
$destination=Join-Path $private 'twilio.dpapi'
if(Test-Path -LiteralPath $destination){throw 'A protected Twilio profile already exists.'}
$dialog=New-Object Windows.Forms.Form
$dialog.Text='AiKnowmads | Nadim and Leen'
$dialog.ClientSize=New-Object Drawing.Size(550,360)
$dialog.StartPosition='CenterScreen'
$dialog.FormBorderStyle='FixedDialog'
$dialog.MaximizeBox=$false
$dialog.Font=New-Object Drawing.Font('Segoe UI',10)
function Add-ProfileField($label,$top,$value){
  $text=New-Object Windows.Forms.Label
  $text.SetBounds(18,$top,510,24);$text.Text=$label
  $box=New-Object Windows.Forms.TextBox
  $box.SetBounds(18,($top+25),510,28);$box.Text=$value
  $dialog.Controls.AddRange(@($text,$box))
  return $box
}
$account=Add-ProfileField 'Twilio Account SID (AC...)' 16 ''
$token=Add-ProfileField 'Twilio Auth Token' 80 ''
$token.UseSystemPasswordChar=$true
$phone=Add-ProfileField 'Existing incoming number (including + and country code)' 144 $Number
if($Number){$phone.ReadOnly=$true}
$info=New-Object Windows.Forms.Label
$info.SetBounds(18,215,510,64)
$info.Text='Use console.twilio.com. This saves encrypted settings for your Windows account. The assistant will back up the existing route before switching this number to the two voices.'
$save=New-Object Windows.Forms.Button
$save.SetBounds(255,296,272,42);$save.Text='Save encrypted settings locally'
$cancel=New-Object Windows.Forms.Button
$cancel.SetBounds(18,296,120,42);$cancel.Text='Cancel'
$cancel.Add_Click({$dialog.Close()})
$save.Add_Click({
  if($account.Text.Trim() -cnotmatch '^AC[\da-fA-F]{32}$' -or $token.Text.Trim() -notmatch '^[\da-f]{32}$' -or $phone.Text.Trim() -notmatch '^\+[1-9]\d{6,14}$'){
    $info.Text='Check the Account SID, 32-character Auth Token and international phone number.';return
  }
  try{
    $record=@{account=$account.Text.Trim();token=$token.Text.Trim();number=$phone.Text.Trim()} | ConvertTo-Json -Compress
    $encrypted=ConvertFrom-SecureString (ConvertTo-SecureString -String $record -AsPlainText -Force)
    $null=New-Item -ItemType Directory -Force -Path $private
    $handle=[IO.File]::Open($destination,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try{$bytes=[Text.Encoding]::ASCII.GetBytes($encrypted);$handle.Write($bytes,0,$bytes.Length)}finally{$handle.Dispose()}
    $token.Clear()
    $dialog.Close()
  }catch{$info.Text='The encrypted settings could not be saved. Check if a profile already exists.'}
})
$dialog.Controls.AddRange(@($info,$cancel,$save))
$dialog.AcceptButton=$save
$dialog.CancelButton=$cancel
try{$null=$dialog.ShowDialog()}finally{$dialog.Dispose()}
