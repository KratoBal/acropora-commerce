"""Tests of scripts/unas-points-export.py (card 4093890a).

Run: cd <repo root> && python3 -m unittest scripts/test_unas_points_export.py -v

WHAT TURNS RED: a fractional balance turned whole by the export (the rounding is the plan's), a customer without a balance written as
zero, a customer with a balance and no address dropped without a count, the extra fields (name, phone, address) leaking into the rows,
a repeated Id, an Error root or another root accepted, a DOCTYPE accepted. No test here holds a real customer: every value is made up.
"""

import importlib.util
import json
import pathlib
import unittest

SPEC = importlib.util.spec_from_file_location("export", pathlib.Path(__file__).with_name("unas-points-export.py"))
export = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(export)


def answer(*customers):
    return "<Customers>" + "".join(customers) + "</Customers>"


def customer(unas_id, email="Anna@Example.test", balance="120", extra=""):
    pts = "" if balance is None else f"<PointsAccount><Balance>{balance}</Balance></PointsAccount>"
    return f"<Customer><Id>{unas_id}</Id><Email>{email}</Email><Contact><Name>Teszt Anna</Name><Phone>000</Phone></Contact>{pts}{extra}</Customer>"


class ExportRows(unittest.TestCase):
    def test_keeps_only_id_address_and_balance(self):
        rows, counts = export.export_rows(answer(customer("101")))
        self.assertEqual(rows, [{"unas_id": "101", "email": "Anna@Example.test", "balance": 120}])
        self.assertNotIn("Teszt", json.dumps(rows))
        self.assertEqual(counts, {"customers": 1, "exported": 1, "no_balance": 0, "no_email": 0})

    def test_a_fractional_balance_stays_fractional(self):
        rows, _ = export.export_rows(answer(customer("101", balance="12.5")))
        self.assertEqual(rows[0]["balance"], 12.5)

    def test_zero_is_a_balance_and_a_missing_one_is_not(self):
        rows, counts = export.export_rows(answer(customer("101", balance="0"), customer("102", balance=None)))
        self.assertEqual([r["unas_id"] for r in rows], ["101"])
        self.assertEqual(counts["no_balance"], 1)

    def test_a_balance_without_an_address_is_counted_not_dropped_silently(self):
        rows, counts = export.export_rows(answer(customer("101", email="")))
        self.assertEqual(rows, [])
        self.assertEqual(counts["no_email"], 1)

    def test_refuses_what_it_cannot_trust(self):
        for bad in (
            "<Error><Message>x</Message></Error>",
            "<Orders></Orders>",
            "not xml",
            answer(customer("101"), customer("101")),
            answer(customer("abc")),
            answer(customer("101", balance="sok")),
            '<!DOCTYPE x [<!ENTITY e "y">]>' + answer(customer("101")),
        ):
            with self.assertRaises(export.ExportError, msg=bad[:30]):
                export.export_rows(bad)


if __name__ == "__main__":
    unittest.main()
