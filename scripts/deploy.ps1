# Premiano -> Cloudflare Workers (Static Assets) deploy
# wrangler needs Node >= 22.19; system PATH node is 20.x.
# Prepend a suitable Node dir for this session only (no global change).
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$nodeCandidates = @(
  'C:\Users\Atlas OS\AppData\Local\Author Software\nvm\.nodejs',
  'C:\Users\Atlas OS\AppData\Local\pi-node\current'
)
$nodeDir = $null
foreach ($c in $nodeCandidates) {
  $exe = Join-Path $c 'node.exe'
  if (Test-Path $exe) {
    $v = (& $exe --version).TrimStart('v')
    if ([version]$v -ge [version]'22.19.0') { $nodeDir = $c; break }
  }
}
if (-not $nodeDir) { throw 'Node >= 22.19 not found. Install one via nvm, then retry.' }
$env:Path = $nodeDir + ';' + $env:Path

bun run build
if ($LASTEXITCODE -ne 0) { throw 'build failed' }
bunx wrangler deploy @args
exit $LASTEXITCODE