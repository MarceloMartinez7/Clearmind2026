# Derive launcher assets from the supplied ClearMind logo (Windows/.NET).
Add-Type -AssemblyName System.Drawing
$projectRoot = Split-Path $PSScriptRoot -Parent
$outputDir = Join-Path $projectRoot 'public/pwa'
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
$logo = [System.Drawing.Bitmap]::FromFile((Join-Path $projectRoot 'public/brand/adult-logo.png'))
$symbol = [System.Drawing.Bitmap]::new(940, 682)
$symbolGraphics = [System.Drawing.Graphics]::FromImage($symbol)
try {
    $symbolGraphics.Clear([System.Drawing.Color]::White)
    $symbolGraphics.DrawImage($logo, 0, 0, $logo.Width, $logo.Height)
    # The wordmark begins beside the lower part of the right wing.
    $wordmarkMask = [System.Drawing.PointF[]]@(
        [System.Drawing.PointF]::new(900, 230),
        [System.Drawing.PointF]::new(940, 230),
        [System.Drawing.PointF]::new(940, 682),
        [System.Drawing.PointF]::new(830, 682),
        [System.Drawing.PointF]::new(830, 290)
    )
    $symbolGraphics.FillPolygon([System.Drawing.Brushes]::White, $wordmarkMask)
    foreach ($asset in @(
        @{ Name = 'icon-192.png'; Size = 192; Scale = 0.88 },
        @{ Name = 'icon-512.png'; Size = 512; Scale = 0.88 },
        @{ Name = 'icon-maskable-512.png'; Size = 512; Scale = 0.72 },
        @{ Name = 'apple-touch-icon.png'; Size = 180; Scale = 0.88 }
    )) {
        $bitmap = [System.Drawing.Bitmap]::new($asset.Size, $asset.Size)
        $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
        try {
            $graphics.Clear([System.Drawing.Color]::White)
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $width = [float]($asset.Size * $asset.Scale)
            $height = [float]($width * $symbol.Height / $symbol.Width)
            $bounds = [System.Drawing.RectangleF]::new(($asset.Size - $width) / 2, ($asset.Size - $height) / 2, $width, $height)
            $graphics.DrawImage($symbol, $bounds)
            $bitmap.Save((Join-Path $outputDir $asset.Name), [System.Drawing.Imaging.ImageFormat]::Png)
        } finally {
            $graphics.Dispose()
            $bitmap.Dispose()
        }
    }
} finally {
    $symbolGraphics.Dispose()
    $symbol.Dispose()
    $logo.Dispose()
}
