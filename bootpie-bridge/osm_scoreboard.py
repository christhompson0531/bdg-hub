#!/usr/bin/python3
"""
Zero-AI OSM Metro Yield Scoreboard:
  Parses [OSM] Rotating + SUMMARY: lines from Bootpie harvest logs,
  tracks qualified & email-ready yield per metro, and prints ranked winners
  vs. tapped-out metros so discovery automatically shifts toward high ROI.
"""
import glob, json, os, re

OUT_PATH = "/home/chris/bdg-bridge/.osm_metro_stats.json"
LOG_GLOBS = [
    "/home/chris/bdg-bridge/osm_metro_sprint.log",
    "/home/chris/bdg-bridge/idle_value_worker.log",
    "/home/chris/bdg-bridge/lead_scout_osm.log",
]

pat_metro = re.compile(r"\[OSM\] Rotating ring=(\w+) metro=([^(\n]+?)\s*\(\d+/\d+\)")
pat_sum = re.compile(r"SUMMARY:\s*(\{.*\})")

stats = {}
for g in LOG_GLOBS:
    for fp in sorted(glob.glob(g)):
        cur_key = None
        for line in open(fp, errors="replace"):
            m = pat_metro.search(line)
            if m:
                cur_key = f"{m.group(1)}|{m.group(2).strip()}"
                continue
            s = pat_sum.search(line)
            if s and cur_key:
                try:
                    d = json.loads(s.group(1))
                except Exception:
                    continue
                rec = stats.setdefault(cur_key, {"runs": 0, "candidates": 0, "audited": 0, "qualified": 0, "email_ready": 0})
                rec["runs"] += 1
                rec["candidates"] += int(d.get("candidates", 0))
                rec["audited"] += int(d.get("audited_alive", 0))
                rec["qualified"] += int(d.get("qualified", 0))
                rec["email_ready"] += int(d.get("qualified_email_ready", 0))
                cur_key = None

for k, r in stats.items():
    r["email_ready_per_run"] = round(r["email_ready"] / max(r["runs"], 1), 2)
    r["qual_rate_pct"] = round((r["qualified"] / max(r["audited"], 1)) * 100.0, 1) if r["audited"] else 0.0

with open(OUT_PATH, "w") as f:
    json.dump(stats, f, indent=2)

print("=== OSM METRO SCOREBOARD (ranked by email_ready/run) ===")
for k, r in sorted(stats.items(), key=lambda kv: (kv[1]["email_ready_per_run"], kv[1]["qualified"]), reverse=True):
    print("  %-34s | runs=%d aud=%3d qual=%2d ready=%2d (%.2f/run, %.1f%% qual)" % (k, r["runs"], r["audited"], r["qualified"], r["email_ready"], r["email_ready_per_run"], r["qual_rate_pct"]))
