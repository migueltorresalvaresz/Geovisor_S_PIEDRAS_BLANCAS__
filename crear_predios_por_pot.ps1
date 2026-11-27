$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = [Text.UTF8Encoding]::new($false)
$buildings = (Get-Content -Raw -Encoding UTF8 (Join-Path $root "construcciones_piedras_blancas.geojson") | ConvertFrom-Json).features
$potFeatures = (Get-Content -Raw -Encoding UTF8 (Join-Path $root "pot_piedras_blancas.geojson") | ConvertFrom-Json).features
$definitions = @(
  @{ Code = "1"; File = "predios_POT_areas_baja_mixtura" },
  @{ Code = "4"; File = "predios_POT_espacio_publico_existente" },
  @{ Code = "5"; File = "predios_POT_espacio_publico_proyectado" },
  @{ Code = "6"; File = "predios_POT_uso_dotacional" }
)
$prj = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]'
$fields = @(
  @{ Name = "FID"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "cobama"; Type = "C"; Length = 30; Decimals = 0 },
  @{ Name = "cbml"; Type = "C"; Length = 30; Decimals = 0 },
  @{ Name = "numero_mej"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "numero_edi"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "numero_pis"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "numero_sot"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "numero_mez"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "tipo_const"; Type = "C"; Length = 20; Decimals = 0 },
  @{ Name = "numero_sem"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "id_constru"; Type = "C"; Length = 40; Decimals = 0 },
  @{ Name = "area_const"; Type = "N"; Length = 20; Decimals = 6 },
  @{ Name = "fecha_sinc"; Type = "N"; Length = 18; Decimals = 0 },
  @{ Name = "Shape_Leng"; Type = "N"; Length = 20; Decimals = 8 },
  @{ Name = "Shape_Area"; Type = "N"; Length = 20; Decimals = 8 },
  @{ Name = "MATCH_ID"; Type = "N"; Length = 10; Decimals = 0 },
  @{ Name = "POT_IDS"; Type = "C"; Length = 100; Decimals = 0 },
  @{ Name = "POT_CODS"; Type = "C"; Length = 100; Decimals = 0 },
  @{ Name = "POT_SUBCD"; Type = "C"; Length = 120; Decimals = 0 },
  @{ Name = "POT_USO"; Type = "C"; Length = 100; Decimals = 0 },
  @{ Name = "POT_SUBCAT"; Type = "C"; Length = 255; Decimals = 0 },
  @{ Name = "POT_MATCHN"; Type = "N"; Length = 4; Decimals = 0 }
)

function Get-GeometryInfo($Geometry) {
  $polygons = [Collections.Generic.List[object]]::new()
  if ($Geometry.type -eq "Polygon") { $sourcePolygons = @(); $sourcePolygons += ,$Geometry.coordinates }
  elseif ($Geometry.type -eq "MultiPolygon") { $sourcePolygons = $Geometry.coordinates }
  else { throw "Geometría no compatible: $($Geometry.type)" }
  $minX = [double]::PositiveInfinity; $minY = [double]::PositiveInfinity
  $maxX = [double]::NegativeInfinity; $maxY = [double]::NegativeInfinity
  foreach ($sourcePolygon in $sourcePolygons) {
    $rings = [Collections.Generic.List[object]]::new()
    foreach ($sourceRing in $sourcePolygon) {
      $ring = [Collections.Generic.List[object]]::new()
      foreach ($coordinate in $sourceRing) {
        $point = [double[]]@([double]$coordinate[0], [double]$coordinate[1])
        $ring.Add($point)
        $minX = [Math]::Min($minX, $point[0]); $maxX = [Math]::Max($maxX, $point[0])
        $minY = [Math]::Min($minY, $point[1]); $maxY = [Math]::Max($maxY, $point[1])
      }
      $rings.Add($ring)
    }
    $polygons.Add($rings)
  }
  return [pscustomobject]@{ Polygons = $polygons; Bounds = [double[]]@($minX, $minY, $maxX, $maxY) }
}

function Test-PointInRing([double[]]$Point, $Ring) {
  $inside = $false
  $j = $Ring.Count - 1
  for ($i = 0; $i -lt $Ring.Count; $i++) {
    $xi = $Ring[$i][0]; $yi = $Ring[$i][1]
    $xj = $Ring[$j][0]; $yj = $Ring[$j][1]
    if (($yi -gt $Point[1]) -ne ($yj -gt $Point[1])) {
      $crossingX = ($xj - $xi) * ($Point[1] - $yi) / ($yj - $yi) + $xi
      if ($Point[0] -lt $crossingX) { $inside = -not $inside }
    }
    $j = $i
  }
  return $inside
}

function Test-SegmentsIntersect([double[]]$A, [double[]]$B, [double[]]$C, [double[]]$D) {
  $o1 = ($B[0] - $A[0]) * ($C[1] - $A[1]) - ($B[1] - $A[1]) * ($C[0] - $A[0])
  $o2 = ($B[0] - $A[0]) * ($D[1] - $A[1]) - ($B[1] - $A[1]) * ($D[0] - $A[0])
  $o3 = ($D[0] - $C[0]) * ($A[1] - $C[1]) - ($D[1] - $C[1]) * ($A[0] - $C[0])
  $o4 = ($D[0] - $C[0]) * ($B[1] - $C[1]) - ($D[1] - $C[1]) * ($B[0] - $C[0])
  $eps = 1e-12
  if (([Math]::Abs($o1) -le $eps) -and $A[0] -ge [Math]::Min($C[0],$D[0]) -and $A[0] -le [Math]::Max($C[0],$D[0]) -and $A[1] -ge [Math]::Min($C[1],$D[1]) -and $A[1] -le [Math]::Max($C[1],$D[1])) { return $true }
  if (([Math]::Abs($o2) -le $eps) -and $B[0] -ge [Math]::Min($C[0],$D[0]) -and $B[0] -le [Math]::Max($C[0],$D[0]) -and $B[1] -ge [Math]::Min($C[1],$D[1]) -and $B[1] -le [Math]::Max($C[1],$D[1])) { return $true }
  if (([Math]::Abs($o3) -le $eps) -and $C[0] -ge [Math]::Min($A[0],$B[0]) -and $C[0] -le [Math]::Max($A[0],$B[0]) -and $C[1] -ge [Math]::Min($A[1],$B[1]) -and $C[1] -le [Math]::Max($A[1],$B[1])) { return $true }
  if (([Math]::Abs($o4) -le $eps) -and $D[0] -ge [Math]::Min($A[0],$B[0]) -and $D[0] -le [Math]::Max($A[0],$B[0]) -and $D[1] -ge [Math]::Min($A[1],$B[1]) -and $D[1] -le [Math]::Max($A[1],$B[1])) { return $true }
  return (($o1 -gt 0) -ne ($o2 -gt 0)) -and (($o3 -gt 0) -ne ($o4 -gt 0))
}

function Test-GeometryIntersection($A, $B) {
  if ($A.Bounds[2] -lt $B.Bounds[0] -or $A.Bounds[0] -gt $B.Bounds[2] -or $A.Bounds[3] -lt $B.Bounds[1] -or $A.Bounds[1] -gt $B.Bounds[3]) { return $false }
  foreach ($polygonA in $A.Polygons) {
    foreach ($polygonB in $B.Polygons) {
      $ringA = $polygonA[0]; $ringB = $polygonB[0]
      if (Test-PointInRing $ringA[0] $ringB) { return $true }
      if (Test-PointInRing $ringB[0] $ringA) { return $true }
      for ($i = 0; $i -lt $ringA.Count - 1; $i++) {
        $a1 = $ringA[$i]; $a2 = $ringA[$i + 1]
        for ($j = 0; $j -lt $ringB.Count - 1; $j++) {
          $b1 = $ringB[$j]; $b2 = $ringB[$j + 1]
          if ([Math]::Max($a1[0],$a2[0]) -lt [Math]::Min($b1[0],$b2[0]) -or [Math]::Max($b1[0],$b2[0]) -lt [Math]::Min($a1[0],$a2[0]) -or [Math]::Max($a1[1],$a2[1]) -lt [Math]::Min($b1[1],$b2[1]) -or [Math]::Max($b1[1],$b2[1]) -lt [Math]::Min($a1[1],$a2[1])) { continue }
          if (Test-SegmentsIntersect $a1 $a2 $b1 $b2) { return $true }
        }
      }
    }
  }
  return $false
}

function Write-BigInt32($Stream, [int]$Value) {
  $bytes = [BitConverter]::GetBytes($Value); [Array]::Reverse($bytes); $Stream.Write($bytes, 0, 4)
}

function New-ShapeHeader([int]$WordLength, [double[]]$Bounds) {
  $memory = [IO.MemoryStream]::new(); $writer = [IO.BinaryWriter]::new($memory)
  Write-BigInt32 $memory 9994; 1..5 | ForEach-Object { Write-BigInt32 $memory 0 }; Write-BigInt32 $memory $WordLength
  $writer.Write([int]1000); $writer.Write([int]5); foreach ($value in $Bounds) { $writer.Write([double]$value) }; 1..4 | ForEach-Object { $writer.Write([double]0) }
  $writer.Flush(); $result = $memory.ToArray(); $writer.Dispose(); $memory.Dispose(); return ,$result
}

function Get-PolygonContent($Feature) {
  $parts = [Collections.Generic.List[int]]::new(); $points = [Collections.Generic.List[object]]::new()
  $info = Get-GeometryInfo $Feature.geometry
  foreach ($polygon in $info.Polygons) { foreach ($ring in $polygon) { $parts.Add($points.Count); foreach ($point in $ring) { $points.Add($point) } } }
  $bounds = $info.Bounds; $memory = [IO.MemoryStream]::new(); $writer = [IO.BinaryWriter]::new($memory)
  $writer.Write([int]5); foreach ($value in $bounds) { $writer.Write([double]$value) }; $writer.Write([int]$parts.Count); $writer.Write([int]$points.Count)
  foreach ($part in $parts) { $writer.Write([int]$part) }; foreach ($point in $points) { $writer.Write([double]$point[0]); $writer.Write([double]$point[1]) }
  $writer.Flush(); $content = $memory.ToArray(); $writer.Dispose(); $memory.Dispose(); return @{ Content = $content; Bounds = $bounds }
}

function Write-Dbf($Path, $Features) {
  $recordLength = 1; foreach ($field in $fields) { $recordLength += [int]$field.Length }
  $headerLength = 32 + 32 * $fields.Count + 1; $stream = [IO.File]::Create($Path); $writer = [IO.BinaryWriter]::new($stream)
  $now = Get-Date; $writer.Write([byte]3); $writer.Write([byte]($now.Year - 1900)); $writer.Write([byte]$now.Month); $writer.Write([byte]$now.Day)
  $writer.Write([int]$Features.Count); $writer.Write([uint16]$headerLength); $writer.Write([uint16]$recordLength); $writer.Write([byte[]]::new(20))
  foreach ($field in $fields) { $descriptor = [byte[]]::new(32); $nameBytes = [Text.Encoding]::ASCII.GetBytes($field.Name); [Array]::Copy($nameBytes,$descriptor,[Math]::Min(11,$nameBytes.Length)); $descriptor[11] = [byte][char]$field.Type; $descriptor[16] = [byte]$field.Length; $descriptor[17] = [byte]$field.Decimals; $writer.Write($descriptor) }
  $writer.Write([byte]13)
  foreach ($feature in $Features) {
    $writer.Write([byte]32)
    foreach ($field in $fields) {
      $value = $feature.properties.($field.Name)
      if ($null -eq $value) { $text = "" }
      elseif ($field.Type -eq "N" -and $field.Decimals -gt 0) { $text = ([double]$value).ToString("F$($field.Decimals)",[Globalization.CultureInfo]::InvariantCulture) }
      elseif ($field.Type -eq "N") { $text = ([double]$value).ToString("0",[Globalization.CultureInfo]::InvariantCulture) }
      else { $text = [string]$value }
      if ($field.Type -eq "C") { $bytes = $utf8.GetBytes($text); if ($bytes.Length -gt $field.Length) { throw "Valor demasiado largo en $($field.Name)." }; $writer.Write($bytes); for ($pad=$bytes.Length; $pad -lt $field.Length; $pad++) { $writer.Write([byte]32) } }
      else { $bytes = [Text.Encoding]::ASCII.GetBytes($text.PadLeft($field.Length)); if ($bytes.Length -gt $field.Length) { throw "Valor numérico demasiado largo en $($field.Name)." }; $writer.Write($bytes) }
    }
  }
  $writer.Write([byte]26); $writer.Dispose(); $stream.Dispose()
}

$potGeometries = foreach ($feature in $potFeatures) {
  [pscustomobject]@{ Feature = $feature; Info = (Get-GeometryInfo $feature.geometry) }
}
$buildingInfos = foreach ($feature in $buildings) { [pscustomobject]@{ Feature = $feature; Info = (Get-GeometryInfo $feature.geometry) } }
$matchId = 0
foreach ($definition in $definitions) {
  $zoneMatches = [Collections.Generic.List[object]]::new()
  $zones = @($potGeometries | Where-Object { [string]$_.Feature.properties.cod_cat_us -eq $definition.Code })
  foreach ($building in $buildingInfos) {
    $matchedZones = [Collections.Generic.List[object]]::new()
    foreach ($zone in $zones) {
      if (-not (Test-GeometryIntersection $building.Info $zone.Info)) { continue }
      $matchedZones.Add($zone.Feature)
    }
    if (-not $matchedZones.Count) { continue }
    $matchId++
    $properties = [ordered]@{}
    foreach ($property in $building.Feature.properties.PSObject.Properties) { $properties[$property.Name] = $property.Value }
    $properties["MATCH_ID"] = $matchId
    $properties["POT_IDS"] = (@($matchedZones | ForEach-Object { $_.properties.OBJECTID } | Sort-Object -Unique) -join ",")
    $properties["POT_CODS"] = (@($matchedZones | ForEach-Object { $_.properties.cod_cat_us } | Sort-Object -Unique) -join ",")
    $properties["POT_SUBCD"] = (@($matchedZones | ForEach-Object { $_.properties.cod_subcat } | Sort-Object -Unique) -join ",")
    $properties["POT_USO"] = $matchedZones[0].properties.areagralus
    $properties["POT_SUBCAT"] = (@($matchedZones | ForEach-Object { $_.properties.subcategor } | Sort-Object -Unique) -join "; ")
    $properties["POT_MATCHN"] = $matchedZones.Count
    $joined = [pscustomobject]@{ type = "Feature"; id = $matchId; geometry = $building.Feature.geometry; properties = [pscustomobject]$properties }
    $zoneMatches.Add($joined)
  }
  $matches = @($zoneMatches)
  $geojsonPath = Join-Path $root ($definition.File + ".geojson")
  $collection = [ordered]@{ type = "FeatureCollection"; name = $definition.File; features = $matches }
  [IO.File]::WriteAllText($geojsonPath, ($collection | ConvertTo-Json -Depth 100 -Compress), $utf8)
  if (-not $matches.Count) { Write-Output "$($definition.File): 0 construcciones"; continue }
  $records = [Collections.Generic.List[object]]::new(); $allX = [Collections.Generic.List[double]]::new(); $allY = [Collections.Generic.List[double]]::new()
  foreach ($feature in $matches) { $shape = Get-PolygonContent $feature; $records.Add($shape); $allX.Add($shape.Bounds[0]); $allY.Add($shape.Bounds[1]); $allX.Add($shape.Bounds[2]); $allY.Add($shape.Bounds[3]) }
  $bounds = [double[]]@(($allX | Measure-Object -Minimum).Minimum,($allY | Measure-Object -Minimum).Minimum,($allX | Measure-Object -Maximum).Maximum,($allY | Measure-Object -Maximum).Maximum)
  $wordLength = 50; foreach ($record in $records) { $wordLength += 4 + [int]($record.Content.Length / 2) }
  $basePath = Join-Path $root $definition.File; $shp = [IO.File]::Create($basePath + ".shp"); $header = New-ShapeHeader $wordLength $bounds; $shp.Write($header,0,$header.Length)
  $entries = [Collections.Generic.List[object]]::new(); $offset = 50
  for ($i=0; $i -lt $records.Count; $i++) { $content=[byte[]]$records[$i].Content; $contentWords=[int]($content.Length/2); Write-BigInt32 $shp ($i+1); Write-BigInt32 $shp $contentWords; $shp.Write($content,0,$content.Length); $entries.Add(@{Offset=$offset;Length=$contentWords}); $offset += 4+$contentWords }
  $shp.Dispose(); $shx=[IO.File]::Create($basePath + ".shx"); $shxHeader=New-ShapeHeader (50+4*$entries.Count) $bounds; $shx.Write($shxHeader,0,$shxHeader.Length)
  foreach ($entry in $entries) { Write-BigInt32 $shx $entry.Offset; Write-BigInt32 $shx $entry.Length }; $shx.Dispose()
  Write-Dbf ($basePath + ".dbf") $matches
  [IO.File]::WriteAllText($basePath + ".prj",$prj,$utf8); [IO.File]::WriteAllText($basePath + ".cpg","UTF-8",[Text.Encoding]::ASCII)
  $zip = $basePath + ".zip"
  Compress-Archive -Path ($basePath + ".shp"),($basePath + ".shx"),($basePath + ".dbf"),($basePath + ".prj"),($basePath + ".cpg") -DestinationPath $zip -Force
  Write-Output "$($definition.File): $($matches.Count) coincidencias construcción-POT"
}
