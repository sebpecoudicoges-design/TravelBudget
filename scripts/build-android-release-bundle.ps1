param(
  [switch]$RequireSigned,
  [string]$BuildStamp = ""
)

$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot "android-command.ps1")

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$JavaHome = "D:\Push\jdk-21\jdk-21.0.11+10"
$AndroidHome = "D:\Push\AndroidSdk"
$GradleUserHome = "D:\Push\GradleHome"
$AndroidUserHome = "D:\Push\AndroidUserHome"
$PackageJsonPath = Join-Path $ProjectRoot "package.json"
$DownloadsDir = Join-Path $ProjectRoot "public\downloads"
$AndroidPublicDir = Join-Path $ProjectRoot "android\app\src\main\assets\public"

function Get-Sha256Hash {
  param([string]$Path)
  if (Get-Command Get-FileHash -ErrorAction SilentlyContinue) {
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
  }
  $CertutilOutput = certutil.exe -hashfile $Path SHA256
  $HashLine = @($CertutilOutput | Where-Object { $_ -match '^[0-9a-fA-F ]{64,}$' } | Select-Object -First 1)
  if (!$HashLine) {
    throw "Impossible de calculer le SHA-256 pour $Path"
  }
  return ($HashLine -replace '\s', '').ToUpperInvariant()
}

if (!(Test-Path $JavaHome)) {
  throw "JDK 21 introuvable: $JavaHome"
}

if (!(Test-Path $AndroidHome)) {
  throw "Android SDK introuvable: $AndroidHome"
}

$Version = (Get-Content $PackageJsonPath -Raw | ConvertFrom-Json).version
if (!$Version) {
  throw "Version introuvable dans package.json"
}
if (!$BuildStamp -or $BuildStamp -notmatch '^\d{8}-\d{6}$') {
  $BuildStamp = Get-Date -Format "yyyyMMdd-HHmmss"
}

$SigningVars = @(
  "TB_ANDROID_KEYSTORE_PATH",
  "TB_ANDROID_KEYSTORE_PASSWORD",
  "TB_ANDROID_KEY_ALIAS",
  "TB_ANDROID_KEY_PASSWORD"
)
$MissingSigningVars = @($SigningVars | Where-Object { -not [Environment]::GetEnvironmentVariable($_) })
$HasSigning = $MissingSigningVars.Count -eq 0

if ($RequireSigned -and !$HasSigning) {
  throw "Signature release manquante. Variables requises: $($MissingSigningVars -join ', ')"
}

if ($HasSigning) {
  $KeystorePath = [Environment]::GetEnvironmentVariable("TB_ANDROID_KEYSTORE_PATH")
  if (!(Test-Path $KeystorePath)) {
    throw "Keystore release introuvable: $KeystorePath"
  }
} else {
  Write-Warning "Aucune signature release configuree. L'AAB sera genere pour controle local, pas pour soumission Play Store."
}

# Read only Firebase Android client configuration. Never print its values.
if ($HasSigning) {
  $FirebaseConfig = @(
    (Join-Path $ProjectRoot "android/app/src/release/google-services.json"),
    (Join-Path $ProjectRoot "android/app/google-services.json")
  ) | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
  if (!$FirebaseConfig) {
    throw "Configuration Firebase Android absente. Ajoute google-services.json pour fr.pecloud.travelbudget dans android/app/src/release/."
  }
  try {
    $Firebase = Get-Content -LiteralPath $FirebaseConfig -Raw | ConvertFrom-Json
  } catch {
    throw "Fichier google-services.json illisible pour la version Play Store."
  }
  $PlayFirebaseClient = @($Firebase.client | Where-Object {
    $_.client_info.android_client_info.package_name -ceq "fr.pecloud.travelbudget"
  })
  if ($PlayFirebaseClient.Count -ne 1 -or !$PlayFirebaseClient[0].client_info.mobilesdk_app_id -or
      @($PlayFirebaseClient[0].api_key | Where-Object { $_.current_key }).Count -eq 0 -or
      !$Firebase.project_info.project_number -or !$Firebase.project_info.project_id) {
    throw "Le fichier Firebase doit contenir une application Android complete pour fr.pecloud.travelbudget."
  }
}

$env:JAVA_HOME = $JavaHome
$env:ANDROID_HOME = $AndroidHome
$env:ANDROID_SDK_ROOT = $AndroidHome
$env:GRADLE_USER_HOME = $GradleUserHome
$env:ANDROID_USER_HOME = $AndroidUserHome
$env:Path = "$JavaHome\bin;$AndroidHome\cmdline-tools\latest\bin;$AndroidHome\platform-tools;$env:Path"

Push-Location $ProjectRoot
try {
  New-Item -ItemType Directory -Path $DownloadsDir -Force | Out-Null
  Get-ChildItem -LiteralPath $DownloadsDir -Filter "*.apk" -File -ErrorAction SilentlyContinue | Remove-Item -Force
  Get-ChildItem -LiteralPath $DownloadsDir -Filter "*.aab" -File -ErrorAction SilentlyContinue | Remove-Item -Force

  Invoke-CheckedAndroidCommand -Command "npm.cmd" -Arguments @("run", "build")
  Invoke-CheckedAndroidCommand -Command "npx.cmd" -Arguments @("cap", "sync", "android")

  $NestedPackages = @()
  if (Test-Path $AndroidPublicDir) {
    $NestedPackages = @(Get-ChildItem -LiteralPath $AndroidPublicDir -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in @(".apk", ".aab") })
  }
  if ($NestedPackages.Count -gt 0) {
    $NestedPackages | ForEach-Object { Write-Host "Package imbrique detecte: $($_.FullName)" }
    throw "Des packages Android sont presents dans les assets Android. Nettoie public/downloads avant cap sync."
  }

  Push-Location "android"
  try {
    Invoke-CheckedAndroidCommand -Command ".\gradlew.bat" -Arguments @("clean", "bundleRelease", "-PtbEnableR8=true")
  } finally {
    Pop-Location
  }

  $BundleName = "travelbudget-$Version-$BuildStamp-release.aab"
  $SourceBundle = Join-Path $ProjectRoot "android\app\build\outputs\bundle\release\app-release.aab"
  $TargetBundle = Join-Path $DownloadsDir $BundleName

  if (!(Test-Path $SourceBundle)) {
    throw "AAB genere introuvable: $SourceBundle"
  }

  $MappingPath = Join-Path $ProjectRoot "android\app\build\outputs\mapping\release\mapping.txt"
  if (!(Test-Path -LiteralPath $MappingPath) -or !(Select-String -LiteralPath $MappingPath -Pattern '^(.+) -> (?!\1:)[^ :]+:$' -Quiet)) {
    throw "R8: aucune classe obfusquee detectee. L'AAB n'est pas pret a etre distribue."
  }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $Archive = [System.IO.Compression.ZipFile]::OpenRead($SourceBundle)
  try {
    if ($HasSigning) {
      $Resources = $Archive.GetEntry("base/resources.pb")
      if (!$Resources) { throw "Ressources Android absentes de l'AAB Play." }
      $ResourceStream = $Resources.Open()
      $ResourceBytes = New-Object System.IO.MemoryStream
      try {
        $ResourceStream.CopyTo($ResourceBytes)
        $ResourceNames = [System.Text.Encoding]::ASCII.GetString($ResourceBytes.ToArray())
        if (!$ResourceNames.Contains("google_app_id") -or !$ResourceNames.Contains("gcm_defaultSenderId") -or !$ResourceNames.Contains("project_id") -or !$ResourceNames.Contains("google_api_key")) {
          throw "Configuration Firebase non embarquee dans l'AAB Play. Ne pas distribuer."
        }
      } finally {
        $ResourceStream.Dispose()
        $ResourceBytes.Dispose()
      }
    }
    $Metadata = @($Archive.Entries | Where-Object { $_.FullName -like 'BUNDLE-METADATA/*' })
    if (!($Metadata | Where-Object { $_.Name -in @('proguard.map', 'mapping.txt') })) {
      throw "R8: table de correspondance absente des metadonnees AAB."
    }
    $HasR8Stats = [bool]($Metadata | Where-Object { $_.Name -eq 'r8.json' })
    Write-Host "Mapping R8 integre a l'AAB ; statistiques r8.json presentes : $HasR8Stats"
  } finally {
    $Archive.Dispose()
  }
  Copy-Item -LiteralPath $SourceBundle -Destination $TargetBundle -Force
  Write-Host "AAB pret: $TargetBundle"

  $Size = (Get-Item -LiteralPath $TargetBundle).Length
  $Hash = Get-Sha256Hash -Path $TargetBundle
  Write-Host "AAB taille: $Size octets"
  Write-Host "AAB SHA256: $Hash"

  if ($HasSigning) {
    Invoke-CheckedAndroidCommand -Command "jarsigner.exe" -Arguments @("-verify", "-certs", $TargetBundle)
  }
} finally {
  Pop-Location
}
