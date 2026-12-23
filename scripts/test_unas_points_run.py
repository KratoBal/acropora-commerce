"""Tests of scripts/unas-points-run.py (V1 K7, card 4093890a).

Run: cd <repo root> && python3 -m unittest scripts/test_unas_points_run.py -v

WHAT TURNS RED: an argument word the import script's decoder would not read (the shape is the TypeScript `decodeOpeningInput`: mode, file, and for apply
two whole numbers); an apply or a reverse without its confirmation numbers; a live shop's name dropped, or
accepted in a shape the decoder refuses; a relative path; a summary that carries a masked address or a name onto the card; a plan
that does not add up passing; a log without a plan passing; an unreadable section line accepted. Every value here is made up.
"""

import base64
import contextlib
import importlib.util
import io
import json
import pathlib
import unittest

SPEC = importlib.util.spec_from_file_location("run", pathlib.Path(__file__).with_name("unas-points-run.py"))
run = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(run)


def decode(word):
    return json.loads(base64.b64decode(word))


LOG = "\n".join(
    [
        "info: starting",
        'MEASURE-RESULT file {"rows":5,"problems":[]}',
        'MEASURE-RESULT plan {"counts":{"to_credit":3,"unpaired":1,"zero":1},"credits":3,"credit_points":410,"rows":5}',
        'MEASURE-RESULT unpaired [{"unas_id":"1042","email":"a***@example.test","balance":50}]',
        'MEASURE-RESULT negative []',
        "info: done",
    ]
)


class Args(unittest.TestCase):
    def test_plan_word_decodes_to_the_object_the_script_reads(self):
        self.assertEqual(decode(run.encode_args("plan", "/data/rows.json")), {"mode": "plan", "file": "/data/rows.json"})

    def test_apply_repeats_the_plans_two_numbers(self):
        self.assertEqual(
            decode(run.encode_args("apply", "/data/rows.json", 3, 410)),
            {"mode": "apply", "file": "/data/rows.json", "confirm_credits": 3, "confirm_points": 410},
        )

    def test_apply_without_numbers_or_with_a_relative_path_or_a_bad_mode_stops(self):
        for args in (("apply", "/x.json", None, 410), ("apply", "/x.json", 3, None), ("apply", "/x.json", True, 1), ("plan", "rows.json"), ("write", "/x.json")):
            with self.assertRaises(run.RunError, msg=str(args)):
                run.encode_args(*args)

    def test_reverse_repeats_the_reversal_plans_two_numbers(self):
        self.assertEqual(decode(run.encode_args("reverse-plan", "/data/rows.json")), {"mode": "reverse-plan", "file": "/data/rows.json"})
        self.assertEqual(
            decode(run.encode_args("reverse", "/data/rows.json", 3, 410)),
            {"mode": "reverse", "file": "/data/rows.json", "confirm_reversals": 3, "confirm_points": 410},
        )
        with self.assertRaises(run.RunError):
            run.encode_args("reverse", "/data/rows.json", None, 410)

    def test_the_live_shops_name_goes_into_a_write_only(self):
        for mode in ("apply", "reverse"):
            self.assertEqual(decode(run.encode_args(mode, "/x.json", 3, 410, "shop.example.test"))["confirm_live_shop"], "shop.example.test")
            self.assertNotIn("confirm_live_shop", decode(run.encode_args(mode, "/x.json", 3, 410)))
            for bad in ("", "yes", "https://shop.example.test", "shop.example.test/hu", "Shop.Example.Test"):
                with self.assertRaises(run.RunError, msg=bad):
                    run.encode_args(mode, "/x.json", 3, 410, bad)
        for mode in ("plan", "reverse-plan"):
            with self.assertRaises(run.RunError):
                run.encode_args(mode, "/x.json", live_shop="shop.example.test")

    def test_the_live_shop_on_the_command_line_reaches_the_word(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            self.assertEqual(run.main(["args", "reverse", "/a.json", "3", "410", "--live-shop", "shop.example.test"], None), 0)
        self.assertEqual(
            decode(out.getvalue().strip()),
            {"mode": "reverse", "file": "/a.json", "confirm_reversals": 3, "confirm_points": 410, "confirm_live_shop": "shop.example.test"},
        )

    def test_the_command_line_forms(self):
        self.assertEqual(run.main(["args", "plan", "/a.json"], None), 0)
        with self.assertRaises(run.RunError):
            run.main(["args", "apply", "/a.json", "x", "1"], None)


class Summary(unittest.TestCase):
    def test_counts_confirmation_and_problem_ids_only(self):
        text = run.summarize(LOG)
        self.assertIn("confirm_credits=3 confirm_points=410", text)
        self.assertIn("to_credit 3", text)
        self.assertIn("unpaired: 1 (UNAS ids: 1042)", text)
        self.assertIn("Nothing was written", text)
        # no masked address and no balance of a person on the card
        self.assertNotIn("example.test", text)
        self.assertNotIn("a***", text)

    def test_repeat_credits_are_named_only_when_there_are_any(self):
        plan = 'MEASURE-RESULT plan {"counts":{"to_credit":2},"credits":2,"credit_points":9,"repeat_credits":%d,"rows":2}'
        self.assertIn("Of these, 1 were credited before", run.summarize(plan % 1))
        self.assertNotIn("credited before", run.summarize(plan % 0))

    def test_a_non_digit_id_is_shown_as_a_question_mark_not_echoed(self):
        bad = LOG.replace('"1042"', '"Anna K."')
        text = run.summarize(bad)
        self.assertIn("UNAS ids: ?", text)
        self.assertNotIn("Anna", text)

    def test_apply_result_is_carried(self):
        text = run.summarize(LOG + '\nMEASURE-RESULT apply {"credited":3,"points":410}')
        self.assertIn('apply result: {"credited": 3, "points": 410}', text)
        self.assertNotIn("Nothing was written", text)

    def test_nothing_that_names_a_person_survives_in_the_file_problems_or_the_apply_result(self):
        log = (
            'MEASURE-RESULT file {"rows":5,"problems":[{"row":3,"why":"Anna Kovacs, Fo utca 1."}]}\n'
            + LOG.split("\n", 2)[2]
            + '\nMEASURE-RESULT apply {"credited":3,"failed":[{"unas_id":"77","reason":"a@b.test not found"}]}'
        )
        text = run.summarize(log)
        for leaked in ("Anna", "Kovacs", "Fo utca", "a@b.test", "not found"):
            self.assertNotIn(leaked, text)
        self.assertIn('"row": 3', text)
        self.assertIn('"unas_id": "77"', text)
        self.assertIn('"credited": 3', text)

    def test_a_log_without_a_plan_or_with_a_plan_that_does_not_add_up_stops(self):
        with self.assertRaises(run.RunError):
            run.summarize("info: only\nMEASURE-RESULT file {\"rows\":1,\"problems\":[]}")
        with self.assertRaises(run.RunError):
            run.summarize('MEASURE-RESULT plan {"counts":{"to_credit":1},"credits":1,"credit_points":5,"rows":2}')

    def test_a_section_line_that_is_not_json_stops(self):
        with self.assertRaises(run.RunError):
            run.summarize("MEASURE-RESULT plan {not json")


if __name__ == "__main__":
    unittest.main()
