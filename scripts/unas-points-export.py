#!/usr/bin/env python3
"""The UNAS `getCustomer` answer (XML, on stdin) to the rows file the points import reads (card 4093890a).

    python3 scripts/unas-points-export.py < getCustomer-answer.xml > rows.json

Output: a JSON array `[{"unas_id": "123", "email": "a@b.hu", "balance": 120}, ...]`, one row per UNAS customer that HAS a
`PointsAccount/Balance`. Read only: this reads a file and writes a file, it calls nothing. The answer holds names, addresses and phone
numbers; only the id, the e-mail address (as the UNAS has it: the import matches it without regard to case) and the balance are kept, and the summary on stderr is counts only.

The shape is the one the OS parses (`parseUnasCustomerResponse` in acropora-os): root `Customers`, a `Customer` per customer with a
digits-only `Id`, `Email`, and `PointsAccount/Balance`. That parser's own comment says the envelope was not yet confirmed against a
live answer: if the real one differs, this stops (exit 2) instead of writing a guess.

A customer without a balance is skipped and counted (`no_balance`): "not known" is not "zero". A balance that is not a number, a
repeated id, or an answer with a DOCTYPE or an entity (nothing from the UNAS needs one) stops the run.
"""

import json
import re
import sys
import xml.etree.ElementTree as ET
from decimal import Decimal, InvalidOperation


class ExportError(Exception):
    pass


def number_of(text):
    try:
        value = Decimal(text.strip())
    except InvalidOperation:
        raise ExportError("a balance is not a number")
    if not value.is_finite():
        raise ExportError("a balance is not a finite number")
    return int(value) if value == value.to_integral_value() else float(value)


def export_rows(xml_text):
    """-> (rows, counts). Raises ExportError, naming the problem without echoing the answer's content."""
    if re.search(r"<!(DOCTYPE|ENTITY)", xml_text, re.IGNORECASE):
        raise ExportError("the answer carries a DOCTYPE or an entity: refused")
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError:
        raise ExportError("the answer is not valid XML")
    if root.tag == "Error":
        raise ExportError("the UNAS answered with an Error")
    if root.tag != "Customers":
        raise ExportError("the answer's root is not Customers")
    rows, seen = [], set()
    counts = {"customers": 0, "exported": 0, "no_balance": 0, "no_email": 0}
    for customer in root.findall("Customer"):
        counts["customers"] += 1
        unas_id = (customer.findtext("Id") or "").strip()
        if not re.fullmatch(r"\d+", unas_id):
            raise ExportError("a customer has no digits-only Id")
        if unas_id in seen:
            raise ExportError("a customer Id repeats")
        seen.add(unas_id)
        raw = customer.findtext("PointsAccount/Balance")
        if raw is None or not raw.strip():
            counts["no_balance"] += 1
            continue
        email = (customer.findtext("Email") or "").strip()
        balance = number_of(raw)
        if "@" not in email:
            # a customer with a balance and no address cannot be paired: kept out of the file, counted, so it is not silently lost
            counts["no_email"] += 1
            continue
        rows.append({"unas_id": unas_id, "email": email, "balance": balance})
        counts["exported"] += 1
    return rows, counts


def main():
    try:
        rows, counts = export_rows(sys.stdin.read())
    except ExportError as error:
        print("FAIL: " + str(error), file=sys.stderr)
        return 2
    json.dump(rows, sys.stdout, ensure_ascii=False)
    print("EXPORT " + json.dumps(counts), file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
