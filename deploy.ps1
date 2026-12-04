## SCRIPT FOR DEPLOY 

# ==========================================
# CONFIGURATION
# ==========================================

$ProjectId = "tode-516216"

# Cloud Run
$ServiceName = "tode-app"
$ServiceRegion = "me-west1"

# Artifact Registry
$RegistryRegion = "us-central1"
$ArtifactRepository = "deno-repo"
$ImageName = "deno-app"
$ImageTag = git rev-parse --short HEAD

# Docker
$DockerfilePath = ".\Dockerfile"
$BuildContext = "."

# ==========================================
# DERIVED VARIABLES
# ==========================================

$RegistryHost = "$RegistryRegion-docker.pkg.dev"

$LocalImage = "${ImageName}:${ImageTag}"

$RemoteImage = "${RegistryHost}/${ProjectId}/${ArtifactRepository}/${ImageName}:${ImageTag}"


# ==========================================
# HELPER FUNCTIONS
# ==========================================

function Invoke-Checked {
    param(
        [string]$Command,
        [string[]]$Arguments
    )

    Write-Host "`n> $Command $($Arguments -join ' ')" -ForegroundColor Cyan

    & $Command @Arguments

    if ($LASTEXITCODE -ne 0) {
        throw "Command failed: $Command (exit code: $LASTEXITCODE)"
    }
}


# ==========================================
# DEPLOYMENT STEPS
# ==========================================

function Build-Image {
    Write-Host "`n[1/4] Building Docker image..." -ForegroundColor Yellow

    Invoke-Checked "docker" @(
        "build",
        "-f", $DockerfilePath,
        "-t", $LocalImage,
        $BuildContext
    )
}

function Authenticate-Registry {
    Write-Host "`n[2/4] Authenticating Artifact Registry..." -ForegroundColor Yellow

    Invoke-Checked "gcloud" @(
        "auth", "configure-docker",
        $RegistryHost,
        "--quiet"
    )
}

function Push-Image {
    Write-Host "`n[3/4] Pushing image to Artifact Registry..." -ForegroundColor Yellow

    Invoke-Checked "docker" @(
        "tag",
        $LocalImage,
        $RemoteImage
    )

    Invoke-Checked "docker" @(
        "push",
        $RemoteImage
    )
}

function Deploy-Service {
    Write-Host "`n[4/4] Deploying to Cloud Run..." -ForegroundColor Yellow

    Invoke-Checked "gcloud" @(
        "run", "deploy",
        $ServiceName,
        "--image", $RemoteImage,
        "--region", $ServiceRegion,
        "--project", $ProjectId,
        "--quiet"
    )
}


# ==========================================
# EXECUTION
# ==========================================

try {
    Write-Host "Starting deployment..." -ForegroundColor Green

    Build-Image
    Authenticate-Registry
    Push-Image
    Deploy-Service

    Write-Host "`nDeployment completed successfully!" -ForegroundColor Green
    Write-Host "Image: $RemoteImage"

}
catch {
    Write-Host "`nDEPLOYMENT FAILED!" -ForegroundColor Red
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
