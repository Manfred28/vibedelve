#!/usr/bin/env python3
"""Checks and draws a level layout.

  python3 level_tool.py docs/levels/<level>.md [--png out.png] [--zoom <space id>]

Reads the one ```json layout``` block in a level file. Needs Pillow only for --png.
Exits 1 when a hard rule fails. Rules and their reasons: docs/LEVEL_DESIGN.md.
"""
import argparse, collections, heapq, json, math, re, sys

# Measured in the game: top cruise speed, body radius
CLASSES = {"Lancer": (494, 23), "Bastion": (337, 35)}
VIEW = (970, 545)      # half the view, in world px, at the usual zoom
MIN_LANE, MAX_GROUND_R, MIN_GAP, MIN_SPAWN_DIST = 240, 540, 110, 260
KNOT_RANGE = 200       # The aura is 260px; the rest is room for its escorts to move
MAX_HEIGHT = 1080
ROLE = {"SCUTTLER": "pressure", "TICK": "swarm", "KNOT": "anchor", "SPITTER": "artillery", "SKATE": "skirmisher", "EEL": "skirmisher", "GULPER": "ambusher"}
# Seconds one enemy keeps a starter build busy, swimming included; tokens it can hold
ENEMIES = {
    "SCUTTLER": (5.5, "melee"), "TICK": (1.0, "melee"), "KNOT": (3.0, None), "SPITTER": (6.0, "zone"),
    "SKATE": (4.0, "zone"), "EEL": (6.5, "zone"), "GULPER": (5.0, "melee"),
}
CELL = 20
ELITE = ("SCUTTLER", "SKATE", "SPITTER", "EEL")


def seg_dist(px, py, x1, y1, x2, y2):
    dx, dy = x2 - x1, y2 - y1
    l2 = dx * dx + dy * dy
    t = max(0, min(1, ((px - x1) * dx + (py - y1) * dy) / l2)) if l2 else 0
    return math.hypot(px - x1 - t * dx, py - y1 - t * dy)


def depth_in(s, x, y):
    """How far inside a shape a point is; negative outside."""
    if "circle" in s:
        cx, cy, r = s["circle"]
        return r - math.hypot(x - cx, y - cy)
    if "ring" in s:  # x, y, mid radius, width
        cx, cy, r, w = s["ring"]
        return w / 2 - abs(math.hypot(x - cx, y - cy) - r)
    x1, y1, x2, y2, w = s["lane"]
    return w / 2 - seg_dist(x, y, x1, y1, x2, y2)


def clearance(level, x, y, skip=()):
    inside = max((depth_in(s, x, y) for s in level["water"] if s["id"] not in skip), default=-1)
    solid = max((depth_in(s, x, y) for s in level.get("solid", [])), default=-1e9)
    return min(inside, -solid)


def bounds(level):
    xs, ys = [], []
    for s in level["water"]:
        if "lane" in s:
            x1, y1, x2, y2, w = s["lane"]
            xs += [x1 - w / 2, x2 - w / 2, x1 + w / 2, x2 + w / 2]; ys += [y1 - w / 2, y2 - w / 2, y1 + w / 2, y2 + w / 2]
        else:
            r = s["circle"][2] if "circle" in s else s["ring"][2] + s["ring"][3] / 2
            cx, cy = (s.get("circle") or s["ring"])[:2]
            xs += [cx - r, cx + r]; ys += [cy - r, cy + r]
    return min(xs) - 60, min(ys) - 60, max(xs) + 60, max(ys) + 60


def flood(level, start, radius, skip):
    x0, y0, _, _ = bounds(level)
    key = lambda x, y: (int((x - x0) // CELL), int((y - y0) // CELL))
    q = collections.deque([key(*start)]); seen = {q[0]}
    while q:
        cx, cy = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = (cx + dx, cy + dy)
            if n in seen: continue
            if clearance(level, x0 + (n[0] + .5) * CELL, y0 + (n[1] + .5) * CELL, skip) >= radius:
                seen.add(n); q.append(n)
    return lambda x, y: key(x, y) in seen


def shortest(level, a, b, blocks, radius=35):
    """Length of the shortest swim from a to b with the given circles shut, or None."""
    shut = {**level, "solid": level.get("solid", []) + [{"id": "", "circle": c} for c in blocks]}
    c = 15; key = lambda p: (round(p[0] / c), round(p[1] / c)); goal = key(b)
    q, best, free = [(0, key(a))], {key(a): 0}, {}
    steps = [(dx, dy) for dx in range(-3, 4) for dy in range(-3, 4) if math.gcd(dx, dy) == 1]
    while q:
        d, n = heapq.heappop(q)
        if n == goal: return d
        if d > best[n]: continue
        for dx, dy in steps:
            m = (n[0] + dx, n[1] + dy)
            if m not in free: free[m] = clearance(shut, m[0] * c, m[1] * c) >= radius
            if not free[m] or clearance(shut, (n[0] + dx / 2) * c, (n[1] + dy / 2) * c) < radius: continue
            nd = d + math.hypot(dx, dy) * c
            if nd < best.get(m, 1e9): best[m] = nd; heapq.heappush(q, (nd, m))


def height(shapes):
    b = bounds({"water": shapes}); return b[3] - b[1] - 120


def sweep_run(g, solids, path, v, body, phase, blind=False, parries=0):
    """Cross a space under a gun that sweeps from side to side. Blind: swim on, count bolts. Otherwise: (seconds, 0) of the
    fastest crossing without a hit, swimming, waiting or backing up along the path, or None."""
    gx, gy = g["at"]; blocks = [s["circle"] for s in solids if s["id"].startswith("block")]; pts = []
    for a, b in zip(path, path[1:]):
        n = max(1, int(math.dist(a, b) / 10)); pts += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    lo = min(range(len(pts)), key=lambda i: math.dist(pts[i], g["stops"][0])); hi = min(range(len(pts)), key=lambda i: math.dist(pts[i], g["stops"][-1])); pts = pts[lo:hi + 1]
    arc, rate, dt = g["sweep_deg"], g["deg_per_sec"], 11 / 60; half = 2 * arc / rate; step = int(v * dt / 10)
    def hit(p, ang):
        dx, dy = -math.cos(math.radians(ang)), math.sin(math.radians(ang)); rx, ry = p[0] - gx, p[1] - gy; along = rx * dx + ry * dy
        return along > 0 and abs(rx * dy - ry * dx) < body + g["bolt_radius"] and not any((b[0] - gx) * dx + (b[1] - gy) * dy < along - 40 and abs((b[0] - gx) * dy - (b[1] - gy) * dx) < b[2] for b in blocks)
    cur, t, taken, pos = {(0, 0): 0}, 0, 0, 0
    while t < 20:
        t += dt; k, u = divmod(t + phase, half + g["turn_sec"]); fire = u < half; ang = (-arc + rate * u) * (1 if int(k) % 2 else -1)
        if blind:
            pos += v * dt / 10
            if pos >= len(pts) - 1: return t, taken
            taken += fire and hit(pts[int(pos)], ang); continue
        nxt = {}
        for (i, c), n in cur.items():
            for q in range(max(0, i - step), min(len(pts) - 1, i + step) + 1):
                c2, m = max(0, c - 1), n
                if fire and hit(pts[q], ang) and c2 < 4:  # A glowing parry or a step covers three bolts, once a second
                    if c2 or n >= parries: continue
                    c2, m = 6, n + 1
                if nxt.get((q, c2), 99) > m: nxt[(q, c2)] = m
        cur = nxt
        if any(q == len(pts) - 1 for q, _ in cur): return t, 0
        if not cur: return None
    return None


def patrol_line(p):
    """The closed way a boss swims through a ground, a point every few px."""
    (cx, cy), n = p["center"], 720
    return [(cx + p["rx"] * math.cos(2 * math.pi * i / n), cy + p["ry"] * math.sin(2 * math.pi * i / n)) for i in range(n)]


def ride(ch, seg, body, steer=None, via=None):
    """Share of the starting points across the top of a stretch from which it can be steered clean. Worked out from the bottom up, all starts at once."""
    side = 10 * (ch["steer"] / ch["speed"] if steer is None else steer); lim = ch["width"] / 2 - body
    xs = [i * 10 for i in range(-50, 51) if abs(i * 10) <= lim]
    def bad(x, y):
        return any(-depth_in(s, x, y) < body for s in seg.get("solid", []) + seg.get("live", [])) or any(math.dist((x, y), l) < 100 for l in seg.get("lures", []))
    step = lambda y: side * (y // 10 + 1) // 10 - side * (y // 10) // 10  # Whole cells per row, exact over many rows
    ok = set(xs)
    for y in range(1000, -1, -10):
        n = int(step(y))
        ok = {x for x in xs if not bad(x, y) and any(x + 10 * k in ok for k in range(-n, n + 1))}
        if via and abs(y - via[1]) < 6: ok = {x for x in ok if abs(x - via[0]) <= 60}
    return len(ok) / len(xs)


def check(level):
    fails, notes = [], []
    spaces = {s["id"]: s for s in level["water"]}
    routes = level.get("routes", {})
    for s in level["water"]:
        if "lane" in s and s["lane"][4] < MIN_LANE: fails.append(f"{s['id']}: lane {s['lane'][4]}px wide, needs {MIN_LANE}")
        if "circle" in s and s.get("fight") and s["circle"][2] > MAX_GROUND_R:
            fails.append(f"{s['id']}: radius {s['circle'][2]}px does not fit the view, max {MAX_GROUND_R}")
    # Solids may touch the wall, but never leave a slot a Bastion wedges into
    solids = level.get("solid", [])
    circles = [(s["id"], *s["circle"]) for s in solids if "circle" in s]
    for i, a in enumerate(circles):
        for b in circles[i + 1:]:
            gap = math.hypot(a[1] - b[1], a[2] - b[2]) - a[3] - b[3]
            if 0 < gap < MIN_GAP: fails.append(f"{a[0]}–{b[0]}: gap {gap:.0f}px, needs {MIN_GAP} or none")
        for b in (o for o in solids if "lane" in o):
            gap = -depth_in(b, a[1], a[2]) - a[3]
            if 0 < gap < MIN_GAP: fails.append(f"{a[0]}–{b['id']}: gap {gap:.0f}px, needs {MIN_GAP} or none")
    for h in level.get("hazards", []):
        if h["kind"] in ("current", "sweep"): continue  # They move or push; crossing them is the point
        for name, pts in level["paths"].items():
            if any(depth_in(h, a[0] + (b[0] - a[0]) * i / 40, a[1] + (b[1] - a[1]) * i / 40) > -23 for a, b in zip(pts, pts[1:]) for i in range(41)):
                fails.append(f"path {name} runs through hazard {h['id']}")
        # A slot between a rock and the wall traps a Bastion
    for s in solids:
        ends = [(*s["circle"][:2], s["circle"][2])] if "circle" in s else [(s["lane"][0], s["lane"][1], s["lane"][4] / 2), (s["lane"][2], s["lane"][3], s["lane"][4] / 2)]
        for x, y, rad in ends:
            gap = max(depth_in(w, x, y) for w in level["water"]) - rad
            if 0 < gap < MIN_GAP and not s.get("in_the_way"): fails.append(f"{s['id']}: {gap:.0f}px from the wall, needs {MIN_GAP} or none")
    for gid in list(level.get("casts", {})) + list(level.get("scenes", {})):
        h = height([spaces[a] for a in spaces[gid].get("area", [gid])])
        if h > MAX_HEIGHT + 1 and not spaces[gid].get("scrolls"): fails.append(f"{gid}: {h:.0f}px tall, does not fit the view ({MAX_HEIGHT})")
    for w in level.get("ways", []):
        print(f"Ways through {w['what']}:")
        for name, others in w["shut"].items():
            d = shortest(level, w["from"], w["to"], others)
            if d is None: fails.append(f"way {name}: no way through")
            else: print(f"  {name:<14}{d:6.0f}px  " + "  ".join(f"{c} {d / v:4.1f}s" for c, (v, _) in CLASSES.items()))
    sw = level.get("hands")
    if sw:
        w = sw["deg_per_sec"]; print(f"Hands turn once every {360 / w:.1f}s; toward {sw['meet']}:")
        hits = []
        for h in sw["hands"]:
            target = math.degrees(math.atan2(sw["meet"][1] - h["at"][1], sw["meet"][0] - h["at"][0]))
            t = ((target - h["start_deg"]) * h["dir"]) % 360 / w; hits.append(t); print(f"  hand at {h['at']} arrives after {t:.1f}s")
        if max(hits) - min(hits) > 0.5: fails.append("the hands do not meet")
    # A boss that shoots into a space: how much of it is out of its sight with all cover gone
    g = level.get("gun")
    if g:
        cover = {**level, "solid": [s for s in solids if not s["id"].startswith(tuple(g["ignores"]))]}
        sees = lambda x, y: all(clearance(cover, g["at"][0] + (x - g["at"][0]) * i / 80, g["at"][1] + (y - g["at"][1]) * i / 80) > 0 for i in range(81) if math.dist(g["at"], (x, y)) * i / 80 > g.get("over", 0))
        s = next(x for x in level["water"] if x["id"] == g["into"]); b = bounds({"water": [s]}); pts = hidden = 0
        for x in range(int(b[0]), int(b[2]), 25):
            for y in range(int(b[1]), int(b[3]), 25):
                if depth_in(s, x, y) >= 35: pts += 1; hidden += not sees(x, y)
        print(f"Gun: {hidden / pts:.0%} of {g['into']} is out of its sight without cover")
        for c, (v, r) in CLASSES.items():
            path = level["paths"][g["route"]]; phases = [0.3 * i for i in range(18)]
            blind = [sweep_run(g, solids, path, v, r, p, blind=True)[1] for p in phases]
            best = [sweep_run(g, solids, path, v, r, p, parries=g["parries"][c]) for p in phases]
            ok = [b for b in best if b]
            print(f"Gun: {c} sprinting blind takes {sum(blind) / len(blind):.1f} bolts (worst {max(blind)}); reading the sweep, with at most {g['parries'][c]} parry or step, clean in {len(ok)} of {len(best)} starts" + (f", {min(b[0] for b in ok):.1f}-{max(b[0] for b in ok):.1f}s" if ok else ""))
            if len(ok) < len(best): fails.append(f"gun: {c} cannot always cross clean")
            if sum(blind) / len(blind) < 1: fails.append(f"gun: {c} can ignore the sweep")
        for s in solids:
            if s["id"].startswith("block"):
                off = math.tan(math.radians(g["wobble_deg"])) * math.dist(g["at"], s["circle"][:2]) + g["bolt_radius"]
                if off > s["circle"][2]: fails.append(f"gun: bolts can miss {s['id']} by wobble ({off:.0f}px)")
        for cast in (c for cs in level["casts"].values() for c in cs):
            for s in (s for s in cast["spawns"] if s["kind"] == "SPITTER"):
                n = sum(math.dist(s["at"], q) <= 620 for q in g["stops"][1:-1])
                if n < 3: fails.append(f"{cast['id']}: the Spitter reaches only {n} covers with its lob")
        if g["range"] < max(math.dist(g["at"], q) for q in g["stops"]): fails.append("gun: bolts end before the first cover")
        if hidden / pts > g["max_hidden"]: fails.append(f"gun: {hidden / pts:.0%} of {g['into']} is a permanent safe spot")
    ch = level.get("chase")
    if ch:
        print(f"Chase: {ch['draws']} of {len(ch['segments'])} stretches, {ch['draws'] * 1000 / ch['speed']:.0f}s; known ground {ch['known_draws'] * 1000 / ch['speed']:.0f}s; at the fastest tier {ch['draws'] * 1000 / ch['tier_speed'][-1]:.0f}s")
        for seg in ch["segments"]:
            r = CLASSES["Bastion"][1]; ok, blind, far = ride(ch, seg, r), 1 - ride(ch, seg, r, steer=0), ride(ch, seg, r, via=seg["glimmer"])
            if ok < 1: fails.append(f"chase {seg['id']}: only {ok:.0%} of the starts can be steered clean")
            if blind < 0.25: fails.append(f"chase {seg['id']}: drifting blind hits only {blind:.0%}")
            if far < 0.5: fails.append(f"chase {seg['id']}: only {far:.0%} of the starts can fetch the glimmer clean")
            print(f"  {seg['id']:<16} clean from {ok:4.0%}, drifting blind hits {blind:4.0%}, glimmer clean from {far:4.0%}")
    pt = level.get("patrol")
    if pt:
        line = patrol_line(pt); around = sum(math.dist(a, b) for a, b in zip(line, line[1:] + line[:1])); free = around - pt["length"]
        near = lambda q: min(math.dist(q, a) for a in line)
        for tier, v in zip(("Normal", "Hard", "Nightmare"), pt["tier_speed"]):
            print(f"Patrol, {tier}: {around:.0f}px in {around / v:.1f}s; a spot is blocked for {pt['length'] / v:.1f}s and open for {free / v:.1f}s")
            if free / v < 2: fails.append(f"patrol: only {free / v:.1f}s to get past on {tier}")
        if pt["length"] / pt["tier_speed"][0] > 6: fails.append("patrol: more than 6s of waiting on Normal")
        # It starts at the middle of the flank on the way in, and has to lie across all of that flank while it sleeps
        half_flank = around / 2 * sum(1 for q in line if q[0] < pt["center"][0] and any(depth_in(w, *q) > 0 for w in level["water"] if w["id"] == pt["into"])) / sum(1 for q in line if q[0] < pt["center"][0]) / 2
        for h in pt["head_at"]:
            print(f"Patrol, head at {h}: the first flank opens {(pt['length'] - h) / pt['tier_speed'][0]:.1f}s after it wakes")
            if h < half_flank or pt["length"] - h < half_flank: fails.append(f"patrol: with the head at {h} the first flank is open while it sleeps")
        for gid, casts in level.get("casts", {}).items():
            for q in level.get("burrows", {}).get(gid, []) + [s["at"] for c in casts for k in ("spawns", "known", "duo", "nightmare") for s in c.get(k, [])]:
                if near(q) < pt["half_width"] + 45: fails.append(f"{gid}: {q} is on the way of the patrol")
    # The guardian's door: shut, nobody gets past it; its room fits the screen, and it stands in open water
    gd = level.get("guard")
    if gd:
        shut = {**level, "solid": solids + [{"id": "gate", "lane": gd["gate"]}]}
        if flood(shut, level["start"], 23, ())(*level["den_entry"]): fails.append("guard: there is a way around its gate")
        if clearance(level, *gd["at"]) < 60: fails.append("guard: it stands in a wall")
        h = height([spaces[r] for r in gd["room"]])
        if h > MAX_HEIGHT + 1: fails.append(f"guard: its room is {h:.0f}px tall, does not fit the view")
    # Interactions the text promises: distances between named points
    for r in level.get("reach", []):
        d = math.dist(r["from"], r["to"]); lo, hi = r.get("min", 0), r.get("max", 1e9)
        print(f"Reach: {r['what']}: {d:.0f}px (allowed {lo}-{hi if hi < 1e9 else 'any'})")
        if not lo <= d <= hi: fails.append(f"reach {r['what']}: {d:.0f}px")
    # Bells call a blow: every cast needs somebody beside one, on known ground as well
    if level.get("bells"):
        for gid, casts in level["casts"].items():
            for cast in casts:
                for key in ("spawns", "known"):
                    if not any(s["kind"] != "KNOT" and s.get("beat", 1) == 1 and math.dist(s["at"], b["circle"][:2]) <= level["bell_reach"] for s in cast[key] for b in level["bells"]):
                        fails.append(f"{gid}/{cast['id']}: {key}: nobody within {level['bell_reach']}px of a bell")
    for gid, casts in level.get("casts", {}).items():
        need = level.get("near_in_every_cast", {}).get(gid)
        burrows = level.get("burrows", {}).get(gid, [])
        if len(burrows) < 4: fails.append(f"{gid}: needs at least four burrows")
        for b in burrows:
            if clearance(level, *b) < 40: fails.append(f"{gid}: burrow {b} is not in open water")
        for i, a in enumerate(casts):  # The version farmers repeat must not repeat itself
            for b in casts[i + 1:]:
                same = [s for s in a.get("known", []) if not s.get("optional") and any(s["kind"] == o["kind"] and math.dist(s["at"], o["at"]) < 60 for o in b.get("known", []))]
                if len(same) > 1: fails.append(f"{gid}: known {a['id']} and {b['id']} share {len(same)} enemies")
        for cast in casts:
            first = [s for s in cast["spawns"] if s.get("beat", 1) == 1]
            if "boss_from_y" in level and sum(s["at"][1] < level["boss_from_y"] for s in first) < 2: fails.append(f"{gid}/{cast['id']}: the boss comes before the wave")
            for s in cast["spawns"] + cast.get("known", []):
                if s["kind"] == "SCUTTLER" and s.get("beat", 1) == 1 and s.get("hold", True) and "face" not in s: fails.append(f"{gid}/{cast['id']}: the posted Scuttler at {s['at']} faces nowhere")
            for q in cast.get("not_armored", []):
                if any(s["kind"] == "KNOT" and math.dist(s["at"], q) <= 260 for s in first): fails.append(f"{gid}/{cast['id']}: {q} should be out of the Knot's reach")
            if need and not cast.get("target_missing") and not any(math.dist(s["at"], need["at"]) <= need["max"] for s in first): fails.append(f"{gid}/{cast['id']}: nobody within {need['max']}px of {need['what']}")
            for s in ([] if any(x["kind"] == "KNOT" for x in first) else first):  # A Knot's strand is proof against heat
                for h in level.get("hazards", []):
                    if h["kind"] == "sweep" and depth_in(h, *s["at"]) > -25: fails.append(f"{gid}/{cast['id']}: {s['kind']} at {s['at']} starts inside {h['id']}")
            known = cast.get("known", [])
            for tier in ("duo", "nightmare"):
                ex = cast.get(tier, [])
                if not ex: fails.append(f"{gid}/{cast['id']}: no {tier} spawns")
                for s in ex:
                    if clearance(level, *s["at"]) < 24: fails.append(f"{gid}/{cast['id']}: {tier} {s['kind']} at {s['at']} is in a wall")
                    if s["kind"] == "KNOT" and not any(math.dist(o["at"], s["at"]) <= KNOT_RANGE for o in cast["spawns"]): fails.append(f"{gid}/{cast['id']}: the {tier} Knot reaches nobody")
            if not 2 <= sum(0.5 if s["kind"] == "TICK" else 1 for s in known) <= 3: fails.append(f"{gid}/{cast['id']}: the known-ground version needs 2-3 enemies, has {len(known)}")
            if first and not {s["kind"] for s in known} & {s["kind"] for s in cast["spawns"]}: fails.append(f"{gid}/{cast['id']}: the known-ground version shares nothing with the cast")
            if need and not cast.get("target_missing") and any(s["kind"] in ("SCUTTLER", "TICK") for s in known) and not any(math.dist(s["at"], need["at"]) <= need["max"] for s in known): fails.append(f"{gid}/{cast['id']}: on known ground nobody is within {need['max']}px of {need['what']}")
            for s in known:
                if clearance(level, *s["at"]) < 24: fails.append(f"{gid}/{cast['id']}: known {s['kind']} at {s['at']} is in a wall")
                if "boss_from_y" in level and s["kind"] != "KNOT" and not s.get("optional") and s["at"][1] > level["boss_from_y"]: fails.append(f"{gid}/{cast['id']}: known {s['kind']} waits behind the line where the boss comes")
                if s["kind"] == "KNOT" and not any(o is not s and math.dist(o["at"], s["at"]) <= KNOT_RANGE for o in known): fails.append(f"{gid}/{cast['id']}: the known Knot reaches nobody")
            # Every arrangement of lures: anchors exist, no trap goes off on its own side, the thrown Scuttler can reach it
            for st in cast.get("sets", []):
                for n in st["lures"]:
                    if str(n) not in level["anchors"]: fails.append(f"{gid}/{cast['id']}: no anchor {n}"); continue
                    at = level["anchors"][str(n)]
                    for s in [x for x in cast["spawns"] if x["kind"] != "GULPER"] + ([{"kind": "SCUTTLER", "at": st["scuttler"]}] if "scuttler" in st else []):
                        if math.dist(s["at"], at) < 125 and s["kind"] != "KNOT": fails.append(f"{gid}/{cast['id']}: {s['kind']} at {s['at']} sets off the lure at anchor {n}")
                if "scuttler" in st and math.dist(st["scuttler"], level["anchors"][str(st["lures"][-1])]) > 290: fails.append(f"{gid}/{cast['id']}: set {st['lures']}: the Scuttler cannot be thrown into the lure")
    # Every route must get a Bastion from start to den with the other routes shut
    for rid, r in (routes or {"only": {"spaces": []}}).items():
        shut = {x for k, o in routes.items() if k != rid for x in o["spaces"] if x not in r["spaces"]}
        if not flood(level, level["start"], 35, shut)(*level["den_entry"]): fails.append(f"route {rid}: a Bastion cannot reach the den")
    reach = flood(level, level["start"], 24, ())
    print("Travel, start to den:")
    lens = {}
    for name, pts in level["paths"].items():
        d = sum(math.dist(a, b) for a, b in zip(pts, pts[1:])) - (ch["draws"] * 1000 if ch else 0); lens[name] = d  # The chase carries you
        for a, b in zip(pts, pts[1:]):
            n = max(1, int(math.dist(a, b) // 20))
            for i in range(n + 1):
                x, y = a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n
                if clearance(level, x, y) < 35: fails.append(f"path {name} hits a wall near {x:.0f},{y:.0f}"); break
        print(f"  {name:<14}{d:6.0f}px  " + "  ".join(f"{c} {d / v:4.1f}s" for c, (v, _) in CLASSES.items()))
    if lens and max(lens.values()) > 1.35 * min(lens.values()): fails.append("routes differ in length by more than 35%")
    print("Encounters:")
    sec = {}
    for gid, casts in level.get("casts", {}).items():
        g = spaces[gid]; entries = [tuple(p) for p in g["entries"]] if "entries" in g else [tuple(g["entry"])] if "entry" in g else []
        for cast in casts:
            t = 0; kinds = collections.Counter(); beats = collections.defaultdict(int)
            for sp in cast["spawns"]:
                k, at = sp["kind"], sp["at"]; kinds[k] += 1
                if not sp.get("optional"): t += ENEMIES[k][0]; beats[sp.get("beat", 1)] += 1
                if not reach(*at) or clearance(level, *at) < 24: fails.append(f"{gid}/{cast['id']}: {k} at {at} is in a wall")
                if max(depth_in(spaces[a], *at) for a in g.get("area", [gid])) < 0: fails.append(f"{gid}/{cast['id']}: {k} at {at} is outside its ground")
                for e in entries:
                    if sp.get("beat", 1) == 1 and math.dist(e, at) < MIN_SPAWN_DIST: fails.append(f"{gid}/{cast['id']}: {k} at {at} is {math.dist(e, at):.0f}px from the way in")
            for b in beats:
                if len({ROLE[s["kind"]] for s in cast["spawns"] if s.get("beat", 1) == b and s["kind"] != "GULPER" and not s.get("optional")}) > 2: fails.append(f"{gid}/{cast['id']}: more than two roles in beat {b}")
                near = [s for s in cast["spawns"] if s.get("beat", 1) <= b]
                for kn in (s for s in near if s["kind"] == "KNOT"):
                    if not any(s is not kn and s["kind"] != "KNOT" and math.dist(s["at"], kn["at"]) <= KNOT_RANGE for s in near): fails.append(f"{gid}/{cast['id']}: the Knot at {kn['at']} reaches nobody")
            for key in ("spawns", "known"):
                n = [s for s in cast.get(key, []) if s.get("elite")]
                if len(n) != 1 or n[0]["kind"] not in ELITE: fails.append(f"{gid}/{cast['id']}: {key} needs exactly one enemy that can become an elite ({', '.join(ELITE)})")
            sec.setdefault(gid, []).append(t)
            print(f"  {gid:<12}{cast['id']:<16}{t:5.1f}s  beats {'+'.join(str(beats[b]) for b in sorted(beats))}  " + ", ".join(f"{n} {k}" for k, n in kinds.items()))
    if len({len(c) for c in level.get("casts", {}).values()} - {3}) : fails.append("every ground needs three casts")
    if sec or ch:
        shared = [g for g in sec if not any(g in r["spaces"] for r in routes.values())]
        base = sum(sum(sec[g]) / len(sec[g]) for g in shared)
        print("Approach length, fights + travel + pauses (starter gear, Normal):")
        for name, d in lens.items():
            own = [g for g in routes.get(name, {"spaces": []})["spaces"] if g in sec]
            f = base + (ch["draws"] * 1000 / ch["speed"] if ch else 0) + sum(level.get("scenes", {}).values()) + sum(sum(sec[g]) / len(sec[g]) for g in own)
            tot = {c: f + d / v + level.get("pauses_sec", 0) for c, (v, _) in CLASSES.items()}
            print(f"  {name:<14}" + "  ".join(f"{c} {x:4.0f}s" for c, x in tot.items()))
            lo, hi = level.get("target_sec", [40, 60])
            if not all(lo <= x <= hi for x in tot.values()): fails.append(f"route {name}: approach outside {lo}-{hi}s")
    if "known_start" in level:
        ks = level["known_start"]; t = [sum(ENEMIES[s["kind"]][0] for s in c["known"] if not s.get("optional")) for g in level.get("casts", {}).values() for c in g]
        rest = []
        for pts in level["paths"].values():
            i = min(range(len(pts)), key=lambda i: math.dist(pts[i], ks)); i += 1 if i < len(pts) - 1 else 0
            rest.append(math.dist(ks, pts[i]) + sum(math.dist(a, b) for a, b in zip(pts[i:], pts[i + 1:])))
        for c, (v, _) in CLASSES.items():
            print(f"Known ground, {c}: {(sum(t) / len(t) if t else ch['known_draws'] * 1000 / ch['speed']) + min(rest) / v + sum(level['scenes'].values()) + level.get('pauses_sec', 0) / 4:.0f}s")
    for v in level.get("views", []):
        dx, dy = abs(v["to"][0] - v["from"][0]), abs(v["to"][1] - v["from"][1])
        ok = dx <= VIEW[0] and dy <= VIEW[1]
        print(f"View: {v['what']}: {'on screen' if ok else 'OFF SCREEN'}")
        if not ok: fails.append(f"view: {v['what']} is off screen ({dx:.0f}, {dy:.0f})")
    return fails


COL = {"SCUTTLER": "#fb923c", "TICK": "#fdba74", "KNOT": "#e2e8f0", "SPITTER": "#a3e635", "SKATE": "#f87171", "EEL": "#818cf8",
       "GULPER": "#c084fc"}


def draw(level, out, zoom=None, cast=0):
    from PIL import Image, ImageDraw, ImageFont
    x0, y0, x1, y1 = bounds(level)
    if zoom:
        s = next(s for s in level["water"] if s["id"] == zoom); x0, y0, x1, y1 = bounds({"water": [s]}); x0 -= 60; y0 -= 60; x1 += 60; y1 += 60
    k = min(2000 / (x1 - x0), 1300 / (y1 - y0)); W, H = int((x1 - x0) * k), int((y1 - y0) * k)
    T = lambda x, y: ((x - x0) * k, (y - y0) * k)
    pal = level.get("palette", {}); im = Image.new("RGB", (W, H), pal.get("void", "#02070c")); d = ImageDraw.Draw(im)
    font = ImageFont.load_default(size=max(13, int(15 if not zoom else 20)))
    def shape(s, fill, grow=0):
        if "circle" in s:
            cx, cy, r = s["circle"]; r += grow; d.ellipse([*T(cx - r, cy - r), *T(cx + r, cy + r)], fill=fill)
        elif "ring" in s:
            cx, cy, r, w = s["ring"]; o = r + w / 2 + grow; d.ellipse([*T(cx - o, cy - o), *T(cx + o, cy + o)], outline=fill, width=max(1, int((w + 2 * grow) * k)))
        else:
            ax, ay, bx, by, w = s["lane"]; w += 2 * grow; d.line([T(ax, ay), T(bx, by)], fill=fill, width=max(1, int(w * k)))
            for px, py in ((ax, ay), (bx, by)): d.ellipse([*T(px - w / 2, py - w / 2), *T(px + w / 2, py + w / 2)], fill=fill)
    for s in level["water"]: shape(s, pal.get("rim", "#1f4a63"), 14)
    for s in level["water"]: shape(s, s.get("fill", pal.get("water", "#0a2030")))
    for h in level.get("hazards", []) + level.get("shade", []): shape(h, {"urchin": "#6b2147", "heat": "#7a2e12", "live": "#3b3a8f", "current": "#12505a", "sweep": "#8a3b12", "shade": "#64748b"}.get(h["kind"], "#6b2147"))
    for s in level.get("solid", []): shape(s, pal.get("rock", "#475569"))
    if level.get("patrol"):
        q = [T(*p) for p in patrol_line(level["patrol"])]; d.line(q + q[:1], fill="#1d5a57", width=int(level["patrol"]["half_width"] * 2 * k))
    if not zoom:
        for name, pts in level["paths"].items(): d.line([T(*p) for p in pts], fill="#2f6f8a", width=2)
    ch = level.get("chase")
    if ch:
        w = next(s for s in level["water"] if s["id"] == ch["into"])["lane"]
        for i, sid in enumerate(ch["first_visit"]):
            seg = next(s for s in ch["segments"] if s["id"] == sid); oy = ch["top"] + 1000 * i
            mv = lambda s: {"circle": [s["circle"][0] + w[0], s["circle"][1] + oy, s["circle"][2]]} if "circle" in s else {"lane": [s["lane"][0] + w[0], s["lane"][1] + oy, s["lane"][2] + w[0], s["lane"][3] + oy, s["lane"][4]]}
            for s in seg.get("solid", []): shape(mv(s), pal.get("rock", "#475569"))
            for s in seg.get("live", []): shape(mv(s), "#5b6cf0")
            for kind, col in (("lamps", "#fde68a"), ("lures", "#c084fc"), ("eels", "#818cf8"), ("ticks", "#fdba74")):
                for q in seg.get(kind, []): x, y = T(q[0] + w[0], q[1] + oy); d.ellipse([x - 7, y - 7, x + 7, y + 7], fill=col)
            x, y = T(seg["glimmer"][0] + w[0], seg["glimmer"][1] + oy); d.polygon([(x, y - 8), (x + 8, y), (x, y + 8), (x - 8, y)], fill="#ffffff")
            d.text((T(w[0] - w[4] / 2, 0)[0] - 130, T(0, oy + 480)[1]), sid, fill="#9bd4f0", font=font)
    for p in level.get("props", []):
        x, y = T(*p["at"]); r = max(5, p.get("r", 30) * k); d.rectangle([x - r, y - r, x + r, y + r], outline="#56B4E9", width=2); d.text((x + r + 3, y - 8), p["id"], fill="#9bd4f0", font=font)
    gd = level.get("guard")
    if gd:
        shape({"lane": gd["gate"]}, "#CC79A7"); x, y = T(*gd["at"]); r = max(7, 48 * k); d.ellipse([x - r, y - r, x + r, y + r], fill="#f43f5e"); d.text((x + r + 3, y - 8), gd["kind"].lower(), fill="#fecdd3", font=font)
    for gid, casts in level.get("casts", {}).items():
        for sp in casts[min(cast, len(casts) - 1)]["spawns"]:
            x, y = T(*sp["at"]); r = max(5, 24 * k); d.ellipse([x - r, y - r, x + r, y + r], fill=COL[sp["kind"]]); d.text((x + r + 2, y - 9), f"{sp['kind'].lower()}{'' if sp.get('beat', 1) == 1 else ' b' + str(sp['beat'])}", fill="#f1f5f9", font=font)
    for s in level["water"]:
        if s.get("name"):
            cx, cy = (s.get("circle") or s.get("ring") or s["lane"])[:2]; r = s["circle"][2] if "circle" in s else 0
            d.text(T(cx - r * .55, cy - (r or s.get("lane", [0] * 4 + [0])[4] / 2 if "lane" in s else r or s.get("ring", [0] * 4)[2]) + 14 / k), s["name"], fill="#fde68a", font=font)
    if not zoom:
        w, h = VIEW[0] * 2 * k, VIEW[1] * 2 * k; d.rectangle([12, H - h - 12, 12 + w, H - 12], outline="#94a3b8"); d.text((18, H - h - 8), "one screen", fill="#94a3b8", font=font)
    im.save(out)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("file"); ap.add_argument("--png"); ap.add_argument("--zoom"); ap.add_argument("--cast", type=int, default=0); a = ap.parse_args()
    m = re.search(r"```json layout\n(.*?)```", open(a.file).read(), re.S)
    if not m: sys.exit("no ```json layout``` block")
    level = json.loads(m.group(1))
    level["solid"] = level.get("solid", []) + level.get("bells", [])  # Bells are solid too
    if a.png: draw(level, a.png, a.zoom, a.cast)
    problems = check(level)
    print("\nLAYOUT OK" if not problems else "\nPROBLEMS:\n  " + "\n  ".join(dict.fromkeys(problems)))
    sys.exit(bool(problems))
