#!/usr/bin/env python3
"""The two mechanical steps around the points import (V1 K7, card 4093890a), so the run is the same every time.

    python3 scripts/unas-points-run.py args plan  /path/rows.json
    python3 scripts/unas-points-run.py args apply /path/rows.json <confirm_credits> <confirm_points>
    <the Coolify task log>  |  python3 scripts/unas-points-run.py summary

`args` prints the ONE word `medusa exec ./src/scripts/import-unas-points.ts <word>` takes: the base64 of the JSON object the script decodes
(`decodeOpeningInput`; `medusa exec` accepts positional arguments only). `apply` needs the plan's two numbers: the script refuses to write
unless they repeat the plan.

`summary` reads the task's log on stdin and prints the text for the kanban card: the counts of the plan, the credit count and point sum an
`apply` must confirm, the number of customers per problem status, and the apply result if the log has one. It keeps only the lines that
start with `MEASURE-RESULT`, and of those only counts and UNAS ids (digits): the masked address of an unpaired customer is dropped, so nothing
that names a person reaches the card. It stops (exit 2) on a log without a plan, or with a plan that does not add up to the rows.

This reads a file or stdin and writes stdout; it calls nothing.
"""
import base64
import json
import re
import sys

PROBLEM_STATUSES = ("unpaired", "ambiguous_email", "ambiguous_customer", "changed_since", "negative", "unverified_account")


class RunError(Exception):
    pass


def encode_args(mode, file, confirm_credits=None, confirm_points=None):
    if mode not in ("plan", "apply"):
        raise RunError("mode must be plan or apply")
    if not file or not file.startswith("/"):
        raise RunError("the rows file must be given as an absolute path (the task runs elsewhere than you)")
    body = {"mode": mode, "file": file}
    if mode == "apply":
        for name, value in (("confirm_credits", confirm_credits), ("confirm_points", confirm_points)):
            if not isinstance(value, int) or isinstance(value, bool) or value < 0:
                raise RunError(f"apply needs {name}: the plan's whole number")
        body["confirm_credits"] = confirm_credits
        body["confirm_points"] = confirm_points
    return base64.b64encode(json.dumps(body, separators=(",", ":")).encode()).decode()


def read_sections(log):
    """-> {section: [values]} from the `MEASURE-RESULT <section> <json>` lines; every other line is ignored."""
    sections = {}
    for line in log.splitlines():
        m = re.match(r"\s*MEASURE-RESULT\s+(\w+)\s+(.*)$", line)
        if not m:
            continue
        try:
            sections.setdefault(m.group(1), []).append(json.loads(m.group(2)))
        except json.JSONDecodeError:
            raise RunError(f"the {m.group(1)} line is not JSON")
    return sections


def digits(value):
    return str(value) if re.fullmatch(r"\d+", str(value)) else "?"


def scrub(value):
    """Keeps only what cannot name a person: numbers, booleans, null, strings that are digits or a lower-case word (a status or a key), and the lists
    and objects made of those. Any other string (an address, a name, a sentence) becomes `?`, wherever it sits."""
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, str):
        return value if re.fullmatch(r"\d+|[a-z_]{1,32}", value) else "?"
    if isinstance(value, list):
        return [scrub(v) for v in value[:50]]
    if isinstance(value, dict):
        return {(k if re.fullmatch(r"[a-z_]{1,32}", str(k)) else "?"): scrub(v) for k, v in list(value.items())[:50]}
    return "?"


def summarize(log):
    sections = read_sections(log)
    if "plan" not in sections:
        raise RunError("the log has no plan section: the run did not get as far as the plan")
    plan = sections["plan"][-1]
    counts = plan.get("counts", {})
    if sum(counts.values()) != plan.get("rows"):
        raise RunError("the plan's statuses do not add up to its rows")
    lines = [
        f"Rows file: {plan['rows']} rows; problems in the file: {json.dumps(scrub(sections.get('file', [{}])[-1].get('problems', [])))}",
        "Plan counts: " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items())),
        f"The apply would write {plan['credits']} credits, {plan['credit_points']} points in all.",
        f"apply confirmation: confirm_credits={plan['credits']} confirm_points={plan['credit_points']}",
    ]
    for status in PROBLEM_STATUSES:
        items = sections.get(status, [[]])[-1]
        if items:
            ids = ", ".join(digits(i.get("unas_id")) for i in items[:20])
            lines.append(f"{status}: {len(items)} (UNAS ids: {ids}{', ...' if len(items) > 20 else ''})")
    if "apply" in sections:
        lines.append("apply result: " + json.dumps(scrub(sections["apply"][-1])))
    else:
        lines.append("Nothing was written (a plan run).")
    return "\n".join(lines)


def main(argv, stdin):
    if len(argv) >= 3 and argv[0] == "args":
        mode = argv[1]
        if mode == "plan" and len(argv) == 3:
            print(encode_args("plan", argv[2]))
            return 0
        if mode == "apply" and len(argv) == 5:
            try:
                credits, points = int(argv[3]), int(argv[4])
            except ValueError:
                raise RunError("the two confirmation numbers must be whole numbers")
            print(encode_args("apply", argv[2], credits, points))
            return 0
    if argv == ["summary"]:
        print(summarize(stdin.read()))
        return 0
    print(__doc__, file=sys.stderr)
    return 1


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:], sys.stdin))
    except RunError as error:
        print(f"STOP: {error}", file=sys.stderr)
        sys.exit(2)
