# InstaHMS Bridge Sidecar (Optional Add-on)

Tiny standalone HTTP service (~30 MB RAM) that fetches patient **identifiers only** (`mrn`, `patientName`, `age`, `gender`) from InstaHMS using a dedicated read-only service account.

- Keeps hospital-specific InstaHMS logic completely separate from core ClarityMDT.
- Shared by **both ClarityMDT and IRLog** over the internal Docker network.
- **No `.env` required** — configure the bridge URL, token, InstaHMS URL, and read-only credentials in ClarityMDT under **Settings → Admin → HMS Bridge**. ClarityMDT automatically pushes the config to this container (and re-pushes if the container restarts).

## Deploy
1. Find the Docker network shared by `clarity-nginx`, ClarityMDT, and IRLog:
   ```bash
   docker network ls
   ```
2. Start the sidecar on that network:
   ```bash
   CLARITY_DOCKER_NETWORK=<your_network_name> docker compose up -d --build
   ```
3. In ClarityMDT **Settings → Admin → HMS Bridge**:
   - Toggle **Enable Server HMS Bridge** ON
   - Bridge URL: `http://instahms-bridge:4100`
   - Shared Token: any strong secret string
   - InstaHMS Base URL: `http://192.168.10.12`
   - Username / Password: your read-only InstaHMS service account
   - Click **Save & Sync Bridge**

## IRLog Usage
Call the sidecar from IRLog's **backend** (not browser):
```http
GET http://instahms-bridge:4100/patient?mrn=12345&app=irlog
Authorization: Bearer <shared_token>
X-Client-App: irlog
```
Passing `app=irlog` strips honorific titles (`Mr.`, `Mrs.`, `Dr.`, etc.) and strips the `SN000...` prefix to match IRLog's existing format.
