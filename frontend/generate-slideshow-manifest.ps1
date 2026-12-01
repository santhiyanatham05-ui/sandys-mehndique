$ErrorActionPreference = "Stop"

$imageFolder = Join-Path $PSScriptRoot "images\slideshow"
$manifestPath = Join-Path $PSScriptRoot "slideshow-images.json"
$supportedExtensions = @(".png", ".jpg", ".jpeg", ".webp")

if (-not (Test-Path -LiteralPath $imageFolder -PathType Container)) {
  throw "Slideshow image folder not found: $imageFolder"
}

$images = @(
  Get-ChildItem -LiteralPath $imageFolder -File |
    Where-Object { $supportedExtensions -contains $_.Extension.ToLowerInvariant() } |
    Sort-Object Name |
    ForEach-Object { "slideshow/$($_.Name)" }
)

$manifest = @{ images = $images } | ConvertTo-Json -Depth 3
$encoding = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($manifestPath, $manifest, $encoding)

Write-Output "Wrote $($images.Count) slideshow image(s) to $manifestPath"
