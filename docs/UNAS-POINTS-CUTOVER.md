# The UNAS loyalty balances into the Medusa ledger: the run, step by step (V1 K7, card 4093890a)

The old shop keeps a point balance per customer (UNAS `getCustomer`, `PointsAccount/Balance`). The new shop's loyalty ledger starts from it: ONE `adjustment`
row per customer with a non-zero balance, key `unas-nyito:<UNAS customer id>`, a fractional balance rounded UP. Only the balance moves; history does not.
The scripts talk to no other system: **nothing is ever written to the UNAS**. Steps 2 to 6 run on the test shop; the live shop is written
only with the extra confirmation of "The live run" below, by the owner's word.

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

`apply` REFUSES unless `STRIPE_API_KEY` is a Stripe TEST key (proof that this is the test shop; the live shop has its own way in,
below) and the two numbers repeat the plan exactly. A second
`apply` on the same file credits nothing: the keys `unas-nyito:<id>` already exist with the same points (`already_applied`), so the plan's credit count is 0 and the confirmation must be 0 and 0.

## The way back

```bash
python3 scripts/unas-points-run.py args reverse-plan /path/rows.json                      # writes nothing
python3 scripts/unas-points-run.py args reverse /path/rows.json <reversals> <points>      # the two numbers of the `reversal-plan` line
```

From the SAME rows file the import ran from. One opposite row per opening row, key `unas-nyito-vissza:<id>`. A customer who spent since is listed
(`overdraw`) and not written.

**A second switchover after a reversed one works with the same commands.** A customer whose opening was taken back is credited again by a later `apply`,
with the balance of the NEW rows file, in a new round: `unas-nyito:<id>:2`, and its way back is `unas-nyito-vissza:<id>:2`. The plan's `repeat_credits`
(and the summary) says how many credits are such; on a first switchover it is 0. While an opening stands, nothing is written for the customer in any
round. A customer the reverse could not take back (`overdraw`) keeps the opening, so the next plan shows them as `already_applied` or `changed_since`:
their difference is a person's decision.

`summary` reads a plan or an apply log only; of a reverse run read the `reversal-plan`, `overdraw` and `reverse` lines themselves.

## The live run

Only by the owner's word, once, in the switchover's break, after the last UNAS sync. `apply` and `reverse` take one more thing, the live storefront's host name:

```bash
python3 scripts/unas-points-run.py args apply   /path/rows.json <credits> <points>   --live-shop <the live storefront's host>
python3 scripts/unas-points-run.py args reverse /path/rows.json <reversals> <points> --live-shop <the live storefront's host>
```

With it the script writes only if the backend it runs in proves to be that shop, by all three at once: `STRIPE_API_KEY` is a Stripe LIVE key,
`ACROPORA_SHOP_ENV` is `production`, and `ACROPORA_STOREFRONT_URL` is an https address with the named host. The plan's two numbers are needed as on the test shop.

Every run, a plan too, prints what the backend is: `MEASURE-RESULT shop {"stripe_key":"live","production":true,"storefront_host":"..."}`. Read this line
in the plan run BEFORE the break: if one of the three is not right there, the write would be refused in the break.

| the backend | without `--live-shop` | with `--live-shop` |
| --- | --- | --- |
| test key, not production (the test shop) | writes | refused |
| test key, production (the live shop before its live key) | refused | refused |
| live key, not production | refused | refused |
| live key, production, another host or no https address | refused | refused |
| live key, production, the named host (the live shop) | refused | writes |

## What this does NOT do

- **Write to the UNAS**, send mail, or change a customer. Only ledger rows are written.
