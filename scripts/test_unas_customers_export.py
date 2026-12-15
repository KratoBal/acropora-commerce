"""Tests of scripts/unas-customers-export.py (V1 K6, task commerce-vevo-migracio).

Run: cd <repo root> && python3 -m unittest scripts/test_unas_customers_export.py -v

WHAT TURNS RED: a field the import must not get (IP, referer, comment, newsletter, points, abandoned cart, favourites) in the rows; a
customer without a valid address written instead of counted; an e-mail on two customers, a repeated or non-digit Id, an Error root,
another root or a DOCTYPE accepted; an empty invoice address kept as an address; a blocked customer not marked. Every value is made up.
"""

import importlib.util
import json
import pathlib
import unittest

SPEC = importlib.util.spec_from_file_location("export", pathlib.Path(__file__).with_name("unas-customers-export.py"))
export = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(export)


def answer(*customers):
    return "<Customers>" + "".join(customers) + "</Customers>"


def customer(unas_id, email="Anna@Example.test", invoice="", extra="", authorize="yes"):
    return (
        f"<Customer><Id>{unas_id}</Id><Email>{email}</Email><Username>{email}</Username>"
        "<Contact><Name>Teszt Anna</Name><Lang>hu</Lang><Mobile>+36000000000</Mobile></Contact>"
        "<Addresses><Shipping><Name>Teszt Anna</Name><ZIP>1000</ZIP><City>Próbaváros</City><Street>Kitalált utca 1.</Street>"
        "<CountryCode>HU</CountryCode></Shipping>"
        f"<Invoice>{invoice}</Invoice></Addresses>"
        "<Dates><Registration>2021.03.04 12:00:00</Registration><Login>2024.05.06 07:08:09</Login></Dates>"
        f"<Authorize><Customer>{authorize}</Customer></Authorize>"
        "<Newsletter><Subscribed>yes</Subscribed></Newsletter><PointsAccount><Balance>120</Balance></PointsAccount>"
        "<Others><Ip>192.0.2.1</Ip><Referer>hivatkozo.invalid</Referer><Comment>titkos megjegyzes</Comment></Others>"
        f"{extra}</Customer>"
    )


COMPANY = (
    "<Name>Teszt Kft.</Name><ZIP>2000</ZIP><City>Cégváros</City><Street>Iroda tér 2.</Street><CountryCode>hu</CountryCode>"
    "<CustomerType>company</CustomerType><TaxNumber>12345678-1-12</TaxNumber>"
)


class ExportRows(unittest.TestCase):
    def test_keeps_only_what_the_import_needs(self):
        rows, counts = export.export_rows(answer(customer("101", invoice=COMPANY)))
        self.assertEqual(counts, {"customers": 1, "exported": 1, "no_email": 0, "blocked": 0, "company": 1, "with_invoice_address": 1})
        row = rows[0]
        self.assertEqual([row["email"], row["email_as_written"]], ["anna@example.test", "Anna@Example.test"])
        self.assertEqual(row["shipping"]["country_code"], "hu")
        self.assertEqual(row["invoice"]["tax_number"], "12345678-1-12")
        self.assertEqual(row["registered_at"], "2021.03.04 12:00:00")
        text = json.dumps(rows, ensure_ascii=False)
        for leaked in ("192.0.2.1", "hivatkozo.invalid", "titkos", "Subscribed", "Balance", "120"):
            self.assertNotIn(leaked, text, leaked)

    def test_an_empty_invoice_address_is_no_address(self):
        rows, counts = export.export_rows(answer(customer("101", invoice="<Name></Name><CountryCode>hu</CountryCode>")))
        self.assertIsNone(rows[0]["invoice"])
        self.assertEqual(counts["with_invoice_address"], 0)

    def test_a_blocked_customer_and_its_payment_restrictions_are_marked(self):
        extra = (
            "<Restrictions><Restriction><Id>873538</Id><Type>payment_method</Type><Name>Utanvet</Name></Restriction>"
            "<Restriction><Id>9</Id><Type>shipping_method</Type></Restriction></Restrictions>"
            "<Group><Id>1217694</Id><Name>Torzs</Name></Group><Discount><Direct>20</Direct></Discount>"
        )
        rows, counts = export.export_rows(answer(customer("101", authorize="no", extra=extra)))
        self.assertEqual(
            [rows[0]["blocked"], rows[0]["payment_restrictions"], rows[0]["group_id"], rows[0]["direct_discount"], counts["blocked"]],
            [True, ["873538"], "1217694", 20, 1],
        )

    def test_a_customer_without_an_address_is_counted_not_dropped_silently(self):
        rows, counts = export.export_rows(answer(customer("101"), customer("102", email="nem-cim")))
        self.assertEqual([len(rows), counts["no_email"]], [1, 1])

    def test_refuses_what_it_cannot_trust(self):
        for bad, why in [
            (answer(customer("101"), customer("101", email="b@example.test")), "Id repeats"),
            (answer(customer("A1")), "digits-only"),
            (answer(customer("101"), customer("102", email="ANNA@example.test")), "two customers"),
            ("<Error><Message>x</Message></Error>", "Error"),
            ("<Products></Products>", "root"),
            ('<!DOCTYPE x [<!ENTITY e "y">]><Customers></Customers>', "DOCTYPE"),
            ("<Customers><Customer>", "not valid XML"),
        ]:
            with self.assertRaises(export.ExportError) as caught:
                export.export_rows(bad)
            self.assertIn(why, str(caught.exception))


if __name__ == "__main__":
    unittest.main()
