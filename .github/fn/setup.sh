#!/bin/bash
# One-time setup of Shani's every-minute reminder sender (run in Google Cloud Shell).
set -e
P=shani-cbc4b; R=asia-south1
gcloud config set project $P -q
echo "== enabling services"
gcloud services enable cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com cloudscheduler.googleapis.com firestore.googleapis.com
rm -rf ~/shani && git clone -q --depth 1 https://github.com/myshani/myshani.github.io ~/shani
cd ~/shani/.github/fn
PN=$(gcloud projects describe $P --format='value(projectNumber)')
SA=$PN-compute@developer.gserviceaccount.com
echo "== permissions for $SA"
for ROLE in roles/cloudbuild.builds.builder roles/datastore.user roles/logging.logWriter roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding $P --member=serviceAccount:$SA --role=$ROLE --condition=None -q >/dev/null || true
done
RT=$(gcloud functions runtimes list --region=$R --format="value(name)" 2>/dev/null | grep "^nodejs[0-9]*$" | sort -V | tail -1); RT=${RT:-nodejs22}
echo "== deploying function on $RT (2-4 min)"
gcloud functions deploy shani-remind --gen2 --runtime=$RT --region=$R --source=. --entry-point=remind --trigger-http --no-allow-unauthenticated --memory=256Mi --max-instances=1 --timeout=60s --service-account=$SA -q
URL=$(gcloud functions describe shani-remind --gen2 --region=$R --format='value(serviceConfig.uri)')
gcloud run services add-iam-policy-binding shani-remind --region=$R --member=serviceAccount:$SA --role=roles/run.invoker -q >/dev/null
echo "== every-minute timer"
gcloud scheduler jobs delete shani-remind --location=$R -q 2>/dev/null || true
gcloud scheduler jobs create http shani-remind --location=$R --schedule='* * * * *' --time-zone=Asia/Kolkata --uri="$URL" --http-method=POST --oidc-service-account-email=$SA --oidc-token-audience="$URL" --attempt-deadline=60s
gcloud scheduler jobs run shani-remind --location=$R
echo "== deploying voice add (add-only, 1-3 min)"
gcloud functions deploy shani-add --gen2 --runtime=$RT --region=$R --source=. --entry-point=add --trigger-http --allow-unauthenticated --memory=256Mi --max-instances=2 --timeout=20s --service-account=$SA -q
AURL=$(gcloud functions describe shani-add --gen2 --region=$R --format='value(serviceConfig.uri)')
echo "== ALL_DONE $URL ADD=$AURL"
