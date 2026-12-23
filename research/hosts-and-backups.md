# Which hosts and backups fit Chronos after graduation? (December 2026)

Research for [Which hosts and backups fit Chronos after graduation?](https://github.com/MatyasMayer/Chronos/issues/57), which feeds the decision [Where do data and files live?](https://github.com/MatyasMayer/Chronos/issues/18). It replaces the host half of the earlier [Where can a student host Chronos for free?](https://github.com/MatyasMayer/Chronos/issues/4) research (`research/free-hosting`, checked 2026-10-21), which predates the stack. Terms follow `GLOSSARY.md`. "Backup" is not in the glossary yet (see the proposals). "Snapshot" is avoided for backups because the glossary already uses it for the saved copy of a link Resource; restic calls its restore points snapshots, so that word appears only when quoting restic.

This document surfaces facts, costs and a recommendation. The decision stays with the owner in [Where do data and files live?](https://github.com/MatyasMayer/Chronos/issues/18).

## What this must satisfy

From the issues and `docs/adr/0002-postgres-over-sqlite.md`:

- One NestJS Docker image plus PostgreSQL 18 under Docker Compose, always on, because Web Push must fire at due times ([Which tech stack?](https://github.com/MatyasMayer/Chronos/issues/17)). Runtime-locked hosts such as Cloudflare D1 are no longer targets (ADR-0002).
- A few to a few dozen GB of file Resources, with Range downloads ([What can be kept offline, and how are file Conflicts resolved?](https://github.com/MatyasMayer/Chronos/issues/27)).
- No file version history, so **the Backup is the only undo** for a mistaken overwrite (same issue).
- One stable origin on a real domain with a direct `A` record ([How do passkeys and sessions work in an installed PWA?](https://github.com/MatyasMayer/Chronos/issues/32)).
- Nothing that depends on student-only benefits ([What's in v1 and in what order?](https://github.com/MatyasMayer/Chronos/issues/10)). So CTU storage, GitHub Student Pack credits and free student domains are out.
- Until Cut 5, deployment only has to work for the owner and may include manual steps (same issue). Backups and file storage are in Cut 1.

## How far to trust each claim

- **Doc:** read on the provider's or project's own page on **2026-12-23** (today). Where a price is shown I give the currency and whether the page says it includes VAT or IPv4.
- **Reported:** from a blog, news article or search summary. Not confirmed by the provider's own page.
- **Judgement:** my reasoning from the above, including every sizing and effort estimate.
- **Unverified:** I could not read a source, or the page was ambiguous. Collected in section 9.

**Nothing was signed up for, ordered or run.** No server was started. **Czech VAT of 21% is my own arithmetic** wherever a page showed a net price or a German 19% price; I could not switch the country selectors, so I give the page figure and the computed figure side by side. Exchange rates are the ECB euro reference rates for 2026-12-22: [USD 1.0690 per EUR](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-usd.en.html) and [CZK 24.435 per EUR](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/eurofxref-graph-czk.en.html).

## TL;DR

- **Oracle Always Free still fits the resources (2 OCPU, 12 GB, up to 200 GB disk, 10 TB egress a month) but is the least dependable host.** Oracle's page now says 2 OCPU / 12 GB where it used to say 4 / 24 (Doc for the number; Reported for the mid-June 2026 date and for there being no announcement). Idle reclaim is documented, and Chronos is the exact idle profile (Doc + Judgement). Reports say a Pay As You Go upgrade removes the reclaim risk, but Oracle's page does not say so (Reported).
- **The cheapest dependable paid VPS I could read is netcup VPS 500 G12.5: 2 vCore, 4 GB ECC RAM, 64 GB SSD, IPv4 and IPv6 included, about 7.15 EUR a month with Czech VAT on a 24-month contract** (Doc for the German-VAT price, computed for Czech VAT). Hetzner's cheap cost-optimized plans are listed at 5.99 EUR net with IPv4 but are marked "not available" today, and Hetzner has raised prices in 2026.
- **File storage: keep file Resources on the server disk behind a small `FileStore` interface in v1. Do not build the S3 adapter until the disk is too small.** Range with a strong `ETag` must be implemented by the app either way, because S3's `GetObject` documents no `If-Range`. Serving through the app also keeps one origin.
- **Backups: restic to Backblaze B2, one job that takes a `pg_dump -Fc` and then the file directory into the same restic run.** About 4 to 13 EUR a year for 50 to 150 GB. Of the tools I read, restic has a documented single-file restore, several keys per repository and the most recent release.
- **Total cost per year:** about **12 EUR** (Oracle, free host), about **97 EUR** (netcup), about **99 EUR** (Hetzner, if a cheap plan can be ordered; about 302 EUR if only the dearer plan can). Section 7.
- **Recommendation:** netcup VPS 500 G12.5 as the steady-state host, restic to B2, a `.cz` domain with only an `A` record. Oracle is a legitimate free start if the restore drill works, because the Backup is off-provider anyway. Section 8.

## 1. Compute needed

Nothing here was measured. Treat it as a starting size and measure on the real server.

| Part | Rough resident memory | Basis |
| --- | --- | --- |
| PostgreSQL 18, small data | 150 to 300 MB | Default `shared_buffers` is 128 MB; the docs suggest 25% of RAM only for a dedicated server with 1 GB or more. `work_mem` default 4 MB, `maintenance_work_mem` 64 MB (Doc: [PostgreSQL 18 resource settings](https://www.postgresql.org/docs/18/runtime-config-resource.html)). The total is Judgement. |
| NestJS plus Hocuspocus plus Prisma, one Node process | 200 to 400 MB | Judgement |
| Caddy | under 50 MB | Judgement |
| PDF text extraction (unpdf, pdf.js) | spikes of several hundred MB for large PDFs | unpdf's README: text extraction processes "all pages in one call", `maxImageSize` is unlimited by default, and a timeout does not stop parsing, so extraction belongs in a worker thread terminated after a deadline, in a container with a memory limit (Doc: [unpdf README](https://github.com/unjs/unpdf)). The size of the spike is Judgement. |
| restic during backup or prune | grows with repository size | The restic pages I read say nothing about memory. Run it at night. |
| OS, Docker, page cache | 300 to 500 MB | Judgement |

- **1 GB is too small**, which rules out Oracle's AMD Micro VMs (Doc: 1 GB). **2 GB would run but leaves no room for a large PDF plus a backup run. 4 GB is comfortable for one user.** All setups below have 4 GB or more (Judgement).
- **CPU:** two vCores are enough. The heavy work is bursty: text extraction, link fetching, the nightly restic run (Judgement).
- **Disk:** the OS, two images and Postgres need roughly 10 GB (Judgement). Hetzner's 40 GB plan therefore leaves about 25 GB for file Resources, too tight for "a few dozen GB". netcup's 64 GB leaves about 45 GB. Oracle's 200 GB leaves about 150 GB.

## 2. Hosts

All read on 2026-12-23. "Net" means the page says excluding VAT. Czech VAT is 21%, my arithmetic. Yearly figures are 12 times the monthly figure.

| Host and plan | Spec | Price as shown | Czech yearly | IPv4 | Notes |
| --- | --- | --- | --- | --- | --- |
| **Oracle Always Free, A1** | 2 OCPU, 12 GB, shared 200 GB boot and block storage, 10 TB egress a month | free | 0 | The page names a public IP only for the Micro shape; it states no count for A1 | Home region only, idle reclaim: 2.1 |
| **netcup VPS 500 G12.5** | 2 vCore x86, 4 GB ECC, 64 GB SSD, traffic flat rate | 24-month contract 7.03 EUR a month, 12-month 8.26, 1-month 9.50, all "incl. 19% VAT" (page default is Germany) | 24M **85.78 EUR**; 12M 100.79; 1M 115.92 (computed) | Included: "IPv4 + IPv6 Connectivity 0.00" (IPv6-only is 0.60 cheaper) | Set-up fee 0.00. The 24M page says "Minimum contract period 24 months, Billing period 24 months", so cash out may be about two years at once. |
| **netcup VPS 1000 G12.5** | 4 vCore, 8 GB ECC, 128 GB SSD | 24M 12.32 EUR a month incl. 19% VAT; 1M 16.68 | 24M 150.32 EUR (computed) | Included | Roomier option if files pass about 40 GB |
| **Hetzner Cost-Optimized CX23** | 2 vCPU x86, 4 GB, 40 GB NVMe, 20 TB | **5.99 EUR a month net**, labelled "Price incl. IPv4" | 86.97 EUR (computed) | Included | **Every cost-optimized plan on the page says "not available".** 40 GB disk is small. |
| Hetzner CAX11 (Arm) and CX33 | 2 vCPU 4 GB 40 GB; 4 vCPU 8 GB 80 GB | 6.49 and 8.99 EUR net | 94.23 and 130.53 (computed) | Included | Same unavailability |
| **Hetzner Regular Performance CPX22** | 2 AMD vCPU, 4 GB, 80 GB NVMe, 20 TB | **19.99 EUR net in Nuremberg**, 16.99 in Helsinki | 290.25 (NBG1), 246.69 (HEL1) (computed) | Labelled "Price incl. IPv4" | The page shows "currently unavailable" text on this product too; I cannot tell whether that is a template line or a real stock state. |
| OVHcloud VPS-1 | 2 vCores, 4 GB, 40 GB NVMe, weekly backup included, unlimited traffic | "From 3.81 EUR ex. VAT/month" (Irish-locale page) | about 55 (computed, indicative) | not stated | Commitment length and IPv4 not on the page I could read. VPS-2 (4 vCores, 8 GB, 75 GB): from 7.21 net. |
| DigitalOcean Basic 5 | 2 vCPU, 4 GB, 80 GB, 4 TB | "$24.00" a month, currency not named | 288 USD, about 269 EUR before any VAT | "Included at no extra cost" | VAT not stated ("taxes apply in some countries") |
| Vedos (formerly Wedos) VPS SSD, 2 modules | 4 GB, 1 CPU thread, 30 GB SSD | 329.96 CZK net a month, **399.25 CZK incl. 21% VAT** (16.68 EUR on the page), annual billing; +10% for monthly billing | 4,791 CZK, about 196 EUR | not stated | Czech provider, but 30 GB at this price is poor value; 4 modules (8 GB, 60 GB) is 798.50 CZK a month incl. VAT |
| Contabo Cloud VPS 4 | 4 vCPU, 8 GB, 100 GB SSD, unlimited traffic | "6.40" and "5.76" on the page, labelled "Including VAT" and "Excluding VAT" in an order that does not match the numbers; a 24-month price | not computed | "Dedicated IPv4 and IPv6 ... with every plan" | Could not tell which figure is which. Not in any total. |

Not readable: Scaleway and Vultr (HTTP 403), IONOS (shown to me in USD: "VPS M+ $14 a month, 2 vCores, 4 GB, 120 GB NVMe", VAT and IPv4 not stated).

### 2.1 Oracle Always Free

- **Doc** ([OCI Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)): A1 gives "1,500 OCPU hours and 9,000 GB hours per month ... For Always Free tenancies, this is equivalent to 2 OCPUs and 12 GB of memory." Block Volume is 200 GB in total for boot and block volumes, with five backups. Outbound transfer is 10 TB a month. Always Free compute and block volumes must be created in the home region.
- **Doc, idle reclaim:** "Idle Always Free compute instances may be reclaimed by Oracle." An instance is idle if, during 7 days, CPU 95th percentile is below 20%, network is below 20% and, for A1 only, memory is below 20%.
- **Judgement:** a single-user Chronos on 12 GB is far below all three thresholds (20% of 12 GB is 2.4 GB). Reclaim is the expected state, not an edge case.
- **Doc, Pay As You Go:** "Oracle does not charge for Always Free resources after you upgrade, and will only charge you for resource usage above the Always Free limits." The page does not say upgraded tenancies are exempt from reclaim. **Reported** ([one first-hand account, July 2026](https://draft-publish.com/articles/is-oracle-clouds-free-tier-still-worth-it-in-2026--0c75b5b7)): PAYG instances are exempt from idle reclaim. I found no Oracle page saying so.
- **Reported, the halving** ([DEV Community](https://dev.to/tinyvpslab/oracle-free-tier-limits-2026-the-a1-halving-15ki), citing two archive captures of Oracle's page dated 5 and 12 June 2026, and InfoQ for an effective date of 15 June 2026): the allowance fell from 4 OCPU / 24 GB with no announcement. The same article says Oracle's price list and service descriptions still mention 3,000 OCPU hours for paid tenancies, so Oracle's own pages disagree. For Chronos, 2 / 12 is plenty. The point is that Oracle changed the terms silently once.
- **Reported, sign-up:** "transaction could not be processed" at the card step with no explanation, prepaid and virtual cards usually rejected, success on the second try for that author (first-hand for one person, second-hand for the fixes). "Out of host capacity" is described in search summaries of Oracle's pages as "a temporary lack of Always Free shapes in your home region"; the FAQ itself returned HTTP 403 to me, so that is Reported.
- **Doc, trial rule:** if a Free Trial account is over 20 GB of Object Storage when the trial ends, all objects are deleted. Irrelevant unless Object Storage is used.
- **Reported:** the free-tier FAQ says accounts idle for 30 days or more "may be deemed abandoned" (the DEV Community article above). I did not read the FAQ.

### 2.2 netcup

- **Doc** ([netcup VPS page](https://www.netcup.com/en/server/vps), and the 24-month product pages for [VPS 1000](https://www.netcup.com/en/server/vps/vps-1000-g12.5-iv-24m-eu) and [VPS 500](https://www.netcup.com/en/server/vps/vps-500-g12.5-iv-24m-eu)): prices are shown "incl. 19% VAT" for Germany. The country selector lists Czech Republic at 21%, which I could not switch. Contract choices are 1, 12 and 24 months (the page advertises -13% and -26%). "Networking: IPv4 + IPv6 Connectivity 0.00". Set-up fee 0.00. Snapshots and remote console are listed as features.
- **Judgement:** the 24-month commitment is the real cost of the cheap price. The 1-month price (about 115.92 EUR a year with Czech VAT, computed) is the no-lock-in fallback and is still cheaper than the dearer Hetzner plan.
- The VPS is x86 with ECC memory, so Docker images need no Arm builds (Judgement).
- Not checked: stock, network location (the page offers "Europe, no preference"), uptime record.

### 2.3 Hetzner

- **Doc** ([cost-optimized](https://www.hetzner.com/cloud/cost-optimized/), [regular performance](https://www.hetzner.com/cloud/regular-performance/)): prices are "excl. VAT" and labelled "Price incl. IPv4". Every cost-optimized plan carries "not available" and "This product is currently unavailable. Please check back later." The page also says the number of servers in the plan is limited. The page has a "Country (VAT)" selector that includes the Czech Republic; I did not use it.
- **Doc:** the Hetzner [statement of 23 February 2026](https://www.hetzner.com/pressroom/statement-price-adjustment) announces price changes from 1 April 2026 for existing products and new orders, with no amounts.
- **Reported:** a second adjustment on 15 June 2026 (CX23 3.99 to 5.49 EUR before IPv4, CX33 6.49 to 8.49, CAX11 4.49 to 5.99), from a search summary of Northflank and the Hetzner docs. The Hetzner price-adjustment docs page returned HTTP 404 to me, so I could not confirm it. The current 5.99 EUR for CX23 matches 5.49 plus 0.50 for IPv4.
- **Doc** ([billing FAQ](https://docs.hetzner.com/cloud/billing/faq/)): server backups cost 20% of the server price with 7 slots; Primary IPv6 is free; only outgoing traffic is billed. Hetzner provides no backups or snapshots for volumes ([volumes overview](https://docs.hetzner.com/cloud/volumes/overview/)). I could not find the volume price per GB.
- **Judgement:** Hetzner's Backup service sits in the same account as the server, so it is not an off-provider Backup. At visible prices Hetzner is dearer than netcup for 4 GB unless the cost-optimized plans come back.

## 3. Domain and HTTPS

- **Yearly domain cost (Doc, 2026-12-23):**
  - **`.cz` at Vedos (formerly Wedos):** 160 CZK net for registration and for renewal; 193.60 CZK with 21% VAT (computed), **about 7.92 EUR** ([Vedos price list](https://vedos.hosting/domeny/cenik/)).
  - `.cz` at Forpsi: 170 CZK net first year, **199 CZK net on renewal (240.79 CZK incl. VAT, about 9.85 EUR)**. `.eu` renewal 204.49 CZK incl. VAT; `.com` renewal 411.40 CZK incl. VAT ([Forpsi](https://www.forpsi.com/domain/)).
  - `.com` at Porkbun: $11.81 for registration and renewal, free WHOIS privacy, VAT not stated, about 11.05 EUR. `.eu`: $5.88 ([Porkbun](https://porkbun.com/products/domains)).
  - Cloudflare Registrar says prices are "at or below what registries and ICANN charge us" and gives no price on its page ([Cloudflare Registrar](https://www.cloudflare.com/products/registrar/)). Not priced. Namecheap and the Cloudflare TLD price table returned HTTP 403.
- **Judgement:** a `.cz` at a Czech registrar is the cheapest stable choice I could price. Automatic renewal and a payment card that outlives graduation matter: a lapsed domain is an outage and orphans every passkey (from [How do passkeys and sessions work in an installed PWA?](https://github.com/MatyasMayer/Chronos/issues/32)). Promotional first-year prices differ from renewal, so compare renewals.
- **One origin, direct `A` record (Judgement, from the findings in issue 32):**
  - Keep DNS at the registrar or anywhere that answers a plain `A` record. **No CNAME to another domain and no Cloudflare proxy**: issue 32 reports that WebKit caps server-set cookies at 7 days on a CNAME to another registrable domain, and that Cloudflare may trigger it.
  - **Publish an `A` record only, no `AAAA`.** Issue 32 reports the same cap on mixed IPv4 and IPv6, and with both records a browser may use different address families for the page and the API on one name. One owner does not need IPv6 reachability. So an IPv4 address must be part of the plan: netcup, Hetzner and DigitalOcean include it (Doc); the Oracle A1 page does not state it (Unverified).
  - App, API, WebSocket and file downloads all on that one origin (section 4).
- **HTTPS (Doc):** Caddy obtains and renews certificates automatically from Let's Encrypt, with ZeroSSL as fallback, when the `A` record points at the server and ports 80 and 443 are reachable; its data directory must persist ([Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)). Let's Encrypt is free and allows 5 certificates per identical set of names per 7 days, so repeated rebuilds that re-request a certificate can lock you out for a week ([rate limits](https://letsencrypt.org/docs/rate-limits/)). Keep the Caddy data in a named volume.
- **HTTPS cost:** 0 EUR.

## 4. File storage: server disk or S3-compatible

### Facts about S3-compatible stores (Doc, 2026-12-23)

- **Range:** R2 implements `Range` and `PartNumber` on `GetObject` ([R2 S3 API](https://developers.cloudflare.com/r2/api/s3/api/)). The AWS `GetObject` reference lists `Range` and the conditional headers `If-Match`, `If-None-Match`, `If-Modified-Since`, `If-Unmodified-Since`, but **no `If-Range`** ([AWS GetObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html)). The R2 `GetObject` table lists the same four conditionals and no `If-Range`. Backblaze's S3 page does not mention Range ([B2 S3-compatible API](https://www.backblaze.com/docs/cloud-storage-s3-compatible-api)), so for B2 it is Unverified. Garage lists `GetObject` as implemented, says its compatibility lists "may be outdated or inexact", and says that for a serious decision "you must make your own tests" ([Garage](https://garagehq.deuxfleurs.fr/documentation/reference-manual/s3-compatibility/)).
- **Presigned URLs:** B2 supports presigned `GET` and `PUT` but not browser `POST` uploads. The R2 page I read does not mention presigned URLs (Unverified for R2 here).
- **R2 gaps:** tagging, ACLs, object lock and versioning are not implemented, and replacing a multipart part loses the old one if the new upload fails.
- **MinIO:** the community repository was **archived on 25 April 2026** with "THIS REPOSITORY IS NO LONGER MAINTAINED" ([MinIO](https://github.com/minio/minio)). It is no longer a safe test double for an S3 adapter. Garage is an alternative; I did not check its stability or Range handling.
- **ETag:** AWS describes it as "an opaque identifier assigned by a web server to a specific version of a resource". Whether it is a content hash depends on how the object was uploaded; the earlier research notes it is not for multipart uploads, which I did not re-verify on a provider page.

### Range with a strong ETag (Judgement)

- [How do large Offline copies work in a PWA?](https://github.com/MatyasMayer/Chronos/issues/28) needs a **strong `ETag` and `If-Range`** so a half-downloaded file is never stitched to a newer revision, `Range` answered with `206`, no compression and `Cache-Control: no-transform`.
- Because stores either lack `If-Range` or do not document it, **the app must implement `If-Range` itself** and build the `ETag` from the Resource id and revision (or a SHA-256 stored at upload), never from the value the store gives. With a disk store this is a `createReadStream({ start, end })`. With an S3 store the app maps the client range onto a `GetObject` range.
- **Serving through the app keeps one origin.** A presigned URL to a bucket is a second origin, which fights the single-origin rule of issue 32 and the "never the service worker route" rules in [How do PPTX Resources open offline?](https://github.com/MatyasMayer/Chronos/issues/31). Egress then goes through the VPS: netcup says "traffic flat rate", Hetzner includes 20 TB (Doc).
- **Do not put the Cloudflare proxy in front of uploads.** The free plan's 100 MB request-body cap (earlier research, checked 2026-10-21, not re-read) would block slide decks.

### Resumable upload (Judgement, from Doc)

- **Own protocol, tus-like:** a create call carrying the base revision (needed for Conflict detection), `PATCH` with an offset, `HEAD` to learn the offset, finalise on the last byte. The server writes to a temporary file on the same disk and renames it into place.
- **Or the tus server package:** it ships a file store and an S3 store and "can be used with any server-side framework"; its README shows a Fastify example and mentions neither Nest nor Express. The S3 store lacks the Checksum and Concatenation extensions ([tus-node-server](https://github.com/tus/tus-node-server)). Whether it fits a Nest controller cleanly is Unverified.
- **Direct-to-bucket multipart with presigned URLs is the wrong shape here:** it needs CORS and a second origin, and the server only learns of completion through a callback, which complicates the base-revision check.

### Disk against S3 (Judgement)

| | Server disk | S3-compatible |
| --- | --- | --- |
| Cost | In the VPS price: 64 GB (netcup), 200 GB (Oracle) | B2 about $6.95/TB/month; R2 $0.0185/GB/month from 2027-01-01 (section 5) |
| Range, strong `ETag` | Trivial | The app still does `If-Range`; one more hop |
| Consistency with the database | One machine, one Backup job | A second place that can drift from the database |
| What it adds | Nothing | Room beyond the VPS disk; files survive loss of the VPS |
| Backup | restic reads the directory | One copy; a second bucket or provider is still needed to be a Backup |

- **Recommendation:** disk first. The only reason to make S3 the primary store is running out of VPS disk, and then a bigger plan (netcup VPS 1000, 128 GB, about 150 EUR a year) or a block volume is the simpler step.
- **What "pluggable" would cost (rough estimates, Judgement):** a `FileStore` interface (`put(stream)`, `get(range)`, `stat`, `delete`, `exists`) plus a disk adapter is small and is worth writing in Cut 1 for tests alone. An S3 adapter with multipart upload, range reads and error mapping is a few days. The recurring cost is testing against more than one S3 implementation: R2, B2 and Garage each have gaps, and MinIO is gone as the easy local test double. A Google Drive adapter costs most (OAuth, and refresh tokens that expire after 7 days for apps left in "Testing", from the earlier research). Build the interface and the disk adapter now; write the S3 adapter when the disk is full.

## 5. Backups

### What is protected

- **Chronos keeps no file version history**, so a mistaken overwrite is undone only by an older Backup ([What can be kept offline, and how are file Conflicts resolved?](https://github.com/MatyasMayer/Chronos/issues/27)). **How far back that goes is the retention policy**, and it is the owner's decision. The backup interval sets the finest undo: a file replaced at 14:00 and overwritten again at 15:00 is gone if the only Backup runs at 03:00 (Judgement).
- Offline copies on devices are not Backups. A device holding a newer revision than a restored server is a case the sync design must handle (section 8).

### Tools compared

| | restic | Kopia | rclone (sync, crypt) | pg_dump only | WAL archiving (base backup plus WAL) |
| --- | --- | --- | --- | --- | --- |
| What it is | Deduplicating, encrypting backup program | Same family, with a UI and server mode | File copier; `sync` mirrors | Logical dump of the database | Physical backup plus a continuous log, point-in-time recovery |
| Encryption (Doc) | AES-256 in counter mode, authenticated with Poly1305-AES; scrypt-derived keys; several passwords possible ([restic design](https://restic.readthedocs.io/en/stable/100_references.html)) | AES-256 or ChaCha20; one password per repository ([Kopia features](https://kopia.io/docs/features/)) | `crypt`: XSalsa20 and Poly1305 for content, AES-EME for names; file sizes, modification times and directory structure stay visible ([rclone crypt](https://rclone.org/crypt/)) | None; encrypt before upload | None built in |
| Backends (Doc) | S3 and compatible, B2, SFTP, REST server, rclone; restic recommends the B2 S3 API ([restic backends](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html)) | S3, B2, Azure, GCS, WebDAV, SFTP; "Rclone support is experimental" | Many | Any file store | A file store and a command |
| Retention | `forget` then a separate `prune`, with `--keep-*` policies ([restic repos](https://restic.readthedocs.io/en/stable/045_working_with_repos.html)) | Policies on snapshots, automatic maintenance | None: `sync` makes the "destination ... match source, including deleting files"; test with `--dry-run` ([rclone sync](https://rclone.org/commands/rclone_sync/)) | Your own script | Your own script; WAL accumulates |
| Single-file restore (Doc) | `restic restore SNAPSHOT --target DIR --include PATH`, `restic mount`, `restic dump` ([restic restore](https://restic.readthedocs.io/en/stable/050_restore.html)) | Mount a snapshot or selectively restore | Copy the file back if still there | `pg_restore` can pick items from a custom-format archive | Whole cluster only |
| Integrity check | `restic check`; `--read-data-subset` reads part of the packs per run | Built in | not read | `pg_restore --list` | Monitoring is on you |
| Latest release (GitHub API, 2026-12-23) | **v0.20.0, 2026-11-19** | v0.23.1, **2026-06-16** | v1.76.1, 2026-12-09 | n/a | pgBackRest v2.60.2, 2026-12-21 (its README does not name PostgreSQL 18; it says it supports "the five supported versions") |

- **`rclone sync` is a mirror, not a Backup**: a deleted or overwritten file propagates on the next run (Doc). It is acceptable as a transport under restic (the `rclone:` backend), not on its own.
- **Kopia** is credible and has a UI, but its last release is six months old, it allows one password per repository and its rclone support is experimental (Doc). Judgement: restic wins on documented single-file restore, multiple keys and a recent release. I ran neither.
- **`pg_dump`** is the right first tool for a database this size. Doc ([pg_dump](https://www.postgresql.org/docs/18/app-pgdump.html)): it "makes consistent exports even if the database is being used concurrently" and does not block readers or writers. The page also says "except in simple cases, pg_dump is generally not the right choice for taking regular backups of production databases". The custom format (`-Fc`) is compressed and lets `pg_restore` select items. Restore into the same or a newer major version.
- **WAL archiving** gives point-in-time recovery at a price: a continuous archive that must be monitored, storage that grows, and a `pg_wal/` directory that can fill the disk and stop the database if archiving fails (Doc: [continuous archiving](https://www.postgresql.org/docs/18/continuous-archiving.html)). Judgement: for one owner whose data is mostly Tasks, Events and Notes, losing the last few hours is acceptable and a `pg_dump` every few hours costs almost nothing. Skip WAL archiving in v1; revisit if the owner wants to lose minutes, not hours.

### Keeping the database and the files consistent (Judgement)

The database holds Resources and their revisions; the files hold their contents. Backups taken at two different moments can point at a file that no longer exists.

1. **Never overwrite a file in place.** Store contents under an immutable key such as `RESOURCE_ID/REVISION`, as the Offline copy layout in [How do large Offline copies work in a PWA?](https://github.com/MatyasMayer/Chronos/issues/28) already proposes for devices. An upload writes a new blob, then commits the new revision in the database.
2. **Delete replaced and removed blobs late.** A delay of at least two Backup intervals (for example 2 days) guarantees that any blob a database dump refers to is still on disk when the files are read.
3. **One job, fixed order:** (a) `pg_dump -Fc` to a file on disk, check its exit code and run `pg_restore --list` on it; (b) `restic backup` of the dump file and the files directory **in one run**. One restic snapshot then holds a matched pair. Blobs written after step (a) are orphans in the snapshot, which is harmless. The reverse order risks a dump that refers to blobs missing from the file copy.
4. **Do not pipe `pg_dump` into `restic backup --stdin`.** The restic docs say "Restic cannot detect if data read from stdin is complete or not", and that piping "will mask errors from the command, leading to corrupted backups" (Doc: [restic backup](https://restic.readthedocs.io/en/stable/040_backup.html)). Write the file first.
5. **Include a manifest** (resource id, name, revision, size, SHA-256) in each Backup, so one file can be found and verified without loading the dump.
6. **Side effect of step 2:** a delay of a couple of days is a small de facto undo, which the owner ruled out on storage cost. It exists for consistency, not as history. The owner should say whether the blobs of a keep-one Conflict resolution follow the same schedule.

### Retention, price and encryption

- **Proposed retention (owner to set):** daily; keep 7 daily, 4 weekly, 6 monthly (`restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune`). A mistaken overwrite is then recoverable for about 6 months, at coarser steps further back. Files rarely change, so deduplication keeps the repository near the size of unique data. A weekly `restic check --read-data-subset=5%` covers the whole repository over about 20 weeks without one large read.
- **Where Backups go: a different provider from the host.**

| Target | Price as shown, 2026-12-23 | 50 GB and 150 GB per year |
| --- | --- | --- |
| **Backblaze B2** ([pricing](https://www.backblaze.com/cloud-storage/pricing)) | "Starts at $6.95 / TB / mo", first 10 GB free, "Free 3x monthly egress" then $0.01/GB, "Class A, B, and C API calls are free for pay-as-you-go customers", no minimum file size or duration fees. Currency and VAT not stated; the footer reads 2024 | about $3.34 (3.12 EUR, 3.78 with 21% VAT) and $11.68 (10.92 EUR, 13.22 with VAT) |
| Cloudflare R2 ([pricing](https://developers.cloudflare.com/r2/pricing/)) | **Standard $0.0185/GB-month from 2027-01-01**, 10 GB-month free, free egress, Class A $4.50 and Class B $0.36 per million. Existing pay-as-you-go subscriptions stay at $0.015 until 2027-03-15. Infrequent Access $0.01/GB, 30-day minimum, no free tier. Page modified 2026-12-15 | $8.88 and $31.08 |
| Hetzner Storage Box BX11 ([page](https://www.hetzner.com/storage/storage-box/)) | 3.20 EUR a month net for 1 TB, 10 snapshots; restic, rclone, SFTP and Borg supported. A one-time set-up fee is listed without an amount in the text I read | 46.46 EUR with VAT either way. Same company as a Hetzner host, so not off-provider there. Cheaper than B2 only above roughly 600 GB. |
| Hetzner Object Storage ([page](https://www.hetzner.com/storage/object-storage/)) | 6.49 EUR a month net including 1 TB storage and 1 TB egress | 94.23 EUR with VAT. Minimum too large. |
| Wasabi ([page](https://wasabi.com/cloud-storage-pricing)) | $7.99/TB/month, minimum charge tied to 1 TB, 90-day minimum duration | At least about $96. Excluded. |
| Oracle Object Storage | 20 GB free (Doc) | Same provider as an Oracle host, so no separation |
| The owner's Windows PC | free | An optional extra offline copy (`restic copy` from the bucket, or a second repository). Missing whenever the PC is off. |
| Scaleway | page returned HTTP 403 | Unpriced |

- **Encryption:** restic encrypts before upload, so the provider sees only ciphertext (Doc). The repository password and the bucket key must live **off the server** (the owner's password manager), or the Backup is useless after losing the VPS.
- **Deletion protection:** B2's object lock and key capabilities were not checked, and R2 does not implement object lock (Doc). If the provider offers a write-without-delete key, use it on the server and run `forget --prune` from a separate key the owner holds. Verify this before relying on it (Unverified).
- **Monitoring (Judgement):** the commonest failure is a Backup that stops silently. The job should record its last success in the database so Settings can show "last Backup: 03:12, 41 GB" and warn after 36 hours.

## 6. What a restore looks like

### Whole server lost (Judgement)

Keep **off the server**: the restic password and bucket key, the Compose files and the env file, the registrar login, and the passkey recovery codes from issue 32.

1. Create a new VPS of the same plan, install Docker. A new IPv4 address is expected.
2. Point the domain's `A` record at the new address (lower the TTL beforehand if possible). **Keep the same domain**: a new domain orphans every passkey.
3. Start Caddy alone to get a certificate. Use the Let's Encrypt staging endpoint while testing; production allows 5 certificates per identical name set per 7 days.
4. `restic restore latest --target /restore`. This brings back the dump, the manifest and the files from one matched run.
5. Start an empty PostgreSQL 18 container and run `pg_restore -d chronos /restore/chronos.dump` (same or newer major version).
6. Move the files directory into place. Run a check that compares the manifest with the database (each resource id and revision against the files on disk).
7. Start the app. Sessions are database rows (the recommendation of issue 32), so they return. Devices reconnect.
8. Run one Backup straight away, so the new server has its own.

### One file back (Judgement, `--include` is Doc)

1. Find the Resource: read the manifest of the Backup you want (`restic ls`, `restic dump`), or restore the dump into a scratch database and look it up.
2. `restic restore SNAPSHOT --target /tmp/r --include /files/RESOURCE_ID/REVISION`.
3. Attach it as the new contents of the Resource. **No such command exists yet.** A server admin command, or a screen that attaches an old file as a new revision, is a spec change.

### Practice (Judgement)

Do one full restore on a scratch VPS or local Docker before relying on the Backup, and again after each major change (PostgreSQL major upgrade, change of provider). Run a quarterly single-file restore.

## 7. Total cost per year for three setups

Assumptions: Czech VAT 21%, prices as read on 2026-12-23, ECB rates of 2026-12-22. A 50 GB Backup repository (30 GB of files plus dumps and history), with a 150 GB sensitivity. B2's page does not say whether VAT applies, so I added 21% as the worst case. All yearly figures are my arithmetic.

| | **A. Oracle Always Free (upgraded to Pay As You Go) plus B2** | **B. netcup VPS 500 G12.5 plus B2** | **C. Hetzner plus B2** |
| --- | --- | --- | --- |
| Host | A1, 2 OCPU, 12 GB, 200 GB. **0.00 EUR** within the free limits; set a budget alert | 2 vCore, 4 GB ECC, 64 GB SSD, 24-month contract. **85.78 EUR** | CX23 (2 vCPU, 4 GB, 40 GB): **86.97 EUR**, but currently "not available". If only CPX22 (2 vCPU, 4 GB, 80 GB, Nuremberg) is orderable: **290.25 EUR** |
| IPv4 | Not stated for A1 (Unverified) | Included | Included |
| Domain (`.cz`, Vedos) | 7.92 EUR | 7.92 EUR | 7.92 EUR |
| Backups, B2, 50 GB | 3.78 EUR | 3.78 EUR | 3.78 EUR |
| **Total per year, 50 GB** | **11.70 EUR** | **97.48 EUR** | **98.67 EUR** (301.95 with CPX22) |
| Total with 150 GB of Backups | 21.14 EUR | 106.92 EUR | 108.11 EUR (311.39 with CPX22) |
| Larger-disk variant | not needed | VPS 1000 G12.5 (128 GB, 8 GB): host 150.32 EUR, total **162.02 EUR** (171.46 with 150 GB) | CX33 (80 GB) 130.53 EUR host if orderable |
| Main risk | Reclaim and silent policy change by Oracle; sign-up and capacity problems | 24-month commitment, possibly billed up front | Plans not orderable; price rises in 2026 |
| Restore | Same procedure as section 6 | Same | Same |

- **Cash-flow note:** netcup's 24-month page says "Billing period 24 months", so the first payment may be about 172 EUR (168.72 EUR at 19%, 171.56 EUR at 21%, computed), not 7 EUR. The 12-month option is 100.79 EUR a year with Czech VAT (computed). Unverified until the order page.
- **Not in the totals:** card and currency-conversion fees, and any Hetzner volume.
- **Excluded on purpose:** Cloudflare Workers with D1 (ADR-0002); Render and Supabase free tiers (earlier research, not re-read); CTU-provided storage and student credits (the rule of issue 10); personal Google Drive (15 GB shared with the account, from the earlier research, not re-read).

## 8. Recommendation

1. **Host: netcup VPS 500 G12.5 on a 24-month contract** for steady state, about 86 EUR a year. It has 4 GB of ECC RAM, included IPv4, none of the silent-policy risk of Oracle, and is cheaper than Hetzner while the Hetzner cost-optimized plans are unavailable. Take VPS 1000 if files will pass about 40 GB. If paying about two years at once is a problem, the 12-month plan is about 15 EUR a year dearer.
2. **Oracle Always Free is acceptable as a free start** if sign-up and an A1 launch work, with a Pay As You Go upgrade and a budget alert. It is acceptable only because the Backup is off-provider and the restore has been practised, so losing the VM costs a day, not the data. **Do not treat "Always Free" as a promise**: Oracle halved A1 once without notice.
3. **Domain:** a `.cz` at a Czech registrar, automatic renewal, `A` record only: no CNAME, no proxy, no `AAAA`. About 8 EUR a year.
4. **Files:** server disk behind a `FileStore` interface. The app answers Range and `If-Range`, with a strong `ETag` from Resource and revision, and takes resumable uploads. No S3 adapter in v1.
5. **Backups:** restic to Backblaze B2. One job: `pg_dump -Fc`, check it, then `restic backup` of the dump, the manifest and the files directory. Immutable blob keys, delayed deletion. Retention 7 daily, 4 weekly, 6 monthly. Password and keys off the server.
6. **Open question for the sync work:** after a restore, the server revision numbers can be lower than those on a device. [How much works offline, and how does sync work?](https://github.com/MatyasMayer/Chronos/issues/16) must say what a device does when the server revision is older than its own. Not researched here.

### Proposed conclusions

- **ADR:** Chronos deploys as one Linux VM running the Docker Compose stack plus Caddy, on a plain `A` record for a domain the owner registers and renews. Oracle Always Free is allowed only as a free start with an off-provider Backup, never as the only copy. (Compatible with ADR-0002. It supersedes the Workers and D1 option in the earlier [Where can a student host Chronos for free?](https://github.com/MatyasMayer/Chronos/issues/4) research, which ADR-0002 already ruled out.)
- **ADR:** file Resources are stored on the server disk behind a `FileStore` interface; an S3-compatible adapter waits until the disk is too small. The app, not the store, answers Range and `If-Range`.
- **ADR:** the Backup is restic to an S3-compatible bucket at a different provider than the host, taking `pg_dump -Fc` and the file directory in one job, encrypted with a key kept off the server, with a retention the owner sets (proposed 7 daily, 4 weekly, 6 monthly). It extends the "scheduled `pg_dump`" line in ADR-0002 and does not contradict it.
- **Glossary term:** **Backup**: a restorable, encrypted copy of the database and every file Resource, kept at a different provider from the host, and the only way to undo an overwritten or deleted file. Avoid: Snapshot (already means a saved copy of a link), Sync, Mirror.
- **Spec change:** file contents are stored under immutable keys per revision; replaced and removed contents are deleted only after a delay of at least two Backup intervals.
- **Spec change:** file downloads answer `Range` with `206`, send `Accept-Ranges` and a strong `ETag` built from Resource and revision, handle `If-Range`, are not compressed and carry `Cache-Control: no-transform`.
- **Spec change:** file upload is resumable (offset-based, tus-like) and carries the base revision for Conflict detection.
- **Spec change:** Settings shows the last successful Backup and its age, and warns when it is overdue.
- **Spec change:** a server command or screen restores the contents of a Resource from an older Backup as a new revision, and each Backup carries a manifest (resource id, name, revision, size, SHA-256).
- **Spec change:** the domain is published with an `A` record only (no `AAAA`, CNAME or proxy), and Cut 1 is not done until a restore drill from section 6 has passed.

## 9. What I could not verify

- **Nothing was ordered or signed up for.** I could not check real availability of any plan: netcup VPS 500, Hetzner CX23 and CPX22, or Oracle A1 in the owner's home region. I could not tell whether the "currently unavailable" text on the Hetzner regular plans is a real stock state.
- **Czech VAT:** every VAT-inclusive Czech figure is a net price multiplied by 1.21, or a 19% price divided by 1.19 and multiplied by 1.21. netcup showed German 19%. Hetzner, OVHcloud, the Vedos domains and Forpsi (exclusive column) showed net prices. Whether each provider charges Czech consumers 21% was not read, and for Backblaze and DigitalOcean the pages do not say.
- **Pages I could not read:** the Oracle free-tier FAQ and price list (403 and not attempted), the Hetzner price-adjustment docs (404), Scaleway, Vultr, Namecheap and the Cloudflare TLD price table (403), the R2 presigned-URL page, the Backblaze detail on Range, ETag and part size, the Hetzner volume price and the Storage Box set-up fee.
- **Contabo and IONOS** prices were ambiguous or in USD, and the OVHcloud "from" price has unstated commitment and IPv4. None are in a total.
- **The Oracle reclaim exemption for Pay As You Go** is a blog claim. **The A1 halving date** is from article captures, not an Oracle announcement.
- **The Hetzner price rise of 15 June 2026** is reported only.
- **Memory, CPU and disk figures are estimates**, not measurements. In particular I do not know how much RAM a very large PDF needs in unpdf, or how much RAM `restic prune` needs on a real repository.
- **The B2 page** shows no currency and no date; its footer reads 2024. B2 `Range`, R2 `If-Range` and presigned URLs, and Garage `Range` are not confirmed. Whether an S3 `ETag` is a content hash for multipart uploads was not confirmed on a provider page.
- **restic, Kopia and rclone were not run.** Single-file restore and encryption are from their documentation. Kopia was read on one page only. WAL-G and Barman were not looked at; pgBackRest only through its README.
- **Sync after a restore** (a device revision ahead of the server) is flagged, not researched.
- **netcup 1-month prices** (9.50 and 16.68 EUR) are inferred from the advertised -13% and -26% steps (9.50 times 0.87 is 8.27; times 0.74 is 7.03). The 1-month product pages returned HTTP 404 to me, so they were not read. The 12-month and 24-month figures were read on the overview and product pages.
