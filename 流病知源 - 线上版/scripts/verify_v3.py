"""Offline verification of v3 fixtures and documentation. No patient data or live API calls."""
from copy import deepcopy
from decimal import Decimal as D, ROUND_HALF_UP
import json
from pathlib import Path
import re
import sys

from jsonschema import Draft202012Validator, FormatChecker

if not __debug__:
    sys.exit("Run without -O: checks use assertions.")
ROOT = Path(__file__).resolve().parents[1]
DOC = ROOT / "docs/流病知源-项目方案.md"


def read(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def q(x):
    return D(x).quantize(D("0.0001"), rounding=ROUND_HALF_UP)


def rounded(x):
    return int(D(x).quantize(D(1), rounding=ROUND_HALF_UP))


def band(score):
    return "HIGH" if score >= 70 else "MEDIUM" if score >= 45 else "LOW" if score >= 20 else None


def coverage(core, present, absent, unsure):
    assert not (present & absent or present & unsure or absent & unsure)
    n = len(core)
    y, a, u = (len(core & facts) for facts in (present, absent, unsure))
    if not 1 <= n <= 100 or not y:
        return None
    return dict(present=y, absent=a, uncertain=u, unknown=n-y-a-u,
                total=n, percent=rounded(D(100)*y/n))


def match(profiles, case):
    p, n, x = (set(case[key]) for key in ("presentSymptoms", "absentSymptoms", "presentExposures"))
    assert not p & n
    order, covers = [], {}
    for disease, row in profiles.items():
        core, other, exp = ({k: D(v) for k, v in row[field].items()}
                            for field in ("core", "other", "exposures"))
        assert 1 <= len(core) <= 100 and not core.keys() & other.keys()
        assert all(1 <= w <= 3 for w in (core | other | exp).values())
        if not p & core.keys():
            continue
        symptoms = core | other
        total = sum(core.values())
        rc = q(sum(core[f] for f in p & core.keys()) / total)
        ru = q(sum(symptoms[f] for f in p & symptoms.keys()) /
               (sum(symptoms.get(f, D("1.50")) for f in p) + D("4.50")))
        base = q(D("0.6") * rc + D("0.4") * ru)
        deny = q(sum(core[f] for f in n & core.keys()) / total)
        sym = q(base * (1 - D("0.50") * deny))
        hits = x & exp.keys()
        ctx = q(max(exp[f] for f in hits) / D("3.00")) if hits else None
        bonus = q(D("0.25") * ctx) if hits else D(0)
        score = rounded(min(1, sym + bonus) * 100)
        if band(score):
            out = dict(diseaseCode=disease, symptomScore=str(sym), score=score, band=band(score))
            order.append(((-score, -sym, -rc, disease), out))
            covers[disease] = coverage(set(core), p, n, set())
    return [result for _, result in sorted(order)], covers


def verify_scores(md):
    fixture = read("fixtures/reference/feature_profiles.json")
    assert fixture["exposureCap"] == "3.00"
    profiles = fixture["diseases"]
    lines = (ROOT / "fixtures/qa/golden_cases.jsonl").read_text(encoding="utf-8").splitlines()
    cases = {item["id"]: item for item in map(json.loads, lines)}
    assert len(lines) == len(cases) == 9
    assert set(cases) == set(re.findall(r"^\| (G-[A-Z0-9]+) \|", md, re.M))
    covers = {}
    for key, case in cases.items():
        output, covers[key] = match(profiles, case)
        assert output == case["expected"], (key, output, case["expected"])
        row = next(s for s in md.splitlines() if s.startswith("| " + key + " |"))
        values = re.findall(r"([A-Z_]+) (0\.\d{4}) / (\d+) (HIGH|MEDIUM|LOW)", row)
        assert values == [(v["diseaseCode"], v["symptomScore"], str(v["score"]), v["band"])
                          for v in output], key
        for weight in ("1.00", "2.00", "3.00"):
            expanded = deepcopy(profiles)
            for profile in expanded.values():
                profile["exposures"]["EXP_UNMENTIONED"] = weight
            assert match(expanded, case) == (output, covers[key])
    assert covers["G-01X"] == covers["G-01"]
    assert covers["G-04B"]["INFLUENZA"]["percent"] == 100
    assert [band(v) for v in (19,20,44,45,69,70)] == [None,"LOW","LOW","MEDIUM","MEDIUM","HIGH"]
    assert rounded(D("44.50")) == 45
    for y, total, percent in [(1,3,33),(2,3,67),(3,3,100),(1,8,13),(1,100,1)]:
        assert coverage(set(range(total)), set(range(y)), set(), set())["percent"] == percent
    assert coverage(set(), set(), set(), set()) is None
    assert coverage({1,2,3}, set(), {1}, {2}) is None
    assert coverage({1,2,3,4}, {1}, {2}, {3}) == dict(
        present=1, absent=1, uncertain=1, unknown=1, total=4, percent=25)
    print("PASS: 9 golden cases, 27 exposure mutations, rounding, core counts and bands")
    return covers


def verify_api(md, covers):
    spec = read("packages/contracts/qa-v3.openapi.json")
    examples = read("fixtures/qa/api_examples.json")
    schemas = spec["components"]["schemas"]
    assert spec["openapi"] == "3.1.0" and spec["servers"][0]["url"] == "/api/v3"
    assert len([1 for ops in spec["paths"].values() for method in ops]) == 5
    for path, ops in spec["paths"].items():
        for method in ops:
            assert method.upper() + " " + path in md
    for ref in re.findall(r'"\\?\$ref":\s*"(.*?)"', json.dumps(spec)):
        assert ref.split("/")[-1] in schemas
    for schema in schemas.values():
        Draft202012Validator.check_schema(schema)
    def validator(name):
        return Draft202012Validator({"components": spec["components"], "$ref": "#/components/schemas/"+name},
                                    format_checker=FormatChecker())
    for name, data in examples.items():
        validator("Create" if name == "request" else "View").validate(data)
    request, accepted, done, emergency = (examples[k] for k in ("request","accepted","completed","emergency"))
    assert request["facts"] == accepted["facts"] == done["facts"]
    assert accepted["safety"] == done["safety"] and accepted["id"] == done["id"]
    assert accepted["status"] == "PROCESSING" and done["status"] == "COMPLETED"
    assert emergency["safety"]["level"] == "EMERGENCY" and not emergency["followUps"]
    for key in ("match", "knowledge", "visitBrief"):
        assert accepted[key]["status"] == "PENDING"
        assert emergency[key]["status"] == "SKIPPED"
    assert {card["diseaseCode"]:card["coreCoverage"] for card in done["match"]["cards"]} == covers["G-01"]
    assert "3天" in done["visitBrief"]["copyText"] and "东南亚" in done["visitBrief"]["copyText"]
    assert not validator("Create").is_valid({**request, "score":70})
    assert not validator("Card").is_valid({**done["match"]["cards"][0], "rank":1})
    assert not validator("Safety").is_valid({**done["safety"], "level":"ROUTINE"})
    blocks = [json.loads(raw) for raw in re.findall(r"\x60{3}json\n(.*?)\n\x60{3}", md, re.S)]
    assert request in blocks and done in blocks
    print(f"PASS: 5 API operations, {len(schemas)} schemas, 4 payloads, {len(blocks)} Markdown JSON blocks")


def verify_document(md):
    headings = set(re.findall(r"^#{2,4} ([0-9]+(?:\.[0-9]+)*)\.? ", md, re.M))
    refs = set(re.findall(r"§(\d+(?:\.\d+)*)", md))
    assert refs <= headings, refs - headings
    for link in re.findall(r"\]\(([^)]+)\)", md):
        if not link.startswith("https://"):
            assert (DOC.parent / link).is_file(), link
    assert md.count(chr(96)*3) % 2 == 0
    for old in ["qa_enabled", "uni-ui", "Element Plus", "matchScore", "evidenceScoreSnapshot",
                "promptCareTerms", "relatedDynamics", "QA_IN_PROGRESS", "/api/v1"]:
        assert old not in md, old
    for required in ["weui-miniprogram","渐进式披露","F 型展开","核心症状符合度","TEST-M1"]:
        assert required in md
    cols = 0
    for line in md.splitlines():
        width = len(re.findall(r"(?<!\\)\|", line)) if line.startswith("|") else 0
        if width and cols:
            assert width == cols, line
        elif width:
            assert re.match(r"^\|[^\n]+\|\n\|[ :|-]+\|", md[md.index(line):]), line
        cols = width
    print("PASS: internal links, headings, tables, UI requirements and removed legacy identifiers")


if __name__ == "__main__":
    document = DOC.read_text(encoding="utf-8")
    verify_api(document, verify_scores(document))
    verify_document(document)
