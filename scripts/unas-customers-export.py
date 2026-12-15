#!/usr/bin/env python3
"""The UNAS `getCustomer` answer (XML, on stdin) to the rows file the customer import reads (V1 K6, task commerce-vevo-migracio).

    bash scripts/unas.sh get getCustomer params.xml | python3 scripts/unas-customers-export.py > customers.json

Run by whoever holds the UNAS key (the sec-unas group). The rows file holds names, addresses and phone numbers: it stays with that
person (mode 600 is theirs to set), the fleet never reads it. The summary on stderr is counts only.

The shape is the one measured on 2026-12-15 (acrobot, 439 customers, `agents/nautilus/vevo-migracio/vevo-meres.py`): root
`Customers`, a `Customer` per customer with a digits-only `Id`, `Email`, `Username`, `Contact/Name|Mobile|Phone`,
`Addresses/Shipping|Invoice/Name|ZIP|City|Street|CountryCode|CustomerType|TaxNumber`, `Dates/Registration|Login`,
`Authorize/Customer`, `Group/Id`, `Discount/Direct`, `Restrictions/Restriction/Type|Id`. Only these are kept: no IP, referer,
abandoned cart, favourites, comment, newsletter flag (the consent comes from the Mailchimp export, K14) or points (K7).

Anything it cannot trust stops it (exit 2) instead of writing a guess: a DOCTYPE or an entity, another root, an Id that is not
digits or repeats, an e-mail address on two customers. A customer without a valid address is counted (`no_email`) and left out.
"""
import json
import re
import sys
import xml.etree.ElementTree as ET

EMAIL = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


class ExportError(Exception):
    pass


def text(node, path):
    value = node.findtext(path)
    return value.strip() if value and value.strip() else None


def address(node):
    """One address, or None when it has no street and no city (51 invoice addresses were empty on 2026-12-15)."""
    if node is None:
        return None
    out = {
        "name": text(node, "Name"),
        "zip": text(node, "ZIP"),
        "city": text(node, "City"),
        "street": text(node, "Street"),
        "country_code": (text(node, "CountryCode") or "").lower() or None,
        "customer_type": text(node, "CustomerType"),
        "tax_number": text(node, "TaxNumber"),
    }
    return out if out["street"] or out["city"] else None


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
    rows, ids, emails = [], set(), set()
    counts = {"customers": 0, "exported": 0, "no_email": 0, "blocked": 0, "company": 0, "with_invoice_address": 0}
    for customer in root.findall("Customer"):
        counts["customers"] += 1
        unas_id = text(customer, "Id") or ""
        if not re.fullmatch(r"\d+", unas_id):
            raise ExportError("a customer has no digits-only Id")
        if unas_id in ids:
            raise ExportError("a customer Id repeats")
        ids.add(unas_id)
        written = text(customer, "Email") or ""
        email = written.lower()
        if not EMAIL.match(email):
            counts["no_email"] += 1
            continue
        if email in emails:
            raise ExportError("an e-mail address is on two customers")
        emails.add(email)
        invoice = address(customer.find("Addresses/Invoice"))
        blocked = (text(customer, "Authorize/Customer") or "").lower() == "no"
        restrictions = [
            text(r, "Id") for r in customer.findall("Restrictions/Restriction") if text(r, "Type") == "payment_method"
        ]
        discount = text(customer, "Discount/Direct")
        rows.append({
            "unas_id": unas_id,
            "email": email,
            # the address as the UNAS has it: the shop may have stored a guest in that spelling (the points import does the same)
            "email_as_written": written if written != email else None,
            "username": text(customer, "Username"),
            "name": text(customer, "Contact/Name"),
            "phone": text(customer, "Contact/Mobile") or text(customer, "Contact/Phone"),
            "registered_at": text(customer, "Dates/Registration"),
            "last_login_at": text(customer, "Dates/Login"),
            "blocked": blocked,
            "group_id": text(customer, "Group/Id"),
            "direct_discount": int(discount) if discount and discount.isdigit() else None,
            "payment_restrictions": [r for r in restrictions if r],
            "shipping": address(customer.find("Addresses/Shipping")),
            "invoice": invoice,
        })
        counts["exported"] += 1
        counts["blocked"] += blocked
        counts["with_invoice_address"] += invoice is not None
        counts["company"] += bool(invoice and invoice["customer_type"] == "company")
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
