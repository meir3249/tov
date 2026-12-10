# Configuration
$PROJECT = "tode-516216"
$REGION = "me-west1"
$REPOSITORY = "deno-repo"
$IMAGE = "deno-app"
$TAG = git rev-parse --short HEAD
$SERVICE = "tode-app"

$REGISTRY = "us-central1-docker.pkg.dev"
$IMAGE_URL = "$REGISTRY/$PROJECT/$REPOSITORY/$IMAGE`:$TAG"

# 1. Build Docker image locally
docker build -t deno .

# 2. Authenticate with Artifact Registry
gcloud auth configure-docker $REGISTRY

# 3. Tag image
docker tag deno:latest $IMAGE_URL

# 4. Push image to Artifact Registry
docker push $IMAGE_URL

# 5. Deploy new image to Cloud Run
gcloud run deploy $SERVICE --image $IMAGE_URL --region $REGION --project $PROJECT