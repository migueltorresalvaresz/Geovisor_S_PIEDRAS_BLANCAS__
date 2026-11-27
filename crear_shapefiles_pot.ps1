$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$source = Get-Content -Raw -Encoding UTF8 (Join-Path $root "pot_piedras_blancas.geojson") | ConvertFrom-Json
$encoding = [Text.UTF8Encoding]::new($false)
$definitions = @(
  @{ Code = "1"; Name = "POT_areas_baja_mixtura" },
  @{ Code = "4"; Name = "POT_espacio_publico_existente" },
  @{ Code = "5"; Name = "POT_espacio_publico_proyectado" },
  @{ Code = "6"; Name = "POT_uso_dotacional" }
)
$fields = @(
  @{ Name = "OBJECTID"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "cod_cat_us"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "cod_subcat"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "areagralus"; Type = "C"; Length = 100; Decimals = 0 },
  @{ Name = "subcategor"; Type = "C"; Length = 180; Decimals = 0 },
  @{ Name = "fecha_adop"; Type = "N"; Length = 18; Decimals = 0 },
  @{ Name = "fecha_actu"; Type = "N"; Length = 18; Decimals = 0 },
  @{ Name = "Shape_Leng"; Type = "N"; Length = 20; Decimals = 8 }
)
$prj = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]'

function Write-BigInt32($Stream, [int]$Value) {
  $bytes = [BitConverter]::GetBytes($Value)
  [Array]::Reverse($bytes)
  $Stream.Write($bytes, 0, 4)
}

function New-ShapeHeader([int]$WordLength, [double[]]$Bounds) {
  $memory = [IO.MemoryStream]::new()
  $writer = [IO.BinaryWriter]::new($memory)
  Write-BigInt32 $memory 9994
  1..5 | ForEach-Object { Write-BigInt32 $memory 0 }
  Write-BigInt32 $memory $WordLength
  $writer.Write([int]1000)
  $writer.Write([int]5)
  foreach ($number in $Bounds) { $writer.Write([double]$number) }
  1..4 | ForEach-Object { $writer.Write([double]0) }
  $writer.Flush()
  $result = $memory.ToArray()
  $writer.Dispose()
  $memory.Dispose()
  return ,$result
}

function Get-PolygonContent($Feature) {
  $parts = [Collections.Generic.List[int]]::new()
  $points = [Collections.Generic.List[object]]::new()
  $polygons = [Collections.Generic.List[object]]::new()
  if ($Feature.geometry.type -eq "Polygon") { $polygons.Add($Feature.geometry.coordinates) }
  elseif ($Feature.geometry.type -eq "MultiPolygon") { foreach ($polygon in $Feature.geometry.coordinates) { $polygons.Add($polygon) } }
  else { throw "Geometría no compatible: $($Feature.geometry.type)" }
  foreach ($polygon in $polygons) {
    foreach ($ring in $polygon) {
      $parts.Add($points.Count)
      foreach ($point in $ring) { $points.Add([double[]]@([double]$point[0], [double]$point[1])) }
    }
  }
  $xs = @($points | ForEach-Object { $_[0] })
  $ys = @($points | ForEach-Object { $_[1] })
  $bounds = [double[]]@(($xs | Measure-Object -Minimum).Minimum, ($ys | Measure-Object -Minimum).Minimum, ($xs | Measure-Object -Maximum).Maximum, ($ys | Measure-Object -Maximum).Maximum)
  $memory = [IO.MemoryStream]::new()
  $writer = [IO.BinaryWriter]::new($memory)
  $writer.Write([int]5)
  foreach ($number in $bounds) { $writer.Write([double]$number) }
  $writer.Write([int]$parts.Count)
  $writer.Write([int]$points.Count)
  foreach ($part in $parts) { $writer.Write([int]$part) }
  foreach ($point in $points) { $writer.Write([double]$point[0]); $writer.Write([double]$point[1]) }
  $writer.Flush()
  $record = $memory.ToArray()
  $writer.Dispose()
  $memory.Dispose()
  return @{ Content = $record; Bounds = $bounds }
}

function Write-Dbf($Path, $Features) {
  $recordLength = 1
  foreach ($field in $fields) { $recordLength += [int]$field.Length }
  $headerLength = 32 + 32 * $fields.Count + 1
  $stream = [IO.File]::Create($Path)
  $writer = [IO.BinaryWriter]::new($stream)
  $writer.Write([byte]3)
  $now = Get-Date
  $writer.Write([byte]($now.Year - 1900)); $writer.Write([byte]$now.Month); $writer.Write([byte]$now.Day)
  $writer.Write([int]$Features.Count)
  $writer.Write([uint16]$headerLength); $writer.Write([uint16]$recordLength)
  $writer.Write([byte[]]::new(20))
  foreach ($field in $fields) {
    $descriptor = [byte[]]::new(32)
    $nameBytes = [Text.Encoding]::ASCII.GetBytes($field.Name)
    [Array]::Copy($nameBytes, $descriptor, [Math]::Min(11, $nameBytes.Length))
    $descriptor[11] = [byte][char]$field.Type
    $descriptor[16] = [byte]$field.Length
    $descriptor[17] = [byte]$field.Decimals
    $writer.Write($descriptor)
  }
  $writer.Write([byte]13)
  foreach ($feature in $Features) {
    $writer.Write([byte]32)
    $properties = $feature.properties
    foreach ($field in $fields) {
      $value = $properties.($field.Name)
      if ($null -eq $value) { $text = "" }
      elseif ($field.Type -eq "N" -and $field.Decimals -gt 0) { $text = ([double]$value).ToString("F$($field.Decimals)", [Globalization.CultureInfo]::InvariantCulture) }
      elseif ($field.Type -eq "N") { $text = ([double]$value).ToString("0", [Globalization.CultureInfo]::InvariantCulture) }
      else { $text = [string]$value }
      if ($field.Type -eq "C") {
        $bytes = $encoding.GetBytes($text)
        if ($bytes.Length -gt $field.Length) { throw "El valor de $($field.Name) excede el ancho DBF." }
        $writer.Write($bytes)
        for ($pad = $bytes.Length; $pad -lt $field.Length; $pad++) { $writer.Write([byte]32) }
      } else {
        $bytes = [Text.Encoding]::ASCII.GetBytes($text.PadLeft($field.Length))
        if ($bytes.Length -gt $field.Length) { throw "El valor numérico de $($field.Name) excede el ancho DBF." }
        $writer.Write($bytes)
      }
    }
  }
  $writer.Write([byte]26)
  $writer.Dispose(); $stream.Dispose()
}

foreach ($definition in $definitions) {
  $features = @($source.features | Where-Object { [string]$_.properties.cod_cat_us -eq $definition.Code })
  if (-not $features.Count) { throw "No hay entidades para $($definition.Name)." }
  $records = [Collections.Generic.List[object]]::new()
  $allX = [Collections.Generic.List[double]]::new()
  $allY = [Collections.Generic.List[double]]::new()
  foreach ($feature in $features) {
    $shape = Get-PolygonContent $feature
    $records.Add($shape)
    $allX.Add($shape.Bounds[0]); $allY.Add($shape.Bounds[1]); $allX.Add($shape.Bounds[2]); $allY.Add($shape.Bounds[3])
  }
  $bounds = [double[]]@(($allX | Measure-Object -Minimum).Minimum, ($allY | Measure-Object -Minimum).Minimum, ($allX | Measure-Object -Maximum).Maximum, ($allY | Measure-Object -Maximum).Maximum)
  $shapeWords = 50
  foreach ($record in $records) { $shapeWords += 4 + ($record.Content.Length / 2) }
  $shpHeader = New-ShapeHeader $shapeWords $bounds
  $shpPath = Join-Path $root ($definition.Name + ".shp")
  $shpStream = [IO.File]::Create($shpPath)
  $shpStream.Write($shpHeader, 0, $shpHeader.Length)
  $shxEntries = [Collections.Generic.List[object]]::new()
  $offsetWords = 50
  for ($i = 0; $i -lt $records.Count; $i++) {
    $content = [byte[]]$records[$i].Content
    $contentWords = [int]($content.Length / 2)
    Write-BigInt32 $shpStream ($i + 1)
    Write-BigInt32 $shpStream $contentWords
    $shpStream.Write($content, 0, $content.Length)
    $shxEntries.Add(@{ Offset = $offsetWords; Length = $contentWords })
    $offsetWords += 4 + $contentWords
  }
  $shpStream.Dispose()
  $shxPath = Join-Path $root ($definition.Name + ".shx")
  $shxStream = [IO.File]::Create($shxPath)
  $shxHeader = New-ShapeHeader (50 + 4 * $shxEntries.Count) $bounds
  $shxStream.Write($shxHeader, 0, $shxHeader.Length)
  foreach ($entry in $shxEntries) { Write-BigInt32 $shxStream $entry.Offset; Write-BigInt32 $shxStream $entry.Length }
  $shxStream.Dispose()
  Write-Dbf (Join-Path $root ($definition.Name + ".dbf")) $features
  [IO.File]::WriteAllText((Join-Path $root ($definition.Name + ".prj")), $prj, $encoding)
  [IO.File]::WriteAllText((Join-Path $root ($definition.Name + ".cpg")), "UTF-8", [Text.Encoding]::ASCII)
  $zip = Join-Path $root ($definition.Name + ".zip")
  Compress-Archive -Path (Join-Path $root ($definition.Name + ".shp")), (Join-Path $root ($definition.Name + ".shx")), (Join-Path $root ($definition.Name + ".dbf")), (Join-Path $root ($definition.Name + ".prj")), (Join-Path $root ($definition.Name + ".cpg")) -DestinationPath $zip -Force
  Write-Output "$($definition.Name): $($features.Count) polígonos"
}
