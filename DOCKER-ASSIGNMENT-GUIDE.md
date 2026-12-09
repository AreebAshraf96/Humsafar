# Docker assignment: Humsafar

This deployment uses Humsafar's existing passenger seat-request workflow as the real application context. The assignment-only `/assignment` page is a small, isolated service-request demonstration so the required persistence can be shown without changing the production Supabase ride records. It is not linked from the normal Humsafar home page.

## Compose architecture

- `web`: the Humsafar app image, built from the project Dockerfile and published on a configurable host port.
- `request-api`: a private Python HTTP service backed by SQLite. The app reaches it at `http://request-api:8080` using the Compose service name.
- `humsafar-assignment-net`: a user-defined bridge network shared by both containers.
- `humsafar-assignment-requests`: a named Docker volume mounted at `/data`, where SQLite stores demo requests across container recreation.

The request API does not publish a host port. The browser calls the Humsafar API route, which forwards requests over the internal Compose network. Use made-up sample details in this coursework demo; it has no account authentication.

## Start in PowerShell

Run from the Humsafar repository root. Do not paste secrets into screenshots. The Docker env file only sets the host port:

```powershell
Copy-Item .env.docker.example .env.docker
Get-Content .env.docker
```

If you already have `.env.docker`, keep it and check that `APP_PORT=8787` is set.

## Command sequence and evidence checklist

Execute these commands in order and record their actual output in Assignment 03, Section 8. Capture genuine screenshots from your own terminal and browser; do not use the descriptions below as fabricated results.

| Step | Exact command to run | What it demonstrates |
|---:|---|---|
| 1 | `docker version` | Docker client and Engine versions |
| 2 | `docker info` | Docker Engine/system is responding |
| 3 | `docker run --rm hello-world` | Docker can pull and run a test container |
| 4 | `Copy-Item .env.docker.example .env.docker` | Creates the non-secret Compose settings file; if it already exists, skip and inspect it instead |
| 5 | `docker compose --env-file .env.docker config` | Validates resolved services, network, ports, environment, and volume |
| 6 | `docker compose --env-file .env.docker build` | Builds both application images from Dockerfiles |
| 7 | `docker images` | Shows the two named assignment images |
| 8 | `docker compose --env-file .env.docker up -d` | Starts the complete stack in detached mode |
| 9 | `docker compose --env-file .env.docker ps` | Shows app and API status and the published web port |
| 10 | `Invoke-WebRequest -UseBasicParsing http://localhost:8787/assignment` | Confirms the page responds over HTTP |
| 11 | `$sample = @{ requester = 'Demo Passenger'; category = 'Ride assistance'; description = 'Please confirm the pickup point.' } | ConvertTo-Json; Invoke-RestMethod -Uri http://localhost:8787/api/assignment/requests -Method Post -ContentType 'application/json' -Body $sample` | Creates a sample service request and returns its Pending record |
| 12 | `Invoke-RestMethod -Uri http://localhost:8787/api/assignment/requests` | Lists persisted requests and their current statuses |
| 13 | `docker compose --env-file .env.docker exec web node -e "fetch('http://request-api:8080/health').then(async r=>console.log(r.status,await r.text())).catch(e=>{console.error(e);process.exit(1)})"` | Proves the app container reaches the API by Compose service name |
| 14 | `docker network inspect humsafar-assignment-net` | Shows both containers on the user-defined network |
| 15 | `docker volume inspect humsafar-assignment-requests` | Shows the named persistent data volume |
| 16 | `docker compose --env-file .env.docker exec request-api python -c "import sqlite3; c=sqlite3.connect('/data/requests.sqlite3'); print(c.execute('select id,requester,status from service_requests').fetchall())"` | Shows the sample record inside the SQLite database on the volume |
| 17 | `docker compose --env-file .env.docker stop web` | Stops the app service |
| 18 | `docker compose --env-file .env.docker ps --all` | Shows running and stopped containers |
| 19 | `docker compose --env-file .env.docker start web` | Starts the app service again |
| 20 | `docker compose --env-file .env.docker logs --tail 50 web request-api` | Displays recent logs for both services |
| 21 | `docker compose --env-file .env.docker exec web node -e "console.log('REQUEST_API_URL=' + process.env.REQUEST_API_URL)"` | Inspects the app's internal service configuration |
| 22 | `docker stats --no-stream` | Shows a one-time resource-use snapshot |
| 23 | `docker inspect humsafar-assignment-web-1` | Inspects the Humsafar app container |
| 24 | `docker compose --env-file .env.docker up -d --force-recreate` | Recreates both containers while keeping the named volume |
| 25 | `Invoke-RestMethod -Uri http://localhost:8787/api/assignment/requests` | Confirms the same sample request remains after recreation |
| 26 | `docker compose --env-file .env.docker down` | Stops/removes containers and network while retaining the named volume |
| 27 | `docker volume inspect humsafar-assignment-requests` | Confirms the persistent volume was not deleted during cleanup |

The sample request can also be submitted and its status changed in the browser at `http://localhost:8787/assignment`. Capture that page with the returned request and status visible. Capture screenshots at a readable size, one or a few commands at a time, and place them beneath the command table in the assignment in the same sequence.

**Persistence safety:** `docker compose down` keeps the named volume. Do not run `docker compose down -v` until your instructor has accepted the persistence evidence, because `-v` deletes the request database.

## If Docker is not running

Start Docker Desktop, wait until its Engine is ready, then repeat steps 1–3. The command `docker version` must show both Client and Server sections before the build/run commands will work.

## Files added for this assignment

- `Dockerfile` builds the Humsafar web app image.
- `compose.yaml` defines the app, request service, network, health checks, and persistent volume.
- `docker/request-api/Dockerfile` and `docker/request-api/server.py` build/run the internal SQLite request service.
- `app/assignment/page.tsx` and `app/api/assignment/requests/route.ts` provide the coursework-only form, request list, status update, and API proxy.
- `scripts/start-container.mjs` starts the built Cloudflare-compatible app on `0.0.0.0` so Docker can publish it.
- `.env.docker.example` supplies a non-secret configurable host port.
