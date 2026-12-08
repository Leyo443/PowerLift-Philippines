# Reads a picture or the first page of a PDF with the OCR built into Windows, and measures the picture. Nothing is sent anywhere.
# Prints one line of JSON: text, words read, width and height in pixels, and sharpness (low = blurry). Prints nothing when the file cannot be read.
param([Parameter(Mandatory)][string]$Path)
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
    $null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
    $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
    $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
    $null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
    # Sharpness: how strongly the brightness changes between neighbouring pixels (variance of the Laplacian).
    Add-Type -Language CSharp -TypeDefinition @'
public static class PictureSharpness {
    public static double Measure(byte[] bgra, int width, int height) {
        double[] gray = new double[width * height];
        for (int i = 0, p = 0; i < gray.Length; i++, p += 4) gray[i] = 0.114 * bgra[p] + 0.587 * bgra[p + 1] + 0.299 * bgra[p + 2];
        double sum = 0, squares = 0; long n = 0;
        for (int y = 1; y < height - 1; y++) {
            for (int x = 1; x < width - 1; x++) {
                int i = y * width + x;
                double edge = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - width] - gray[i + width];
                sum += edge; squares += edge * edge; n++;
            }
        }
        if (n == 0) return 0;
        double mean = sum / n;
        return squares / n - mean * mean;
    }
}
'@

    $methods = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 }
    $asTask = $methods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
    $asAction = $methods | Where-Object { $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' } | Select-Object -First 1
    function Wait-Result($operation, [type]$type) {
        $task = $asTask.MakeGenericMethod($type).Invoke($null, @($operation))
        $null = $task.Wait(20000)
        $task.Result
    }
    function New-Transform([double]$largest) {
        $scale = [Math]::Min(1.0, $largest / [Math]::Max($decoder.PixelWidth, $decoder.PixelHeight))
        $t = New-Object Windows.Graphics.Imaging.BitmapTransform
        $t.ScaledWidth = [uint32][Math]::Max(1, [Math]::Floor($decoder.PixelWidth * $scale))
        $t.ScaledHeight = [uint32][Math]::Max(1, [Math]::Floor($decoder.PixelHeight * $scale))
        $t
    }

    $file = Wait-Result ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Path)) ([Windows.Storage.StorageFile])
    $isPdf = $Path -match '\.pdf$'
    if ($isPdf) {
        $pdf = Wait-Result ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
        $page = $pdf.GetPage(0)
        $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
        $options = New-Object Windows.Data.Pdf.PdfPageRenderOptions
        $options.DestinationWidth = 1800
        $null = $asAction.Invoke($null, @($page.RenderToStreamAsync($stream, $options))).Wait(20000)
    } else {
        $stream = Wait-Result ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    }
    $decoder = Wait-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $exif = [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation
    $colour = [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage

    # Sharpness is measured on the picture scaled to 1000 pixels at most, so big and small photos are compared alike.
    $small = New-Transform 1000
    $pixels = Wait-Result ($decoder.GetPixelDataAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Ignore, $small, $exif, $colour)) ([Windows.Graphics.Imaging.PixelDataProvider])
    $sharpness = [PictureSharpness]::Measure($pixels.DetachPixelData(), [int]$small.ScaledWidth, [int]$small.ScaledHeight)

    # The OCR engine has a largest size it can take, so bigger pictures are scaled down first.
    $bitmap = Wait-Result ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied,
        (New-Transform ([Windows.Media.Ocr.OcrEngine]::MaxImageDimension)), $exif, $colour)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    $result = Wait-Result ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
    $words = ($result.Lines | ForEach-Object { $_.Words.Count } | Measure-Object -Sum).Sum

    $report = [ordered]@{
        text = (($result.Lines | ForEach-Object { $_.Text }) -join "`n")
        words = [int]$words
        width = $(if ($isPdf) { 0 } else { [int]$decoder.PixelWidth })    # a PDF page has no photo size of its own
        height = $(if ($isPdf) { 0 } else { [int]$decoder.PixelHeight })
        sharpness = [Math]::Round($sharpness, 1)
    }
    [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    [Console]::Out.Write(($report | ConvertTo-Json -Compress))
} catch {
    exit 1
}
