# GDRT website companion: optional Windows-only hotkey sender.
# Reads the existing Connect localhost snapshot. No game or mod modification.
# Run locally from the folder containing gdrt-completion-hotkey.json.
param([string]$ConfigPath = (Join-Path $PSScriptRoot 'gdrt-completion-hotkey.json'), [switch]$EnableTestButton)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Windows is required.' }
Add-Type -AssemblyName System.Net.Http
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class GdrtClipInput {
 [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx,dy; public uint data,flags,time; public UIntPtr extra; }
 [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk,scan; public uint flags,time; public UIntPtr extra; }
 [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mouse; [FieldOffset(0)] public KEYBDINPUT key; }
 [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION data; }
 [DllImport("user32.dll")] static extern uint SendInput(uint count, INPUT[] input, int size);
 [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window,out uint process);
 public static uint ForegroundProcess(){uint p; GetWindowThreadProcessId(GetForegroundWindow(),out p);return p;}
 static INPUT Key(int vk,bool up){ var i=new INPUT(); i.type=1; i.data.key.vk=(ushort)vk; i.data.key.flags=(up?2u:0u)|((vk>=33&&vk<=40||vk==45||vk==46||vk==91||vk==111)?1u:0u);return i; }
 public static bool Send(int[] keys){
  foreach(int k in new[]{16,17,18,91,92})if((GetAsyncKeyState(k)&0x8000)!=0)return false;
  foreach(int k in keys)if((GetAsyncKeyState(k)&0x8000)!=0)return false;
  var events=new INPUT[keys.Length*2];
  for(int j=0;j<keys.Length;j++){events[j]=Key(keys[j],false);events[events.Length-1-j]=Key(keys[j],true);}
  int size=Marshal.SizeOf(typeof(INPUT)); uint sent=SendInput((uint)events.Length,events,size);
  if(sent==(uint)events.Length)return true;
  int held=(int)sent<keys.Length?(int)sent:events.Length-(int)sent;
  if(held>0){var release=new INPUT[held];for(int j=0;j<held;j++)release[j]=Key(keys[held-1-j],true);SendInput((uint)release.Length,release,size);}
  return false;
 }
}
'@
function Convert-ClipKeys([string]$Shortcut) {
 if ([string]::IsNullOrWhiteSpace($Shortcut) -or $Shortcut.Length -gt 60) { return }
 $mods = @{ CTRL=17; CONTROL=17; STRG=17; SHIFT=16; ALT=18; WIN=91 }
 $named = @{ SPACE=32; ENTER=13; TAB=9; ESCAPE=27; HOME=36; END=35; INSERT=45; DELETE=46; PAGEUP=33; PAGEDOWN=34; LEFT=37; RIGHT=39; UP=38; DOWN=40; PRINTSCREEN=44; BACKSPACE=8 }
 $parts = @($Shortcut.ToUpperInvariant().Split('+') | ForEach-Object { $_.Trim() })
 $keys = New-Object 'System.Collections.Generic.List[int]'
 for($i=0;$i -lt $parts.Count-1;$i++){
  if(!$mods.ContainsKey($parts[$i]) -or $keys.Contains([int]$mods[$parts[$i]])){return}
  $keys.Add([int]$mods[$parts[$i]])
 }
 $k=$parts[$parts.Count-1]
 if($k -match '^F([1-9]|1[0-9]|2[0-4])$'){$keys.Add(111+[int]$Matches[1])}
 elseif($k -match '^[A-Z0-9]$'){$keys.Add([int][char]$k)}
 elseif($k -match '^NUMPAD([0-9])$'){$keys.Add(96+[int]$Matches[1])}
 elseif($named.ContainsKey($k)){$keys.Add([int]$named[$k])}
 else{return}
 $keys.ToArray()
}
function Get-ConfiguredClipKeys {
 if(Test-Path -LiteralPath $ConfigPath){
  try{
   $cfg=Get-Content -LiteralPath $ConfigPath -Raw|ConvertFrom-Json
   if($cfg.enabled -is [bool] -and $cfg.enabled){Convert-ClipKeys $cfg.hotkey}
  }catch{}
 }
}
function Send-CompletionShortcut([int[]]$Keys) {
 if(!$Keys.Count){return 'disabled'}
 $pidFg=[GdrtClipInput]::ForegroundProcess()
 $proc=Get-Process -Id $pidFg -ErrorAction SilentlyContinue
 if(!$proc -or $proc.ProcessName -ine 'GeometryDash'){return 'focus'}
 if([GdrtClipInput]::Send($Keys)){return 'sent'}
 return 'input-failed'
}
function Show-CompletionTestButton {
 # Explicit local-only diagnostic mode: never read/write run history or emit a completion event.
 Add-Type -AssemblyName System.Windows.Forms
 Add-Type -AssemblyName System.Drawing
 $form=New-Object System.Windows.Forms.Form
 $form.Text='GDRT - Private Hotkey Test'
 $form.ClientSize=New-Object System.Drawing.Size(440,160)
 $form.StartPosition='CenterScreen'
 $button=New-Object System.Windows.Forms.Button
 $button.Text='Simulate level completion (test only)'
 $button.Location=New-Object System.Drawing.Point(20,20)
 $button.Size=New-Object System.Drawing.Size(400,42)
 $status=New-Object System.Windows.Forms.Label
 $status.Location=New-Object System.Drawing.Point(20,75)
 $status.Size=New-Object System.Drawing.Size(400,65)
 $status.Text='No real completion is recorded. Enable the configured hotkey first.'
 $form.Controls.Add($button)
 $form.Controls.Add($status)
 $timer=New-Object System.Windows.Forms.Timer
 $timer.Interval=100
 $state=@{deadline=[DateTime]::MinValue;armed=$false}
 $button.Add_Click({
  if($state.armed){return}
  if(!@(Get-ConfiguredClipKeys).Count){$status.Text='Hotkey disabled, invalid or config missing.';return}
  $state.armed=$true
  $state.deadline=[DateTime]::UtcNow.AddSeconds(5)
  $button.Enabled=$false
  $status.Text='Switch to Geometry Dash now (5 seconds).'
  $timer.Start()
 })
 $timer.Add_Tick({
  $remaining=($state.deadline-[DateTime]::UtcNow).TotalSeconds
  if($remaining -gt 0){$status.Text=('Switch to Geometry Dash: '+[Math]::Ceiling($remaining)+' s');return}
  $timer.Stop()
  $state.armed=$false
  try{
   switch(Send-CompletionShortcut -Keys @(Get-ConfiguredClipKeys)){
    'sent' {$status.Text='Test shortcut sent. Check Medal. No run recorded.'}
    'focus' {$status.Text='Test canceled: Geometry Dash was not in the foreground.'}
    'disabled' {$status.Text='Test canceled: hotkey disabled or invalid.'}
    default {$status.Text='Test failed: input blocked or keys already held.'}
   }
  }catch{$status.Text='Test failed: '+$_.Exception.Message}
  finally{$button.Enabled=$true}
 })
 try{[void]$form.ShowDialog()}finally{$timer.Stop();$timer.Dispose();$form.Dispose()}
}
$mutex=[System.Threading.Mutex]::new($false,'Local\GDRT-Website-Completion-Hotkey')
$locked=$false;$http=$null
try{
 $locked=$mutex.WaitOne(0)
 if(!$locked){throw 'A GDRT clip helper is already running.'}
 if($EnableTestButton){Show-CompletionTestButton;return}
 $handler=New-Object System.Net.Http.HttpClientHandler
 $handler.UseProxy=$false;$handler.AllowAutoRedirect=$false;$handler.UseCookies=$false
 $http=[System.Net.Http.HttpClient]::new($handler)
 $http.Timeout=[TimeSpan]::FromSeconds(2)
 $tokenPath=Join-Path $env:LOCALAPPDATA 'GeometryDash\geode\mods\gdrt.connect\connect-token.txt'
 $seen=New-Object 'System.Collections.Generic.HashSet[string]'
 $started=[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
 $initialized=$false
 Write-Host 'GDRT completion hotkey helper running. Ctrl+C stops it.'
 Write-Host "Config: $ConfigPath"
 while($true){
  try{
   if(!(Test-Path -LiteralPath $tokenPath)){Start-Sleep -Seconds 2;continue}
   $token=(Get-Content -LiteralPath $tokenPath -Raw).Trim()
   if($token -cnotmatch '^[a-f0-9]{64}$'){Start-Sleep -Seconds 2;continue}
   $req=[System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get,'http://127.0.0.1:28491/v1/snapshot')
   $req.Headers.Authorization=[System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer',$token)
   $res=$null
   try{
    $res=$http.SendAsync($req).GetAwaiter().GetResult()
    if(!$res.IsSuccessStatusCode){Start-Sleep -Seconds 1;continue}
    $raw=$res.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    if($raw.Length -gt 4194304){Start-Sleep -Seconds 1;continue}
    $snap=$raw|ConvertFrom-Json
   }finally{if($res){$res.Dispose()};$req.Dispose()}
   if($snap.version -ne 3 -or $snap.historySaved -isnot [bool] -or !$snap.historySaved){Start-Sleep -Seconds 1;continue}
   $keys=@(Get-ConfiguredClipKeys)
   $now=[DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
   foreach($r in @($snap.runs)){
    if($r.uid -cnotmatch '^[a-f0-9]{32}$' -or !$seen.Add([string]$r.uid)){continue}
    # First snapshot is baseline, never a request to clip buffered history.
    if(!$initialized -or !$keys.Count -or $r.timestamp -lt $started -or $r.timestamp -lt ($now-12) -or $r.timestamp -gt ($now+2)){continue}
    if($r.levelId -le 22 -or $r.from -ne 0 -or $r.to -ne 100 -or $r.end -cne 'complete' -or $r.integrity -cne 'clear' -or $r.eligible -isnot [bool] -or !$r.eligible -or $r.practice -isnot [bool] -or $r.practice -or $r.startPos -isnot [bool] -or $r.startPos){continue}
    # Only send to the intended game when it is foreground; never other apps.
    if((Send-CompletionShortcut -Keys $keys) -eq 'sent'){Write-Host ('Clip shortcut sent for level #'+$r.levelId)}
   }
   $initialized=$true
  }catch{Start-Sleep -Seconds 1}
  Start-Sleep -Milliseconds 500
 }
}finally{if($http){$http.Dispose()};if($locked){$mutex.ReleaseMutex()};$mutex.Dispose()}
