# Installs the trk command line for the current user:
#   irm https://issue-tracker-rose.vercel.app/install.ps1 | iex
# Run it again to upgrade. It never uses "exit": that would close your window.

function Install-Trk {
    $ErrorActionPreference = 'Stop'
    # The progress bar makes downloads very slow in Windows PowerShell 5.1.
    $ProgressPreference = 'SilentlyContinue'
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    $base = $env:TRK_INSTALL_BASE_URL
    if (-not $base) { $base = 'https://github.com/duynhannguyen/issue-tracker/releases/latest/download' }
    $dir = $env:TRK_INSTALL_DIR
    if (-not $dir) { $dir = Join-Path $env:LOCALAPPDATA 'Programs\trk' }
    $key = $env:TRK_INSTALL_ENV_KEY
    if (-not $key) { $key = 'HKCU:\Environment' }

    $arch = $env:PROCESSOR_ARCHITEW6432
    if (-not $arch) { $arch = $env:PROCESSOR_ARCHITECTURE }
    if ($arch -ne 'AMD64' -and $arch -ne 'ARM64') { throw "trk has no build for $arch" }
    $asset = "trk_windows_$($arch.ToLower()).exe"

    $temp = Join-Path ([IO.Path]::GetTempPath()) ('trk-' + [Guid]::NewGuid())
    New-Item -ItemType Directory -Path $temp | Out-Null
    try {
        $sums = Join-Path $temp 'checksums.txt'
        try {
            Invoke-WebRequest -UseBasicParsing -Uri "$base/checksums.txt" -OutFile $sums
        }
        catch {
            if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) {
                throw 'No trk release has been published yet.'
            }
            throw
        }
        $expected = $null
        foreach ($line in Get-Content -LiteralPath $sums) {
            $parts = $line -split '\s+'
            if ($parts.Count -ge 2 -and $parts[1].TrimStart('*') -eq $asset) { $expected = $parts[0] }
        }
        if (-not $expected) { throw "checksums.txt does not list $asset" }

        $download = Join-Path $temp 'trk.exe'
        Invoke-WebRequest -UseBasicParsing -Uri "$base/$asset" -OutFile $download
        # Not Get-FileHash: it can fail to load in 5.1 started from PowerShell 7.
        $sha = [System.Security.Cryptography.SHA256]::Create()
        $stream = [IO.File]::OpenRead($download)
        try { $actual = [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '') }
        finally { $stream.Dispose(); $sha.Dispose() }
        if ($actual -ne $expected) { throw "The download of $asset does not match its checksum. Nothing was installed." }

        New-Item -ItemType Directory -Path $dir -Force | Out-Null
        $target = Join-Path $dir 'trk.exe'
        $old = $null
        # Windows lets a running program be renamed, but not replaced.
        if (Test-Path -LiteralPath $target) {
            $old = "$target.$([Guid]::NewGuid()).old"
            Move-Item -LiteralPath $target -Destination $old
        }
        try { Move-Item -LiteralPath $download -Destination $target }
        catch {
            if ($old) { Move-Item -LiteralPath $old -Destination $target }
            throw
        }
        # A copy that still runs stays until the next upgrade.
        Get-ChildItem -LiteralPath $dir -Filter '*.old' | Remove-Item -Force -ErrorAction SilentlyContinue
    }
    finally {
        Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
    }

    if (-not (Test-Path $key)) { New-Item -Path $key -Force | Out-Null }
    # Read the text as stored, so that %VARIABLES% in it survive.
    $path = [string](Get-Item $key).GetValue('Path', '', 'DoNotExpandEnvironmentNames')
    $entries = @($path -split ';' | Where-Object { $_ })
    if ($entries -notcontains $dir) {
        New-ItemProperty -Path $key -Name 'Path' -Value (($entries + $dir) -join ';') -PropertyType ExpandString -Force | Out-Null
        # Removing a variable that does not exist only tells Windows to read them again.
        [Environment]::SetEnvironmentVariable('TRK_INSTALL_REFRESH', $null, 'User')
    }
    if (($env:Path -split ';') -notcontains $dir) { $env:Path = "$env:Path;$dir" }

    Write-Host "Installed $(& $target version) in $dir"
    Write-Host 'Next: create a token at https://issue-tracker-rose.vercel.app/settings/tokens, then run: trk login'
}

Install-Trk
