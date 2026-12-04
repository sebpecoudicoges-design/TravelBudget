param(
  [switch]$UploadSupabase,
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
$SupabaseBucketPath = "ss:///app-downloads/apk"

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

  $NestedApks = @()
  if (Test-Path $AndroidPublicDir) {
    $NestedApks = @(Get-ChildItem -LiteralPath $AndroidPublicDir -Recurse -File -ErrorAction SilentlyContinue | Where-Object { $_.Extension -in @(".apk", ".aab") })
  }
  if ($NestedApks.Count -gt 0) {
    $NestedApks | ForEach-Object { Write-Host "Package Android imbrique detecte: $($_.FullName)" }
    throw "Des packages Android sont presents dans les assets Android. Nettoie public/downloads avant cap sync."
  }

  Push-Location "android"
  try {
    Invoke-CheckedAndroidCommand -Command ".\gradlew.bat" -Arguments @("clean", "assembleDebug", "-PtbEnableDirectApkR8=true")
  } finally {
    Pop-Location
  }

  $ApkName = "travelbudget-$Version-$BuildStamp-debug.apk"
  $SourceApk = Join-Path $ProjectRoot "android\app\build\outputs\apk\debug\app-debug.apk"
  $TargetApk = Join-Path $DownloadsDir $ApkName

  if (!(Test-Path $SourceApk)) {
    throw "APK genere introuvable: $SourceApk"
  }

  $MappingPath = Join-Path $ProjectRoot "android\app\build\outputs\mapping\debug\mapping.txt"
  if (!(Test-Path -LiteralPath $MappingPath) -or !(Select-String -LiteralPath $MappingPath -Pattern '^(.+) -> (?!\1:)[^ :]+:$' -Quiet)) {
    throw "R8: aucune classe obfusquee detectee. L'APK n'est pas pret a etre distribue."
  }
  Write-Host "Mapping R8 verifie (local, non publie)."
  Copy-Item -LiteralPath $SourceApk -Destination $TargetApk -Force
  Write-Host "APK pret: $TargetApk"

  if ($UploadSupabase) {
    $LocalUploadPath = "public\downloads\$ApkName"
    $RemotePath = "$SupabaseBucketPath/$ApkName"
    $env:SUPABASE_TELEMETRY_DISABLED = "1"
    # Never delete a published object before uploading. Use a fresh BuildStamp for each release.
    supabase --experimental --yes storage cp --linked --content-type "application/vnd.android.package-archive" $LocalUploadPath $RemotePath
    if ($LASTEXITCODE -ne 0) {
      throw "Upload Supabase Storage echoue pour $RemotePath"
    }
    Write-Host "APK Supabase Storage: https://obznbrzarhvmlbprcfie.supabase.co/storage/v1/object/public/app-downloads/apk/$ApkName"
  }
} finally {
  Pop-Location
}
