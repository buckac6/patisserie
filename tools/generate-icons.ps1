# Генерация PNG-иконок для PWA «ПАТИССЕРИ» (вишенки на карамельной плитке).
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "assets\icons"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function Add-RoundRect {
  param(
    [System.Drawing.Drawing2D.GraphicsPath]$Path,
    [float]$X, [float]$Y, [float]$W, [float]$H, [float]$R
  )
  $d = 2 * $R
  $Path.AddArc($X, $Y, $d, $d, 180, 90)
  $Path.AddArc($X + $W - $d, $Y, $d, $d, 270, 90)
  $Path.AddArc($X + $W - $d, $Y + $H - $d, $d, $d, 0, 90)
  $Path.AddArc($X, $Y + $H - $d, $d, $d, 90, 90)
  $Path.CloseFigure()
}

function New-Icon {
  param([int]$Size, [string]$File, [bool]$FullBleed, [double]$TileScale)

  $bmp = [System.Drawing.Bitmap]::new($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  if ($FullBleed) {
    $g.Clear([System.Drawing.ColorTranslator]::FromHtml("#0D0705"))
  } else {
    $bgPath = [System.Drawing.Drawing2D.GraphicsPath]::new()
    Add-RoundRect -Path $bgPath -X 0 -Y 0 -W $Size -H $Size -R ($Size * 0.22)
    $bgBrush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml("#0D0705"))
    $g.FillPath($bgBrush, $bgPath)
    $bgBrush.Dispose()
    $bgPath.Dispose()
  }

  $tile = [float]($Size * $TileScale)
  $tx = [float](($Size - $tile) / 2.0)
  $ty = $tx
  $tilePath = [System.Drawing.Drawing2D.GraphicsPath]::new()
  Add-RoundRect -Path $tilePath -X $tx -Y $ty -W $tile -H $tile -R ($tile * 0.31)
  $rect = [System.Drawing.RectangleF]::new($tx, $ty, $tile, $tile)
  $brush = [System.Drawing.Drawing2D.LinearGradientBrush]::new(
    $rect,
    [System.Drawing.ColorTranslator]::FromHtml("#FFE7C7"),
    [System.Drawing.ColorTranslator]::FromHtml("#E87F6A"),
    [float]45.0
  )
  $blend = [System.Drawing.Drawing2D.ColorBlend]::new(3)
  $blend.Colors = @(
    [System.Drawing.ColorTranslator]::FromHtml("#FFE7C7"),
    [System.Drawing.ColorTranslator]::FromHtml("#F3B06B"),
    [System.Drawing.ColorTranslator]::FromHtml("#E87F6A")
  )
  $blend.Positions = @([float]0.0, [float]0.55, [float]1.0)
  $brush.InterpolationColors = $blend
  $g.FillPath($brush, $tilePath)
  $brush.Dispose()
  $tilePath.Dispose()

  # Координаты в системе 40x40 из логотипа.
  function P([double]$u, [double]$v) {
    return [System.Drawing.PointF]::new([float]($tx + $u / 40.0 * $tile), [float]($ty + $v / 40.0 * $tile))
  }

  $stemPen = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml("#4C2415"), [float](2.0 / 40.0 * $tile))
  $stemPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $stemPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawBezier($stemPen, (P 20 23), (P 19.5 18.5), (P 16 14), (P 11 13))
  $g.DrawBezier($stemPen, (P 20 23), (P 20.5 18.5), (P 24 14), (P 29 13))
  $stemPen.Dispose()

  # Листик.
  $leafPts = [System.Drawing.PointF[]]@(
    (P 20 23), (P 23.5 18), (P 28 16.8), (P 33 19.5), (P 29 24), (P 24 25.2)
  )
  $leafBrush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml("#6F9F54"))
  $g.FillClosedCurve($leafBrush, $leafPts, [System.Drawing.Drawing2D.FillMode]::Winding, [float]0.35)
  $leafBrush.Dispose()

  # Ягоды.
  $berryBrush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml("#E23E5E"))
  $berryPath = [System.Drawing.Drawing2D.GraphicsPath]::new()
  $berryPath.AddEllipse([float]($tx + 7.5 / 40.0 * $tile), [float]($ty + 21.0 / 40.0 * $tile), [float](14.0 / 40.0 * $tile), [float](14.0 / 40.0 * $tile))
  $berryPath.AddEllipse([float]($tx + 20.8 / 40.0 * $tile), [float]($ty + 22.8 / 40.0 * $tile), [float](12.4 / 40.0 * $tile), [float](12.4 / 40.0 * $tile))
  $g.FillPath($berryBrush, $berryPath)
  $berryBrush.Dispose()
  $berryPath.Dispose()

  # Блики.
  $hiBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(150, 255, 255, 255))
  $g.FillEllipse($hiBrush, [float]($tx + 10.2 / 40.0 * $tile), [float]($ty + 23.4 / 40.0 * $tile), [float](3.6 / 40.0 * $tile), [float](2.4 / 40.0 * $tile))
  $g.FillEllipse($hiBrush, [float]($tx + 23.0 / 40.0 * $tile), [float]($ty + 25.0 / 40.0 * $tile), [float](3.0 / 40.0 * $tile), [float](2.0 / 40.0 * $tile))
  $hiBrush.Dispose()

  $g.Dispose()
  $path = Join-Path $outDir $File
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  Write-Host "saved $File"
}

New-Icon -Size 192 -File "icon-192.png" -FullBleed $false -TileScale 0.8
New-Icon -Size 512 -File "icon-512.png" -FullBleed $false -TileScale 0.8
New-Icon -Size 512 -File "icon-maskable-512.png" -FullBleed $true -TileScale 0.68
New-Icon -Size 180 -File "apple-touch-icon.png" -FullBleed $true -TileScale 0.8
