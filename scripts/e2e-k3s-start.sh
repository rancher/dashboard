#!/usr/bin/env bash
# set -x

# ---------------------------------
# ----------------------- Input
# ---------------------------------

USE_LOCAL_BRANCH_METADATA=false # branch_metadata usually just comes from `master`. if there are dependent changes in a PR and the local version is needed toggle this to `true`
KUBE_TYPE=${KUBE_TYPE:-K3S} # K3S or K3D
OVERRIDE_UIS=${OVERRIDE_UIS:-true} # use UI bits supplied externally (e.g. by CI) rather than the built in UI bits
TEST_BASE_URL=${TEST_BASE_URL:-https://127.0.0.1.sslip.io}

# On a probe wedge (steve/RBAC not converged) we do a FULL REBUILD: k3s-uninstall + re-run this whole
# script from scratch — a genuinely clean instance — rather than just restarting the Rancher pod. A pod
# restart re-reads the persisted k3s/etcd state and can leave CAPI/RBAC/impersonation in a half-broken
# state (e.g. cattle-capi-system missing, auth failures downstream). PROVISION_ROLL counts the rebuilds.
PROVISION_ROLL="${PROVISION_ROLL:-1}"
PROVISION_MAX="${PROVISION_MAX:-3}"
# Captured here so reprovision() can re-exec the script with its original args (inside a
# function `$@` refers to the function's args, not the script's).
SCRIPT_ARGS=("$@")

# --------------------------------------
# ----------------------- Setup Env Vars
# --------------------------------------

# Get container image from branch-metadata. when testing locally update to pass in your target branch
if [ "$USE_LOCAL_BRANCH_METADATA" = "true" ]; then
  BRANCH_DATA=$(./scripts/get-branch-metadata.sh --local ${GITHUB_BASE_REF:-${GITHUB_REF_NAME}})
else
  BRANCH_DATA=$(./scripts/get-branch-metadata.sh ${GITHUB_BASE_REF:-${GITHUB_REF_NAME}})
fi

if [ -n "$BRANCH_DATA" ]; then
  KUBE_VERSION=$(echo "$BRANCH_DATA" | jq -r '.e2e["kube"].version')

  # Helm Repo Info
  # - rancher-latest will have released versions (--devel rc's)
  #   - RANCHER_HELM_REPO_URL=https://releases.rancher.com/server-charts/latest
  # - rancher-alpha will have alphas (--devel required)
  # - charts.optimus.rancher.io/server-charts/$RANCHER_RELEASE will have the latest and greatest chart
  RANCHER_HELM_REPO_URL=$(echo "$BRANCH_DATA" | jq -r '.e2e["helm"]["repo-url"]')

  # Format of container image references are...
  # i.e  {registry}          /{repo namespace}/{repo name}:{tag}
  # e.g. stgregistry.suse.com/rancher         /rancher    :v2-13-head

  # Helm Image version
  RANCHER_IMG_REGISTRY=$(echo "$BRANCH_DATA" | jq -r '.e2e["rancher-image"].registry // ""')
  RANCHER_IMG_NAMESPACE=$(echo "$BRANCH_DATA" | jq -r '.e2e["rancher-image"].namespace')
  RANCHER_IMG_NAME=$(echo "$BRANCH_DATA" | jq -r '.e2e["rancher-image"].name')
  RANCHER_IMG_REPO=$RANCHER_IMG_NAMESPACE/$RANCHER_IMG_NAME

  RANCHER_IMG_TAG=$(echo "$BRANCH_DATA" | jq -r '.e2e["rancher-image"].tag')

  RANCHER_AGENT_IMG_NAMESPACE=$(echo "$BRANCH_DATA" | jq -r '.e2e["rancher-agent"].namespace')
  RANCHER_AGENT_IMG_NAME=$(echo "$BRANCH_DATA" | jq -r '.e2e["rancher-agent"].name')
  RANCHER_AGENT_IMG_TAG=$(echo "$BRANCH_DATA" | jq -r '.e2e["rancher-agent"].tag')

  RANCHER_AGENT_IMG=$RANCHER_AGENT_IMG_NAMESPACE/$RANCHER_AGENT_IMG_NAME:$RANCHER_AGENT_IMG_TAG
else
  echo "Error: Failed to get branch metadata"
  exit 1
fi

echo "--------------------------------------"
echo "Using the following configuration:"
echo 
echo "KUBE_VERSION: ${KUBE_VERSION}"
echo 
echo "RANCHER_HELM_REPO_URL: ${RANCHER_HELM_REPO_URL}"
echo "RANCHER_IMG_REPO: ${RANCHER_IMG_REPO}"
echo "RANCHER_IMG_TAG: ${RANCHER_IMG_TAG}"
echo "RANCHER_AGENT_IMG: ${RANCHER_AGENT_IMG}"
echo
echo "KUBE_TYPE: ${KUBE_TYPE}"
echo "OVERRIDE_UIS: ${OVERRIDE_UIS}"
echo "TEST_BASE_URL: ${TEST_BASE_URL}"
echo "--------------------------------------"

if [ -z "${KUBE_VERSION}" ] || [ "${KUBE_VERSION}" = "null" ]; then
  echo "Error: KUBE_VERSION is not set"
  exit 1
fi

if [ -z "${RANCHER_HELM_REPO_URL}" ] || [ "${RANCHER_HELM_REPO_URL}" = "null" ]; then
  echo "Error: RANCHER_HELM_REPO_URL is not set"
  exit 1
fi


DASHBOARD_URL="${TEST_BASE_URL#https://}"
RANCHER_NAMESPACE=cattle-system

DIR=$(cd $(dirname $0)/..; pwd)

# See `script/build-e2e`. This is the ui builds we wish to test
DASHBOARD_DIST=${DIR}/dist
EMBER_DIST=${DIR}/dist_ember

# - See https://ranchermanager.docs.rancher.com/how-to-guides/advanced-user-guides/enable-api-audit-log (0 off, 3 everything)
# - logs sent to side-car container in rancher pod
# - e2e-k3s-logs package task will capture logs in all containers in all rancher pods
RANCHER_AUDIT_LOG_LEVEL=3

# ---------------------------------
# ----------------------- Setup Env
# ---------------------------------

RANCHER_HELM_REPO_NAME=rancher-helm

retry() {
  local try

  for try in 1 2 3 4 5; do
    "$@" && return 0
    echo "Failed (try $try of 5): $*"
    [ $try -lt 5 ] && sleep $((try * 3))
  done

  return 1
}

# Usage: helm_install <release> <namespace> <chart> [helm arguments]
helm_install() {
  local release="$1" namespace="$2" chart="$3"
  shift 3

  helm upgrade --install "$release" "$chart" --namespace "$namespace" --create-namespace "$@" && return 0

  # Helm refuses to try again while a release it could not finish is there
  helm uninstall "$release" --namespace "$namespace" --ignore-not-found --no-hooks
  return 1
}

report_k3s_restarts() {
  local restarts
  restarts=$(systemctl show k3s -p NRestarts --value 2>/dev/null)

  if [ "${restarts:-0}" -gt 0 ]; then
    echo "k3s stopped and was restarted $restarts time(s):"
    sudo journalctl -u k3s --no-pager 2>/dev/null | grep -m 1 -B 40 'Scheduled restart job'
  fi
}

install_helm() {
  echo "Installing helm.........."
  # Pin the get-helm-3 installer to a fixed release tag rather than `main`. `main` is a moving ref, so
  # whenever upstream updates this script the download drifts away from HELM_CHECKSUM and the guard below
  # fails on every run (not just a flake). The v4.2.3 tag is immutable and already matches HELM_CHECKSUM.
  export HELM_CHECKSUM=38b65f882d9cae3891755bdb03becc6a01ae6f9cb24826c191f219ddfee70a5d
  retry curl -fsSL -o get_helm.sh https://raw.githubusercontent.com/helm/helm/v4.2.3/scripts/get-helm-3

  DOWNLOADED_CHECKSUM=$(sha256sum get_helm.sh | awk '{print $1}')
  if [ "$DOWNLOADED_CHECKSUM" != "${HELM_CHECKSUM}" ]; then
    echo "Error: Helm checksum mismatch! Expected ${HELM_CHECKSUM} but got $DOWNLOADED_CHECKSUM"
    exit 1
  fi

  chmod 700 get_helm.sh
  retry ./get_helm.sh
}

add_helm_repos() {
  retry helm repo add jetstack https://charts.jetstack.io
  retry helm repo add $RANCHER_HELM_REPO_NAME $RANCHER_HELM_REPO_URL
  helm repo update
  helm search repo $RANCHER_HELM_REPO_NAME --devel
}

if [ "$KUBE_TYPE" = "K3S" ]; then
  # Every pod that starts or stops adds or removes a network interface with an IPv6 link-local address on this host,
  # and the test browser then fails each connection it is still setting up (ERR_NETWORK_CHANGED)
  sudo sysctl -w net.ipv6.conf.default.disable_ipv6=1

  (install_helm && add_helm_repos) &
  HELM_PID=$!

  echo "Installing k3s (with kubectl).........."
  export K3S_CHECKSUM=8598e002e61d658fed7b7542fc6d2c66d8da6eae69e088830105d2ee1ffb6d91
  retry curl -fsSL -o k3s-script https://raw.githubusercontent.com/k3s-io/k3s/v1.35.3%2Bk3s1/install.sh

  DOWNLOADED_CHECKSUM=$(sha256sum k3s-script | awk '{print $1}')
  if [ "$DOWNLOADED_CHECKSUM" != "${K3S_CHECKSUM}" ]; then
    echo "Error: K3S checksum mismatch! Expected ${K3S_CHECKSUM} but got $DOWNLOADED_CHECKSUM"
    exit 1
  fi

  # --cluster-init runs k3s on embedded etcd in place of the default sqlite datastore
  retry env INSTALL_K3S_VERSION="$KUBE_VERSION" INSTALL_K3S_EXEC="server --cluster-init" sh k3s-script
  export KUBECONFIG=~/.kube/config
  mkdir ~/.kube 2> /dev/null
  sudo k3s kubectl config view --raw > "$KUBECONFIG"
  chmod 600 "$KUBECONFIG"

  # The install returns once the k3s service has started, which can be before its API answers
  echo "Waiting for the k3s API to be ready.........."
  okay=0
  until [ "$(kubectl get --raw /readyz 2> /dev/null)" == "ok" ] || [ $okay -ge 60 ]; do
    okay=$((okay+1))
    sleep 2
  done
elif [ "$KUBE_TYPE" = "K3D" ]; then
  # This is more for internal dev purposes, requires further testing
  # To use in CI install of k3d + kubectl + helm is required (could be optional if using dev machine)
  K3D_VERSION=${KUBE_VERSION/+/-}
  k3d cluster delete e2e 
  k3d cluster create e2e --image rancher/k3s:$K3D_VERSION -p 80:80@loadbalancer -p 443:443@loadbalancer --agents 1
  add_helm_repos
else
  echo "Error: Unknown KUBE_TYPE '$KUBE_TYPE' (expected K3S or K3D)"
  exit 1
fi

RANCHER_HELM_ARGS=(
  --devel
  --set hostname="$DASHBOARD_URL"
  --set replicas="1"
  --set systemDefaultRegistry="$RANCHER_IMG_REGISTRY"
  --set image.repository="$RANCHER_IMG_REPO"
  --set image.tag="$RANCHER_IMG_TAG"
  --set image.pullPolicy="Always"
  --set auditLog.enabled=true
  --set auditLog.level="$RANCHER_AUDIT_LOG_LEVEL"
  --set extraEnv\[0\].name="CATTLE_AGENT_IMAGE"
  --set-string extraEnv\[0\].value="$RANCHER_AGENT_IMG"
  --set extraEnv\[1\].name="CATTLE_UI_OFFLINE_PREFERRED"
  --set-string extraEnv\[1\].value="true"
  --set extraEnv\[2\].name="CATTLE_BOOTSTRAP_PASSWORD"
  --set-string extraEnv\[2\].value="password"
  --set extraEnv\[3\].name="CATTLE_PASSWORD_MIN_LENGTH"
  --set-string extraEnv\[3\].value="3"
  --set 'extraEnv[4].name=CATTLE_FEATURES'
  --set 'extraEnv[4].value=oidc-provider=true'
  --set startupProbe.periodSeconds=2
  --set startupProbe.failureThreshold=60
)

prepull_rancher_images() {
  helm template rancher $RANCHER_HELM_REPO_NAME/rancher "${RANCHER_HELM_ARGS[@]}" --kube-version "$KUBE_VERSION" \
    | sed -nE 's/^ *(- )?image: *"?([^" ]+)"?$/\2/p' | sort -u \
    | xargs -r -P 4 -I{} sudo k3s crictl pull {}
}

if [ "$KUBE_TYPE" = "K3S" ]; then
  wait $HELM_PID || { echo "Error: Failed to install helm or add its repos"; exit 1; }
  prepull_rancher_images &
fi

echo "Installing cert-manager.........."
retry kubectl apply -f https://github.com/jetstack/cert-manager/releases/download/v1.7.1/cert-manager.crds.yaml
retry helm_install cert-manager cert-manager jetstack/cert-manager --version v1.7.1

echo "Cert manager pods should be up"
kubectl get pods --namespace cert-manager

# ---------------------------------------
# ----------------------- Install Rancher
# ---------------------------------------

echo "Installing Rancher.........."
retry helm_install rancher $RANCHER_NAMESPACE $RANCHER_HELM_REPO_NAME/rancher "${RANCHER_HELM_ARGS[@]}"

# ----------------------------------------------------
# ----------------------- Wait for Rancher to be ready
# ----------------------------------------------------


# On a readiness-check failure, a Rancher pod restart is not enough: it re-reads the persisted
# k3s/etcd state and tends to leave CAPI/RBAC/impersonation half-broken. So instead of failing the
# step outright, tear the WHOLE environment down (k3s-uninstall) and re-run this script from scratch
# for a genuinely clean instance, up to PROVISION_MAX times; only then fail. $1 is the reason to log.
# Defined here (before the first readiness check that uses it) so the rancher-rollout and
# dashboard-availability waits below can rebuild rather than hang or hard-exit.
reprovision() {
  local reason="$1"

  report_k3s_restarts

  if [ "$PROVISION_ROLL" -ge "$PROVISION_MAX" ]; then
    echo "$reason - and Rancher never converged after $PROVISION_MAX full rebuilds. Failing the step."
    kubectl -n cattle-system logs deploy/rancher --tail=120 2>/dev/null || true
    exit 1
  fi

  echo "$reason - REBUILDING the whole environment from scratch (rebuild $((PROVISION_ROLL + 1))/$PROVISION_MAX)..."
  kubectl -n cattle-system logs deploy/rancher --tail=60 2>/dev/null || true

  if [ "$KUBE_TYPE" = "K3S" ] && [ -x /usr/local/bin/k3s-uninstall.sh ]; then
    echo "Tearing down k3s..."
    sudo /usr/local/bin/k3s-uninstall.sh || echo "WARN: k3s-uninstall.sh returned non-zero (continuing to reinstall)"
  elif [ "$KUBE_TYPE" = "K3S" ]; then
    # k3s-uninstall.sh removes itself at the end of a run (see the earlier uninstall), so a second
    # rebuild can find it gone while a wedged reinstall never recreated it. Re-running on that dirty
    # k3s/etcd state is exactly what keeps the rebuild from ever converging, so do a best-effort
    # manual teardown here instead of re-running on top of the broken instance.
    echo "WARN: /usr/local/bin/k3s-uninstall.sh missing - best-effort manual teardown so the rebuild starts clean..."
    sudo systemctl stop k3s k3s-agent 2>/dev/null || true
    if [ -x /usr/local/bin/k3s-killall.sh ]; then
      sudo /usr/local/bin/k3s-killall.sh 2>/dev/null || true
    else
      sudo pkill -9 -f 'k3s server' 2>/dev/null || true
      sudo pkill -9 -f 'k3s agent' 2>/dev/null || true
      sudo pkill -9 -f 'containerd-shim' 2>/dev/null || true
    fi
    sudo rm -rf /var/lib/rancher/k3s /etc/rancher /run/k3s /run/flannel /var/lib/kubelet 2>/dev/null || true
  else
    echo "WARN: cannot cleanly tear down (KUBE_TYPE=$KUBE_TYPE) - re-running anyway"
  fi

  echo "Re-running provisioning from scratch..."
  exec env PROVISION_ROLL=$((PROVISION_ROLL + 1)) bash "$0" "${SCRIPT_ARGS[@]}"
}

wait_until() {
  local start=$SECONDS timeout="$1" reported=0
  shift

  until "$@"; do
    if [ $((SECONDS - start)) -ge "$timeout" ]; then
      return 1
    fi

    if [ $((SECONDS - start - reported)) -ge 10 ]; then
      reported=$((SECONDS - start))
      echo "Still waiting (${reported}s)..."
    fi

    sleep 1
  done

  echo "Ready after $((SECONDS - start))s"
}

echo "Waiting for Rancher to come up.........."
# Bound the rollout wait: a wedged Rancher deployment (e.g. stuck at 0/1 replicas) should rebuild
# from scratch rather than hang the step until the CI job times out.
kubectl -n cattle-system rollout status deploy/rancher --timeout=600s || reprovision "Rancher deployment did not roll out in a reasonable time"

echo "Waiting for dashboard UI to be reachable.........."

okay=0

while [ $okay -lt 20 ]; do
  STATUS=$(curl --silent --location --head -k $DASHBOARD_URL/dashboard/ | awk -F'HTTP/2 ' '{print $2}' | awk 'length { print $1}')

  echo "Status: $STATUS (Try: $okay)"

  okay=$((okay+1))

  if [ "$STATUS" == "200" ]; then
    okay=100
  else
    sleep 5
  fi
done

if [ "$STATUS" != "200" ]; then
  reprovision "Dashboard did not become available in a reasonable time"
fi


if [ "$OVERRIDE_UIS" == "true" ]; then
  echo "Updating UI within Rancher container.........."
  # Note - these will pick the first container within the pod, so replicas=1 above is important
  POD_NAME=$(kubectl get pods --selector=app=rancher -n $RANCHER_NAMESPACE | tail -n 1 | cut -d ' ' -f1)
  echo "POD NAME: $POD_NAME"
  if [ "$POD_NAME" == "" ]; then
    reprovision "Failed to find rancher pod for the dev-build UI override"
  fi

  # Remove root folders that container UIs
  kubectl exec $POD_NAME -n $RANCHER_NAMESPACE -- sh -c 'rm -rf /usr/share/rancher/ui-dashboard/dashboard'
  kubectl exec $POD_NAME -n $RANCHER_NAMESPACE -- sh -c 'rm -rf /usr/share/rancher/ui'

  # Copy local builds to root folders that should contain UIs.
  # Guard the mv so a REBUILD re-run is idempotent: on the first provision we move $DASHBOARD_DIST/$EMBER_DIST
  # into ./dashboard and ./ui; on a rebuild those source dirs are already gone, so we keep the moved copies and
  # just re-cp them into the freshly-provisioned pod.
  [ -d dashboard ] || mv $DASHBOARD_DIST dashboard
  [ -d ui ] || mv $EMBER_DIST ui
  kubectl cp dashboard $POD_NAME:/usr/share/rancher/ui-dashboard -n $RANCHER_NAMESPACE
  kubectl cp ui $POD_NAME:/usr/share/rancher -n $RANCHER_NAMESPACE

  # Final validation - give the pod a few seconds to serve the freshly-copied build before failing.
  # A genuinely bad dev build won't be fixed by a rebuild, so this stays a hard exit (no reprovision).
  okay=0
  while [ $okay -lt 12 ]; do
    STATUS=$(curl --silent --location --head -k $DASHBOARD_URL/dashboard/ | awk -F'HTTP/2 ' '{print $2}' | awk 'length { print $1}')
    echo "Status: $STATUS (Try: $okay)"
    [ "$STATUS" == "200" ] && break
    okay=$((okay+1))
    sleep 5
  done

  if [ "$STATUS" != "200" ]; then
    echo "After updating dashboard with dev build it is no longer available"
    exit 1
  fi
fi

echo "Dashboard UI is ready"

# if it regularly takes 10 minutes we have problems...
READY_TIMEOUT=600

webhook_running() {
  kubectl -n cattle-system get po -l app=rancher-webhook 2> /dev/null | grep -q '1/1.*Running'
}

capi_service_exists() {
  kubectl -n cattle-capi-system get service capi-webhook-service 2> /dev/null | grep '443/TCP'
}

imperative_api_available() {
  [ "$(kubectl get apiservice v1.ext.cattle.io -o jsonpath='{.status.conditions[?(@.type=="Available")].status}' 2> /dev/null)" = "True" ]
}

echo "Waiting for rancher-webhook to be running..."
wait_until $READY_TIMEOUT webhook_running || reprovision "Rancher webhook did not become ready in a reasonable time"

echo "Waiting for capi-webhook-service to exist..."
if ! wait_until $READY_TIMEOUT capi_service_exists; then
  kubectl get service --all-namespaces
  reprovision "CAPI webhook service did not become available in a reasonable time"
fi

echo "Waiting for rancher imperative api to be running..."
wait_until $READY_TIMEOUT imperative_api_available || reprovision "Rancher imperative api did not become ready in a reasonable time"

# --- Final active readiness probe ---------------------------------------------------------------
# The passive pod-Running waits above are necessary but not sufficient: steve's SQL cache and the
# per-user impersonation machinery can still hang the FIRST authenticated request, which wedges the
# first-run setup spec on "Logging in..." (401/500/timeout) and does not self-recover. So actively
# verify the exact failing path before handing off to the tests: log in with the bootstrap password
# (the same POST /v1-public/login the UI uses), then do authenticated steve GETs of the two caches
# that flake during setup and the feature tests - management.cattle.io.users (impersonation) and
# provisioning.cattle.io.clusters (cluster list). Require 2 consecutive all-200 rounds. The probe
# only reads (it never sets the server URL / accepts the EULA / changes the password), so it does
# not disturb the first-run state the setup spec asserts on. If it never converges, rebuild.
API_URL="https://$DASHBOARD_URL"
BOOTSTRAP_PW="${CATTLE_BOOTSTRAP_PASSWORD:-password}"
PROBE_TIMEOUT="${PROBE_TIMEOUT:-20}"
COOKIEJAR="$(mktemp)"

probe_login() {   # -> prints HTTP code; captures the session cookie in $COOKIEJAR (responseType:cookie, as the UI does)
  curl -sk -c "$COOKIEJAR" --max-time "$PROBE_TIMEOUT" -o /dev/null -w '%{http_code}' \
    "$API_URL/v1-public/login" -H 'content-type: application/json' \
    -d "{\"username\":\"admin\",\"password\":\"$BOOTSTRAP_PW\",\"description\":\"e2e readiness probe\",\"type\":\"localProvider\",\"responseType\":\"cookie\"}"
}
PROBE_RESOURCES="${PROBE_RESOURCES:-management.cattle.io.users provisioning.cattle.io.clusters}"
probe_get() {   # $1 = steve resource type -> prints HTTP code (200 healthy; 000/empty = hang) for an AUTHENTICATED read
  curl -sk -b "$COOKIEJAR" --max-time "$PROBE_TIMEOUT" -o /dev/null -w '%{http_code}' "$API_URL/v1/$1"
}
probe_healthy() {   # a round is "good" only if EVERY probed resource returns 200; need 2 consecutive good rounds
  local i lc res gc good bad n=0
  for i in 1 2 3 4 5 6 ; do
    lc=$(probe_login)
    if [ "$lc" != "200" ] ; then echo "  probe: login -> ${lc:-timeout} (retry)"; n=0; sleep 3; continue; fi
    good=1; bad=""
    for res in $PROBE_RESOURCES ; do
      gc=$(probe_get "$res")
      [ "$gc" = "200" ] || { good=0; bad="$bad $res=${gc:-timeout}"; }
    done
    if [ "$good" = "1" ] ; then
      n=$((n+1)); echo "  probe: authenticated GET [$PROBE_RESOURCES] all 200 ($n/2 good)"
      [ "$n" -ge 2 ] && return 0
    else
      echo "  probe: not converged yet -$bad"; n=0
    fi
    sleep 3
  done
  return 1
}

echo "Verifying steve can serve the setup-login path AND the feature resources (users + provisioning clusters)... (provision $PROVISION_ROLL/$PROVISION_MAX)"
if probe_healthy ; then
  echo "Steve/RBAC healthy - proceeding."
  rm -f "$COOKIEJAR"
else
  rm -f "$COOKIEJAR"
  reprovision "Steve/RBAC wedged - login or authenticated GET never converged"
fi

report_k3s_restarts
echo "Rancher is ready"
