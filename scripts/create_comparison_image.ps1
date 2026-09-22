Add-Type -AssemblyName System.Drawing

$img1Path = "C:\Users\user\.gemini\antigravity-ide\brain\f989331c-ceb5-4894-99db-ddb9dc0636c3\01_pre_registration_1790073867101.png"
$img2Path = "C:\Users\user\.gemini\antigravity-ide\brain\f989331c-ceb5-4894-99db-ddb9dc0636c3\02_post_registration_stampbook_1790074258054.png"
$img3Path = "C:\Users\user\.gemini\antigravity-ide\brain\f989331c-ceb5-4894-99db-ddb9dc0636c3\03_checkin_complete_100pt_1790074538368.png"
$img4Path = "C:\Users\user\.gemini\antigravity-ide\brain\f989331c-ceb5-4894-99db-ddb9dc0636c3\04_next_spot_recommendation_1790074626966.png"

$img1 = [System.Drawing.Image]::FromFile($img1Path)
$img2 = [System.Drawing.Image]::FromFile($img2Path)
$img3 = [System.Drawing.Image]::FromFile($img3Path)
$img4 = [System.Drawing.Image]::FromFile($img4Path)

Write-Host "Img1: $($img1.Width)x$($img1.Height)"
Write-Host "Img2: $($img2.Width)x$($img2.Height)"
Write-Host "Img3: $($img3.Width)x$($img3.Height)"
Write-Host "Img4: $($img4.Width)x$($img4.Height)"

# 4枚を横並び（または2x2）に配置
# 幅390px前後のスマホ画面なので、4枚横並び (幅 390*4 + パディング = 約1650px)
# 上部にタイトルヘッダーバー、各画像の上に番号とタイトルラベルを配置

$cardW = 390
$cardH = 690
$margin = 20
$headerH = 80
$labelH = 40

$totalW = ($cardW * 4) + ($margin * 5)
$totalH = $headerH + $labelH + $cardH + $margin

$canvas = New-Object System.Drawing.Bitmap($totalW, $totalH)
$gfx = [System.Drawing.Graphics]::FromImage($canvas)
$gfx.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$gfx.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

# 背景グラデーション風塗りつぶし
$bgColor = [System.Drawing.Color]::FromArgb(245, 248, 252)
$gfx.Clear($bgColor)

# ヘッダー背景
$headerBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(23, 60, 97))
$gfx.FillRectangle($headerBrush, 0, 0, $totalW, $headerH)

# ヘッダータイトル文字
$titleFont = New-Object System.Drawing.Font("Meiryo UI", 18, [System.Drawing.FontStyle]::Bold)
$titleBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
$gfx.DrawString("ご縁ガール 会員体験 4画面一連フロー比較（スマートフォン実機ブラウザ表示）", $titleFont, $titleBrush, 24, 16)

$subFont = New-Object System.Drawing.Font("Meiryo UI", 10, [System.Drawing.FontStyle]::Regular)
$subBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(210, 230, 250))
$gfx.DrawString("①登録前（案内） ➜ ②登録後（マイご縁帳） ➜ ③チェックイン後（100pt演出） ➜ ④2施設目案内（おすすめ・詳細）", $subFont, $subBrush, 26, 48)

# 各ステップのラベルと画像描画
$steps = @(
  @{ Num = "① 登録前画面"; Sub = "ウェルカム案内・3キャラ紹介・無料登録価値"; Img = $img1 },
  @{ Num = "② 登録後画面"; Sub = "マイご縁帳・エリア進捗バー(0%)・未訪問一覧"; Img = $img2 },
  @{ Num = "③ チェックイン後"; Sub = "朱印押印演出・初訪問100pt確定(サーバー確定)"; Img = $img3 },
  @{ Num = "④ 次の施設案内"; Sub = "2店舗目おすすめ案内カード・施設詳細モーダル"; Img = $img4 }
)

$labelFont = New-Object System.Drawing.Font("Meiryo UI", 12, [System.Drawing.FontStyle]::Bold)
$labelSubFont = New-Object System.Drawing.Font("Meiryo UI", 9, [System.Drawing.FontStyle]::Regular)
$labelBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(23, 60, 97))
$labelSubBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(100, 115, 130))
$framePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(190, 210, 230), 2)
$shadowBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(20, 0, 0, 0))

for ($i = 0; $i -lt 4; $i++) {
  $x = $margin + $i * ($cardW + $margin)
  $y = $headerH + $margin

  # ステップラベル
  $gfx.DrawString($steps[$i].Num, $labelFont, $labelBrush, $x, $y)
  $gfx.DrawString($steps[$i].Sub, $labelSubFont, $labelSubBrush, $x, ($y + 22))

  $imgY = $y + $labelH

  # 画像の影
  $gfx.FillRectangle($shadowBrush, ($x + 3), ($imgY + 3), $cardW, $cardH)

  # 画像描画（アスペクト比を維持しつつトリミングまたはスケーリング）
  $srcImg = $steps[$i].Img
  $destRect = New-Object System.Drawing.Rectangle($x, $imgY, $cardW, $cardH)
  $gfx.DrawImage($srcImg, $destRect, 0, 0, $srcImg.Width, [Math]::Min($srcImg.Height, [int]($srcImg.Width * ($cardH / $cardW))), [System.Drawing.GraphicsUnit]::Pixel)

  # 外枠
  $gfx.DrawRectangle($framePen, $x, $imgY, $cardW, $cardH)
}

# 保存
$out1 = "c:\Users\user\Desktop\ご縁ガール\member_journey_comparison.png"
$out2 = "C:\Users\user\.gemini\antigravity-ide\brain\f989331c-ceb5-4894-99db-ddb9dc0636c3\member_journey_comparison.png"

$canvas.Save($out1, [System.Drawing.Imaging.ImageFormat]::Png)
$canvas.Save($out2, [System.Drawing.Imaging.ImageFormat]::Png)

Write-Host "✅ 比較画像を保存しました:"
Write-Host "  ・$out1"
Write-Host "  ・$out2"

$img1.Dispose()
$img2.Dispose()
$img3.Dispose()
$img4.Dispose()
$gfx.Dispose()
$canvas.Dispose()
