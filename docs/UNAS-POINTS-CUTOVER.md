# The UNAS loyalty balances into the Medusa ledger: the run, step by step (V1 K7, card 4093890a)

The old shop keeps a point balance per customer (UNAS `getCustomer`, `PointsAccount/Balance`). The new shop's loyalty ledger starts from it: ONE `adjustment`
row per customer with a non-zero balance, key `unas-nyito:<UNAS customer id>`, a fractional balance rounded UP. Only the balance moves; history does not.
The scripts talk to no other system: **nothing is ever written to the UNAS**, and the live shop is not touched by anything below.

## Who does what

| step | who | what |
| --- | --- | --- |
| 1 | the holder of the UNAS key (the `sec-unas` group) | reads `getCustomer` from the UNAS (read only) and makes the rows file |
| 2 | the developer | makes the `plan` word, the task runs the plan |
| 3 | whoever can read the task log (the Coolify UI) | saves the log to a file |
| 4 | the developer | `summary` of the log, posted on the kanban card |
| 5 | the owner or the lead | approves the plan's two numbers |
| 6 | the developer | makes the `apply` word with those numbers, the task runs it |

## 1. The rows file (the UNAS key holder)

```bash
bash scripts/unas.sh get getCustomer params.xml | python3 scripts/unas-points-export.py > /path/rows.json
```

`rows.json` holds `[{"unas_id":"123","email":"a@b.hu","balance":120}, ...]`: the id, the address and the balance, nothing else. The summary on stderr is
counts only (customers, exported, `no_balance`, `no_email`, `bad_balance` with the UNAS ids of the bad ones). The file stays with its maker; the path
you give the task must be readable by the task (the same machine as the backend app).

**At the cutover the balances are read again**, from the UNAS, right before the plan: customers keep buying and collecting points until the old shop
stops, so a file from an earlier day is stale. **A re-read does not top up a customer an earlier run already credited:** the plan finds the stored key
`unas-nyito:<id>` with other points and calls the customer `changed_since`, leaves the stored row alone (a second credit would double what moved) and does not
credit it. A balance that moved after a test `apply` is therefore a difference somebody decides on (a separate adjustment), not something the opening run fixes.

## 2. The plan (writes nothing)

```bash
python3 scripts/unas-points-run.py args plan /path/rows.json        # prints ONE word
```

One run of a one-off Coolify task on the TEST backend app (the same carrier as `TEST-REFUND-MEASUREMENT.md`; `medusa exec` takes positional arguments only):

```bash
cd /app && npx medusa exec ./src/scripts/import-unas-points.ts <the word> || true
```

## 3-4. The summary for the card

The task writes `MEASURE-RESULT <section> <json>` lines to its log. Save the log, then:

```bash
python3 scripts/unas-points-run.py summary < task.log
```

It prints the counts of the plan, the two numbers an `apply` must repeat, and per problem status the count and the UNAS ids (digits only). The masked
address the script prints for an unpaired customer is dropped: nothing that names a person goes on a card. It stops on a log without a plan or with a plan
that does not add up to the rows, so a half run cannot be read as a result.

Card text template (paste the summary under it):

```
UNAS points opening, PLAN run (nothing written)
Rows file made: <date, by whom>   Run: <date>   Backend commit: <sha>
<the summary output>
Decision needed: apply these two numbers? (credits N, points M)
```

## 5-6. The apply

Only after the plan's numbers are approved:

```bash
python3 scripts/unas-points-run.py args apply /path/rows.json <credits> <points>
```

`apply` REFUSES unless `STRIPE_API_KEY` is a Stripe TEST key (proof that this is the test shop) and the two numbers repeat the plan exactly. A second
`apply` on the same file credits nothing: the keys `unas-nyito:<id>` already exist with the same points (`already_applied`), so the plan's credit count is 0 and the confirmation must be 0 and 0.

## What this does NOT do

- **The live shop.** The TEST-key guard is deliberate: the same script cannot credit the live ledger. Opening the live ledger needs a separate decision (the owner's
  word) and a change of that guard in its own reviewed PR, together with a plan run on the live data, read from the live UNAS the day of the cutover.
- **Write to the UNAS**, send mail, or change a customer. Only ledger rows are written.
