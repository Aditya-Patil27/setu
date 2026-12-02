# Setu Helm chart

No subcharts: Postgres (pgvector), NATS, SeaweedFS (S3), Prometheus and Grafana are templated in-chart.

## Build images (repo root)

```bash
for s in gateway auth data storage functions consent audit workflow metering ai; do
  docker build -f deploy/docker/$s.Dockerfile -t setu-$s:dev .; done
docker build -f deploy/docker/migrate.Dockerfile -t setu-migrate:dev .
docker build -f deploy/docker/dashboard.Dockerfile -t setu-dashboard:dev .   # owned by the dashboard work
```

## Install (Docker Desktop Kubernetes / kind)

```bash
# kind only: kind load docker-image setu-gateway:dev ... (every image)
helm install setu deploy/helm/setu -f deploy/helm/setu/values-local.yaml -n setu --create-namespace
kubectl -n setu get pods -w
kubectl -n setu port-forward svc/setu-gateway 3000:3000
kubectl -n setu port-forward svc/setu-dashboard 4100:4100
kubectl -n setu port-forward svc/setu-grafana 3030:3000     # admin / admin
```

Migrations run as a post-install/post-upgrade hook Job (the in-chart Postgres does not exist
during pre-install). Pods may restart a few times until the Job finishes; do not use `--wait`.
The dashboard is behind a login (`secrets.dashboardUser` / `secrets.dashboardPassword`; it answers 503
if unset). To keep it off the ingress set `ingress.dashboard.enabled=false`. The gateway serves
`/metrics` on an internal port (`services.gateway.metricsPort`, 9091), reachable only by Prometheus.
Each service gets only the Secret keys listed in its `services.<name>.secrets`. SeaweedFS reads its
identity from the Secret's `S3_CONFIG_JSON` key; with `secrets.existingSecret` that key must match
`S3_ACCESS_KEY` / `S3_SECRET_KEY`. The storage service creates the bucket on first use.
Production: set `image.registry`, `secrets.existingSecret`,
`ingress.host` and TLS. Drop dashboards as JSON into `files/grafana/dashboards/`.
NetworkPolicies need an enforcing CNI (Calico/Cilium); kind's default does not enforce them.
