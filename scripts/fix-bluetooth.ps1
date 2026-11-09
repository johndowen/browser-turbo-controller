# fix-bluetooth.ps1
# Resets the Intel Wireless Bluetooth adapter, escalating until it reports OK.
# Run:  right-click > Run with PowerShell   (it self-elevates), or use fix-bluetooth.cmd

# --- self-elevate ---------------------------------------------------------
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
           ).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    exit
}

$ErrorActionPreference = 'Continue'

# Intel adapter from your machine: USB\VID_8087&PID_0026. Match on hardware ID
# (stable) rather than the friendly name, which disappears when the device errors.
$HwPattern = 'USB\VID_8087&PID_0026*'

function Get-Adapter {
    Get-PnpDevice -PresentOnly:$false -ErrorAction SilentlyContinue |
        Where-Object { $_.InstanceId -like $HwPattern } | Select-Object -First 1
}

function Test-Healthy {
    $a = Get-Adapter
    if (-not $a -or $a.Status -ne 'OK') { return $false }
    # the Bluetooth service must be running and the enumerator children present
    $svc = Get-Service bthserv -ErrorAction SilentlyContinue
    $kids = Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue | Where-Object Status -eq 'OK'
    return ($svc.Status -eq 'Running' -and @($kids).Count -ge 2)
}

function Show-Status {
    Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue |
        Select-Object Status, FriendlyName | Format-Table -AutoSize | Out-String | Write-Host
}

function Wait-Healthy([int]$Seconds = 20) {
    for ($i = 0; $i -lt $Seconds; $i++) {
        if (Test-Healthy) { return $true }
        Start-Sleep 1
    }
    return $false
}

function Done([string]$msg) {
    Write-Host "`nFIXED: $msg" -ForegroundColor Green
    Show-Status
    Read-Host 'Press Enter to close'
    exit 0
}

Write-Host 'Bluetooth fix starting...' -ForegroundColor Cyan
Show-Status
if (Test-Healthy) { Done 'Bluetooth was already healthy.' }

# --- step 1: restart the Bluetooth services -------------------------------
Write-Host '[1/4] Restarting Bluetooth services...'
Restart-Service bthserv -Force -ErrorAction SilentlyContinue
Get-Service 'BluetoothUserService*' -ErrorAction SilentlyContinue | Restart-Service -Force -ErrorAction SilentlyContinue
if (Wait-Healthy 10) { Done 'Services restarted.' }

# --- step 2: enable the adapter -------------------------------------------
Write-Host '[2/4] Enabling the adapter...'
$a = Get-Adapter
if ($a) {
    pnputil /enable-device "$($a.InstanceId)" | Out-Null
    if (Wait-Healthy 10) { Done 'Adapter enabled.' }
}

# --- step 3: uninstall device + rescan (what fixed it in Device Manager) --
Write-Host '[3/4] Removing the device and rescanning (driver package is kept)...'
$a = Get-Adapter
if ($a) { pnputil /remove-device "$($a.InstanceId)" | Out-Null }
Start-Sleep 3
pnputil /scan-devices | Out-Null
Restart-Service bthserv -Force -ErrorAction SilentlyContinue
if (Wait-Healthy 30) { Done 'Device reinstalled via rescan.' }

# --- step 4: second rescan, after a longer pause --------------------------
Write-Host '[4/4] One more rescan...'
Start-Sleep 5
pnputil /scan-devices | Out-Null
if (Wait-Healthy 30) { Done 'Device came back on second rescan.' }

Write-Host "`nNOT FIXED automatically." -ForegroundColor Red
Show-Status
Write-Host 'Do a full Shut down (hold Shift while clicking Shut down), wait 10s, power on.'
Write-Host 'If it is still in Error, the driver needs reinstalling from Intel.'
Read-Host 'Press Enter to close'
exit 1
