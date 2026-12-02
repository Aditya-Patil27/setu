# Setu

**A DPDP-Compliant Backend-as-a-Service Platform for India**

Setu is a multi-tenant backend-as-a-service in which privacy compliance is a property of the data plane, not of application code. Every data access declares a _purpose_. Setu checks that purpose against the customer's consent artifact and enforces it inside PostgreSQL before any row reaches the application: row-level security decides which rows are visible, and generated masking views redact the fields that purpose may not see.

## Architecture

```mermaid
flowchart TB
    subgraph clients["Clients"]
        console["Consent Console<br/>apps/console · :4000"]
        sdk["JS SDK · MCP server"]
        dash["Operator dashboard<br/>apps/dashboard · :4100"]
    end

    gw["API Gateway (Fastify) · :3000<br/>API key auth · tenant resolution<br/>purpose binding · rate limiting"]

    subgraph services["Microservices"]
        auth["Auth"]
        consent["Consent and Policy"]
        data["Data"]
        storage["Storage"]
        functions["Functions"]
        audit["Audit chain"]
        workflow["Workflow"]
        metering["Metering"]
        ai["AI (consent-bound)"]
    end

    subgraph infra["State and platform"]
        pg[("PostgreSQL 16<br/>RLS · masking views · pgvector")]
        s3[("SeaweedFS<br/>S3 API")]
        nats{{"NATS<br/>events"}}
        prom["Prometheus · :9090"]
        graf["Grafana · :3100"]
    end

    console --> gw
    sdk --> gw
    gw --> auth & consent & data & storage & functions & audit & workflow & metering & ai
    auth & consent & data & audit & workflow & metering & ai --> pg
    storage --> s3
    storage --> pg
    consent & storage & functions & workflow & audit & metering -. publish .-> nats
    prom -. scrapes /metrics .-> services
    graf --> prom
    dash --> gw
    dash --> prom
    dash -. live feed .-> nats
```

The gateway is the only public entry point. Each service owns one concern and talks to Postgres with the caller's tenant and purpose set on the session, so Postgres enforces the policy itself. Events go to NATS on a best-effort basis: a failed publish never fails the request that caused it, because the database write is the record.

## How one read is enforced

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant G as Gateway
    participant D as Data service
    participant P as PostgreSQL

    C->>G: GET /v1/collections/orders/records<br/>Authorization: Bearer setu_…<br/>x-setu-purpose: delivery_partner
    G->>G: verify API key (argon2id) → tenant + project
    G->>D: forward with project and purpose
    D->>P: set_config('app.project_id' / 'app.purpose', local)
    D->>P: SELECT … FROM masked view
    Note over P: Rule 1: masking view hides fields<br/>the purpose was never granted
    Note over P: Rule 2: RLS drops rows whose customer<br/>has no active consent for this purpose
    P-->>D: only permitted rows and fields
    D-->>G: records
    G-->>C: 200 OK (phone shown as ****5678)
```

Because both rules live in the database, a bug in a service cannot leak data that the purpose was not granted. The console's "Without Setu" column reads the same table directly, so the difference is visible side by side.

## Consent lifecycle

```mermaid
stateDiagram-v2
    [*] --> Active: customer grants purpose + fields
    Active --> Revoked: customer revokes (POST …/revoke)
    Revoked --> Active: new grant (new artifact)
    Revoked --> [*]

    note right of Revoked
        Rows leave retrieval immediately.
        setu.consent.changed goes to NATS,
        the dashboard shows it live.
    end note
```

At most one active artifact exists for each customer-and-purpose pair, so "what did they agree to" always has a single answer.

## Tamper-evident audit chain

```mermaid
flowchart LR
    r1["seq 1<br/>hash = sha256('' + record 1)"] --> r2["seq 2<br/>hash = sha256(hash 1 + record 2)"] --> r3["seq 3<br/>hash = sha256(hash 2 + record 3)"] --> rn["…"]
```

Each audit record stores the hash of the record before it, per project, under an advisory lock. Editing or deleting any row breaks every hash after it. `GET /v1/audit/verify` walks the chain and reports the first break, and the dashboard's Audit page shows the result. Writes (`create`) and AI calls (`infer`) are audited; plain reads are not.

## Events

| Subject                 | Published when                       |
| ----------------------- | ------------------------------------ |
| `setu.consent.changed`  | a consent is granted or revoked      |
| `setu.storage.object`   | an object is stored or deleted       |
| `setu.function.status`  | a function run changes state         |
| `setu.workflow.status`  | a workflow run changes state         |
| `setu.audit.write`      | an audit record is appended          |
| `setu.metering.record`  | usage is metered                     |

The dashboard's Live events page subscribes to `setu.>` and streams these over server-sent events.

## Deployment

```mermaid
flowchart TB
    subgraph k8s["Kubernetes namespace: setu (Helm chart deploy/helm/setu)"]
        ing["Ingress"]
        gwd["gateway Deployment<br/>(optional HPA, 2–5 replicas)"]
        svcs["9 service Deployments"]
        dashd["dashboard Deployment"]
        job["migrate Job<br/>(post-install hook)"]
        pgs[("Postgres StatefulSet")]
        natsd{{"NATS"}}
        sw[("SeaweedFS StatefulSet")]
        mon["Prometheus + Grafana"]
        np["NetworkPolicies"]
    end
    ing --> gwd & dashd
    gwd --> svcs
    svcs --> pgs & natsd & sw
    job --> pgs
    mon -. scrape .-> gwd & svcs
```

The same images run in two ways:

- **Docker Compose** (`docker-compose.yml`): 16 containers for local development and the demo.
- **Kubernetes** (`deploy/helm/setu`): runs on a local kind cluster as 14 Deployments and 2 StatefulSets. The chart also ships an Ingress, NetworkPolicies, a PodDisruptionBudget and an optional gateway HPA (`autoscaling.enabled`). Install steps and values are in [`deploy/helm/setu/README.md`](deploy/helm/setu/README.md).

CI (`.github/workflows/ci.yml`) runs lint, format check and typecheck, then the test suite against a real Postgres, then builds every service image.

## Repository structure

```
setu/
├── packages/
│   ├── shared/         # Types, logging, metrics, the EventPublisher interface
│   ├── db/             # Client and SQL migrations 001–008 (RLS, masking, audit chain)
│   ├── sdk/            # TypeScript client SDK
│   └── mcp/            # MCP server for coding agents
├── services/
│   ├── gateway/        # M1  API Gateway
│   ├── auth/           # M2  Auth
│   ├── consent/        # M3  Consent & Policy Engine
│   ├── data/           # M4  Data
│   ├── storage/        # M5  Storage (filesystem or S3)
│   ├── functions/      # M6  Functions Runtime
│   ├── audit/          # M7  Audit chain
│   ├── metering/       # M7  Metering
│   ├── workflow/       # M9  Workflow Engine
│   └── ai/             # M10 Consent-bound retrieval and inference
├── apps/
│   ├── console/        # Consent Console demo client (one HTML file, no build step)
│   └── dashboard/      # Next.js operator dashboard
├── deploy/
│   ├── docker/         # One Dockerfile per service, plus migrate and dashboard
│   ├── helm/setu/      # Helm chart with templates for the full stack
│   ├── monitoring/     # Prometheus config and provisioned Grafana dashboards
│   └── s3/             # SeaweedFS identity config
├── scripts/            # migrate, seed, console server
├── docker-compose.yml
└── .github/workflows/  # CI
```

## Quick start

```bash
git clone <repo-url> && cd setu
npm install
cp .env.example .env          # then fill in the secrets

docker compose up -d --build  # full stack: services, Postgres, NATS, S3, monitoring, dashboard

npm run db:migrate
npm run db:seed               # prints an API key and a walkthrough; put the key in .env as SETU_KEY

npm run console               # demo client on http://localhost:4000
```

| What                 | URL                     | Notes                                           |
| -------------------- | ----------------------- | ----------------------------------------------- |
| Gateway API          | http://localhost:3000/v1 | `Authorization: Bearer $SETU_KEY`               |
| Consent Console      | http://localhost:4000   | the demo client; keeps the key server-side      |
| Operator dashboard   | http://localhost:4100   | `DASHBOARD_USER` / `DASHBOARD_PASSWORD` from `.env` |
| Prometheus           | http://localhost:9090   |                                                 |
| Grafana              | http://localhost:3100   | anonymous viewer, provisioned overview          |

Running `db:seed` again resets the demo consents but also issues a new API key, so update `SETU_KEY` afterwards.

### Checks

```bash
npm run typecheck && npm run lint && npm run format:check
docker compose up -d postgres   # tests run against a real PostgreSQL, never a mock
npm test
```

### Point a coding agent at it

```bash
claude mcp add setu --env SETU_API_KEY=setu_... --env SETU_PURPOSES=support_chat,analytics -- npx -y @setu/mcp
```

The agent binds a purpose from a closed set that is fixed at configuration time, sees only what that purpose is granted, and every call it makes lands in the audit chain.

## Technology stack

| Layer           | Technology                                     | Status |
| --------------- | ---------------------------------------------- | ------ |
| Services        | TypeScript / Node.js (Fastify)                 | wired  |
| Database        | PostgreSQL 16 + RLS + masking views            | wired  |
| Vector storage  | pgvector                                       | wired (M10) |
| Agent interface | MCP over stdio                                 | wired  |
| Object storage  | SeaweedFS (S3 API), filesystem fallback        | wired (`STORAGE_BACKEND=s3` in compose) |
| Messaging       | NATS                                           | wired; falls back to logging if the broker is down |
| Dashboard       | Next.js 15 (App Router), basic auth            | wired  |
| Observability   | Prometheus + Grafana                           | wired; `/metrics` on every service |
| Containers      | Docker + Compose                               | wired  |
| Orchestration   | Kubernetes (Helm)                              | wired; running on kind |
| CI              | GitHub Actions                                 | wired  |
| Cloud           | GCP asia-south1 (Mumbai)                       | not started |

Object storage and messaging sit behind interfaces (`ObjectStore` in `services/storage/src/store.ts`, `EventPublisher` in `packages/shared/src/events.ts`), so the in-memory and filesystem implementations remain for tests and for running without Docker. Compose runs SeaweedFS rather than MinIO because the `minio/minio` image can no longer be pulled from Docker Hub.

## Modules

| #   | Module                    | Where                          |
| --- | ------------------------- | ------------------------------ |
| M1  | API Gateway               | `services/gateway`             |
| M2  | Auth Service              | `services/auth`                |
| M3  | Consent & Policy Engine   | `services/consent`             |
| M4  | Data Service              | `services/data`                |
| M5  | Storage Service           | `services/storage`             |
| M6  | Functions Runtime         | `services/functions`           |
| M7  | Audit, Lineage & Metering | `services/audit`, `services/metering` |
| M8  | SDK, MCP server, dashboard | `packages/sdk`, `packages/mcp`, `apps/dashboard` |
| M9  | Workflow Engine           | `services/workflow`            |
| M10 | Consent-bound inference   | `services/ai`                  |

## License

Private. Course project for MM0301A Cloud Computing, VIT Pune.
