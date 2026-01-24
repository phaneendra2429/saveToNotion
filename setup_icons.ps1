$dest = "d:\3.My_Projects\Porfolio\Side projects\Save_to_notion\icons"
# Ensure dir exists
if (-not (Test-Path $dest)) {
    New-Item -ItemType Directory -Force -Path $dest
}

# 1x1 Red Pixel PNG Base64
$b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
$bytes = [System.Convert]::FromBase64String($b64)

[System.IO.File]::WriteAllBytes("$dest\icon16.png", $bytes)
[System.IO.File]::WriteAllBytes("$dest\icon48.png", $bytes)
[System.IO.File]::WriteAllBytes("$dest\icon128.png", $bytes)

Write-Host "Generated placeholder icons."
