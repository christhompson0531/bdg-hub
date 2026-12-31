# BDG Free-Tier Lead Sources & Discovery Playbook

Living tracker of active zero-cost / free-tier lead sources in `bootpie-bridge/bdg_source_expander.py`, queued sources to add next, and how to continuously discover new ones.

---

## 1. Active Free-Tier Sources (Running Now)
| Source | Cost / Quota | Target Campaign(s) | Notes |
|---|---|---|---|
| **OpenStreetMap Overpass** | `$0` (no key) | `bdg-us-industrial`, `bdg-local`, `bdg-usa-heartland` | Rotates 48 metro×vertical tiles; 30d cooldown on saturation |
| **Federal CMS NPI Registry** | `$0` (no key) | `bdg-medical-dental` | Independent Orthodontists, Endodontists, Dentists, etc. across 15+ states |
| **Socrata: TX TDLR Contractors** | `$0` (`data.texas.gov`) | `bdg-us-industrial` | Commercial HVAC / Electrical LLC/Inc licenses (`7358-krk7`) |
| **Socrata: Chicago Business Licenses** | `$0` (`data.cityofchicago.org`) | `bdg-usa-heartland` | Active 2026 business DBAs (`r5kz-chrr`) |
| **Socrata: NY Active Corporations** | `$0` (`data.ny.gov`) | `bdg-us-industrial` | Active NY corporate entities (`n9v6-gdp6`) |
| **Socrata: LA Active Businesses** | `$0` (`data.lacity.org`) | `bdg-local` | Active Los Angeles businesses (`6rrh-rzua`) |
| **USASpending Federal Contractors** | `$0` (`api.usaspending.gov`) | `bdg-us-industrial` | US small-to-mid awardees (`$25k–$500k`), paginated |
| **Google Places API (New)** | `$200/mo` free credit | `bdg-us-industrial`, `bdg-medical-dental` | Hard-capped at `100/day` · `2,800/mo` in `.places_quota.json` |
| **Brave Search API** | `990/mo` free tier | Dynamic across scouts + expander | Shared `.brave_quota.json` ledger; auto-resets on 1st |

---

## 2. Next Queue to Add (High-ROI Free Tiers)
1. **TomTom Search / POI API** — `2,500 calls/day` (`75,000/mo` free) for local business POIs + website URLs across US industrial corridors.
2. **Tavily Search API** — `1,000 searches/mo` recurring free tier as automatic email-lookup fallback when Brave hits `990/mo`.
3. **Foursquare Places API** — Free developer tier (`~10k+/mo`) for storefronts, med spas, clinics, and service SMBs.
4. **openFDA (`api.fda.gov`)** — `$0` (`1,000 req/day`, no key) for US medical device, lab, packaging, and food-manufacturing facilities.
5. **DOT FMCSA Motor Carrier Census** — Free public dataset of US trucking/freight/logistics companies (huge legacy-website prevalence).
6. **State Contractor Licensing Portals** — California CSLB (`cslb.ca.gov`), Florida DBPR, and Arizona ROC public CSV/API exports.
7. **Post-Registration Domain Monitor (CertStream / ICANN CZDS)** — Filter for domains **30–60 days old** that now have live HTTP + MX records (avoids parked day-1 domains).

---

## 3. How to Discover More Zero-Cost Sources
1. **Socrata Global Discovery API (`$0`, no key):**
   ```
   https://api.us.socrata.com/api/catalog/v1?q=business+licenses&only=datasets&limit=25
   ```
   Returns hundreds of city/state open-data business & contractor JSON endpoints ready to plug straight into `SOCRATA_FEEDS`.
2. **Data.gov CKAN Catalog API (`$0`, no key):**
   ```
   https://catalog.data.gov/api/3/action/package_search?q=contractor+licenses+OR+active+businesses&rows=25
   ```
3. **Federal Industry APIs:** Search for `[industry] establishment registry json api .gov` (CMS, FDA, FCC, FAA, EPA, DOT, SBA, USASpending).
4. **Pi 5 (8 GB + NVMe) Multiplier:** All un-enriched or JS-heavy live sites bank into `/home/chris/bdg-bridge/pi5_enrich_bank.jsonl` so Playwright can extract `/contact` emails & Core Web Vitals for `$0` API cost.
