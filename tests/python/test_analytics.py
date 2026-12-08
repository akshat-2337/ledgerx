"""Unit tests for src/python/analytics.py under ordinary CPython.

Run from the repository root:  python -m unittest discover -s tests/python
"""

from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src" / "python"))

import analytics as A  # noqa: E402

FIXTURE = json.loads((ROOT / "tests" / "fixtures" / "analytics-brief.json").read_text(encoding="utf-8"))
DEFAULT_CATS = FIXTURE["categories"]


def request(transactions=None, *, today="2026-12-08", currency="INR", cats=None, **filters):
    f = {"preset": "custom", "customStart": "2026-12-01", "customEnd": "2026-12-08", "categories": None, "compare": False, "granularity": "auto"}
    f.update(filters)
    return {
        "protocolVersion": 1,
        "requestId": 1,
        "dataRevision": 1,
        "today": today,
        "currency": currency,
        "categories": copy.deepcopy(DEFAULT_CATS if cats is None else cats),
        "transactions": copy.deepcopy(FIXTURE["transactions"] if transactions is None else transactions),
        "filters": f,
    }


_seq = 0


def tx(date, amount, direction="TO", category="food", counterparty="Shop", title=None, created=None):
    global _seq
    _seq += 1
    return {
        "id": f"t{_seq:05d}",
        "title": title or f"Item {_seq}",
        "amountPaise": amount,
        "direction": direction,
        "counterparty": counterparty,
        "category": category,
        "transactionDate": date,
        "createdAt": created or f"2026-01-01T00:00:{_seq % 60:02d}.{_seq:03d}Z",
        "updatedAt": "2026-01-01T00:00:00.000Z",
    }


def analysis(req):
    return A.compute(req)["analysis"]


def row(a, key):
    return next(r for r in a["categories"] if r["key"] == key)


class BriefFixture(unittest.TestCase):
    def setUp(self):
        self.result = A.compute(request(**{"compare": True}))
        self.a = self.result["analysis"]
        self.s = self.a["summary"]

    def test_headline_metrics(self):
        self.assertEqual(self.s["spent"], 100000)
        self.assertEqual(self.s["received"], 1000000)
        self.assertEqual(self.s["net"], 900000)
        self.assertEqual(self.s["purchaseCount"], 4)
        self.assertEqual(self.s["averagePurchase"]["rounded"], 25000)
        self.assertEqual(self.s["averageDaily"]["rounded"], 12500)
        self.assertEqual(A.format_money(self.s["net"], "INR", plus=True), "+₹9,000.00")

    def test_categories_include_uncategorised_and_zero_rows(self):
        self.assertEqual(row(self.a, "cat:food")["spent"], 50000)
        self.assertEqual(row(self.a, "cat:food")["sharePct"], 50)
        self.assertEqual(row(self.a, "cat:travel")["sharePct"], 10)
        self.assertEqual(row(self.a, "uncat")["spent"], 40000)
        self.assertEqual(row(self.a, "uncat")["sharePct"], 40)
        self.assertEqual(row(self.a, "cat:miscellaneous")["spent"], 0)
        self.assertEqual([r["key"] for r in self.a["categories"]], ["cat:food", "cat:travel", "cat:miscellaneous", "uncat"])
        self.assertEqual(sum(r["spent"] for r in self.a["categories"]), self.s["spent"])
        # Zero categories stay in the table but are not donut slices.
        donut = self.a["charts"]["categoryDonut"]["data"][0]
        self.assertEqual(donut["labels"], ["Food", "Uncategorised", "Travel"])
        self.assertEqual(sum(donut["values"]), 100000)
        self.assertIn("#8a8f98", donut["marker"]["colors"])

    def test_median_largest_spend_free(self):
        self.assertEqual(self.s["medianPurchase"]["rounded"], 25000)
        self.assertEqual(self.s["largestPurchase"]["counterparty"], "Bookshop")
        self.assertEqual(self.s["largestPurchase"]["amount"], 40000)
        self.assertEqual(self.s["spendFreeDays"], 4)

    def test_comparison(self):
        c = self.a["comparison"]
        self.assertEqual((c["start"], c["end"]), ("2026-11-23", "2026-11-30"))
        self.assertEqual(c["previousSpent"], 20000)
        self.assertEqual(c["status"], "increase")
        self.assertEqual(c["changePct"], 400)

    def test_future_record_excluded(self):
        self.assertEqual(self.result["futureExcludedCount"], 1)
        self.assertNotIn("fx-7", self.a["scope"]["ids"])
        self.assertEqual(self.result["transactionCount"], 7)

    def test_food_only(self):
        a = analysis(request(**{"categories": ["cat:food"]}))
        s = a["summary"]
        self.assertEqual((s["spent"], s["received"], s["purchaseCount"], s["net"]), (50000, 0, 2, -50000))
        self.assertEqual(s["averagePurchase"]["rounded"], 25000)
        self.assertEqual(s["averageDaily"]["rounded"], 6250)
        self.assertEqual(A.format_money(s["net"], "INR"), "−₹500.00")

    def test_weekdays(self):
        w = {d["label"]: d for d in self.a["weekdays"]}
        self.assertEqual(w["Tuesday"]["occurrences"], 2)
        self.assertEqual(w["Tuesday"]["spent"], 30000)
        self.assertEqual(w["Tuesday"]["average"]["rounded"], 15000)
        self.assertEqual(w["Wednesday"]["spent"], 10000)
        self.assertEqual(w["Thursday"]["spent"], 20000)
        self.assertEqual(w["Friday"]["spent"], 40000)
        self.assertEqual(w["Monday"]["occurrences"], 1)

    def test_opening_balance_is_irrelevant(self):
        req = request(**{"compare": True})
        req["openingBalancePaise"] = 99999999
        self.assertEqual(A.compute(req)["analysis"]["summary"], self.s)

    def test_insights(self):
        ids = [i["id"] for i in self.a["insights"]]
        self.assertEqual(ids, ["top-category", "spending-change", "top-counterparty", "spend-free-days"])
        top_cp = self.a["insights"][2]
        self.assertEqual((top_cp["label"], top_cp["amount"]), ("Canteen", 50000))

    def test_totals_reconcile_across_charts(self):
        a = self.a
        self.assertEqual(sum(b["spent"] for b in a["buckets"]), a["summary"]["spent"])
        stack = a["charts"]["categoryStack"]["data"]
        self.assertAlmostEqual(sum(sum(t["y"]) for t in stack), 1000.0)
        self.assertEqual(sum(w["spent"] for w in a["weekdays"]), a["summary"]["spent"])
        self.assertEqual(a["granularity"], "day")
        self.assertEqual(len(a["buckets"]), 8)

    def test_json_bridge(self):
        out = json.loads(A.compute_json(json.dumps(request())))
        self.assertTrue(out["ok"])
        self.assertEqual((out["requestId"], out["dataRevision"], out["protocolVersion"]), (1, 1, 1))


class EdgeCases(unittest.TestCase):
    def test_empty_input(self):
        res = A.compute(request([]))
        a = res["analysis"]
        self.assertEqual(a["summary"]["spent"], 0)
        self.assertIsNone(a["summary"]["averagePurchase"])
        self.assertIsNone(a["summary"]["medianPurchase"])
        self.assertIsNone(a["summary"]["largestPurchase"])
        self.assertEqual(a["summary"]["spendFreeDays"], 8)
        self.assertEqual(a["charts"], {})
        self.assertEqual(a["insights"], [])

    def test_all_time_without_records(self):
        res = A.compute(request([], preset="all"))
        self.assertIsNone(res["range"])
        self.assertIsNone(res["analysis"])

    def test_all_time_starts_at_earliest_eligible_record(self):
        res = A.compute(request([tx("2026-12-20", 100), tx("2026-10-05", 100, category="travel")], preset="all", compare=True))
        self.assertEqual(res["range"], {"start": "2026-10-05", "end": "2026-12-08", "days": 65})
        self.assertEqual(res["analysis"]["comparison"], {"enabled": False, "reason": "all-time"})

    def test_income_only(self):
        a = analysis(request([tx("2026-12-02", 5000, "FROM")]))
        self.assertEqual((a["summary"]["spent"], a["summary"]["received"], a["summary"]["net"]), (0, 5000, 5000))
        self.assertNotIn("categoryDonut", a["charts"])
        self.assertIn("cashFlow", a["charts"])
        self.assertIsNone(row(a, "cat:food")["sharePct"])

    def test_fractional_average_rounds_half_up(self):
        a = analysis(request([tx("2026-12-01", 100), tx("2026-12-01", 100), tx("2026-12-02", 101)]))
        avg = a["summary"]["averagePurchase"]
        self.assertEqual((avg["num"], avg["den"], avg["rounded"]), (301, 3, 100))
        a = analysis(request([tx("2026-12-01", 1), tx("2026-12-01", 2)]))
        self.assertEqual(a["summary"]["averagePurchase"]["rounded"], 2)  # 1.5 -> 2
        self.assertEqual(a["summary"]["medianPurchase"]["rounded"], 2)
        daily = analysis(request([tx("2026-12-01", 100)]))["summary"]["averageDaily"]
        self.assertEqual((daily["num"], daily["den"], daily["rounded"]), (25, 2, 13))  # 12.5 -> 13

    def test_tied_largest_purchase_is_stable(self):
        a = analysis(request([tx("2026-12-03", 500, title="Later"), tx("2026-12-02", 500, title="Earlier"), tx("2026-12-02", 400)]))
        self.assertEqual(a["summary"]["largestPurchase"]["title"], "Earlier")

    def test_unknown_ids_combine_into_uncategorised(self):
        res = A.compute(request([tx("2026-12-01", 100, category="gone-1"), tx("2026-12-02", 200, category="gone-2")]))
        a = res["analysis"]
        self.assertEqual(row(a, "uncat")["spent"], 300)
        self.assertEqual([o["key"] for o in res["categoryOptions"]][-1], "uncat")
        self.assertEqual(res["categoryOptions"][-1]["ids"], ["gone-1", "gone-2"])
        self.assertEqual(a["summary"]["spent"], 300)

    def test_uncategorised_key_cannot_collide(self):
        cats = DEFAULT_CATS + [{"id": "uncat", "label": "Real uncat", "color": "#123456"}]
        res = A.compute(request([tx("2026-12-01", 100, category="uncat"), tx("2026-12-01", 50, category="gone")], cats=cats))
        self.assertEqual(row(res["analysis"], "cat:uncat")["spent"], 100)
        self.assertEqual(row(res["analysis"], "uncat")["spent"], 50)

    def test_renamed_and_recoloured_categories(self):
        cats = [dict(c) for c in DEFAULT_CATS]
        cats[0]["label"], cats[0]["color"] = "Meals", "#112233"
        a = analysis(request(cats=cats))
        self.assertEqual(row(a, "cat:food")["label"], "Meals")
        donut = a["charts"]["categoryDonut"]["data"][0]
        self.assertEqual(donut["marker"]["colors"][0], "#112233")

    def test_shared_colours_keep_colour_and_get_pattern(self):
        cats = [dict(c) for c in DEFAULT_CATS]
        cats[1]["color"] = cats[0]["color"]
        res = A.compute(request(cats=cats))
        opts = {o["key"]: o for o in res["categoryOptions"]}
        self.assertEqual(opts["cat:travel"]["color"], "#d9a400")
        self.assertEqual(opts["cat:food"]["pattern"], "")
        self.assertNotEqual(opts["cat:travel"]["pattern"], "")

    def test_multi_and_empty_selection(self):
        a = analysis(request(**{"categories": ["cat:food", "uncat"]}))
        self.assertEqual(a["summary"]["spent"], 90000)
        self.assertEqual([r["key"] for r in a["categories"]], ["cat:food", "uncat"])
        res = A.compute(request(**{"categories": []}))
        self.assertTrue(res["filtered"])
        self.assertEqual(res["analysis"]["summary"]["spent"], 0)
        self.assertEqual(res["analysis"]["summary"]["received"], 0)
        self.assertEqual(res["analysis"]["categories"], [])
        # Category changes never move date boundaries.
        self.assertEqual(res["range"], A.compute(request())["range"])

    def test_currency_independent_integer_math(self):
        inr = A.compute(request(currency="INR"))["analysis"]["summary"]
        usd = A.compute(request(currency="USD"))["analysis"]["summary"]
        self.assertEqual(inr, usd)
        self.assertEqual(A.format_money(123456789, "INR"), "₹12,34,567.89")
        self.assertEqual(A.format_money(123456789, "USD"), "$1,234,567.89")

    def test_safe_integer_overflow(self):
        big = A.MAX_SAFE_INTEGER
        out = json.loads(A.compute_json(json.dumps(request([tx("2026-12-01", big), tx("2026-12-02", big)]))))
        self.assertFalse(out["ok"])
        self.assertEqual(out["error"]["code"], "overflow")
        bad = json.loads(A.compute_json(json.dumps(request([tx("2026-12-01", big + 1)]))))
        self.assertEqual(bad["error"]["code"], "invalid-input")

    def test_no_prior_records_and_zero_prior_spend(self):
        a = analysis(request([tx("2026-12-01", 100)], compare=True))
        self.assertEqual(a["comparison"]["status"], "no-previous-records")
        self.assertIsNone(a["comparison"]["changePct"])
        a = analysis(request([tx("2026-12-01", 100), tx("2026-11-25", 999, "FROM")], compare=True))
        self.assertEqual(a["comparison"]["status"], "no-previous-spending")
        a = analysis(request([tx("2026-11-25", 999, "FROM")], compare=True))
        self.assertEqual(a["comparison"]["status"], "no-change")
        a = analysis(request([tx("2026-12-01", 100), tx("2026-11-25", 200)], compare=True))
        self.assertEqual((a["comparison"]["status"], a["comparison"]["changePct"]), ("decrease", -50))

    def test_comparison_respects_category_filter(self):
        a = analysis(request(compare=True, **{"categories": ["cat:travel"]}))
        self.assertEqual(a["comparison"]["status"], "no-previous-records")

    def test_range_validation(self):
        for start, end, msg in [("2026-12-05", "2026-12-01", "start date"), ("2026-12-01", "2026-12-09", "after today"), ("2026-02-30", "2026-03-01", "real calendar")]:
            out = json.loads(A.compute_json(json.dumps(request(customStart=start, customEnd=end))))
            self.assertFalse(out["ok"])
            self.assertIn(msg, out["error"]["message"])
        out = json.loads(A.compute_json(json.dumps(request(customStart="", customEnd="2026-12-01"))))
        self.assertEqual(out["error"]["code"], "invalid-range")

    def test_protocol_mismatch(self):
        req = request()
        req["protocolVersion"] = 99
        self.assertEqual(json.loads(A.compute_json(json.dumps(req)))["error"]["code"], "protocol-mismatch")

    def test_no_nan_or_infinity_in_output(self):
        text = A.compute_json(json.dumps(request(compare=True, preset="last-90")))
        self.assertNotIn("NaN", text)
        self.assertNotIn("Infinity", text)


class Presets(unittest.TestCase):
    def rng(self, preset, today):
        return A.resolve_range(preset, None, None, A.parse_date(today, "t"), None)

    def test_presets(self):
        t = "2026-12-08"
        self.assertEqual([d.isoformat() for d in self.rng("this-month", t)], ["2026-12-01", "2026-12-08"])
        self.assertEqual([d.isoformat() for d in self.rng("last-month", t)], ["2026-11-01", "2026-11-30"])
        self.assertEqual([d.isoformat() for d in self.rng("last-30", t)], ["2026-11-09", "2026-12-08"])
        self.assertEqual([d.isoformat() for d in self.rng("last-90", t)], ["2026-09-10", "2026-12-08"])
        self.assertEqual([d.isoformat() for d in self.rng("this-year", t)], ["2026-01-01", "2026-12-08"])

    def test_year_and_leap_boundaries(self):
        self.assertEqual([d.isoformat() for d in self.rng("last-month", "2027-01-15")], ["2026-12-01", "2026-12-31"])
        self.assertEqual([d.isoformat() for d in self.rng("last-month", "2028-03-01")], ["2028-02-01", "2028-02-29"])
        self.assertEqual([d.isoformat() for d in self.rng("last-30", "2028-03-01")], ["2028-02-01", "2028-03-01"])
        s, e = A.comparison_range(A.date(2028, 3, 1), A.date(2028, 3, 31))
        self.assertEqual((s.isoformat(), e.isoformat()), ("2028-01-30", "2028-02-29"))

    def test_leap_day_record(self):
        a = analysis(request([tx("2028-02-29", 700)], today="2028-03-02", customStart="2028-02-27", customEnd="2028-03-02"))
        b = {x["start"]: x for x in a["buckets"]}
        self.assertEqual(b["2028-02-29"]["spent"], 700)
        self.assertEqual(len(a["buckets"]), 5)


class Buckets(unittest.TestCase):
    def test_auto_thresholds(self):
        self.assertEqual(A.auto_granularity(45), "day")
        self.assertEqual(A.auto_granularity(46), "week")
        self.assertEqual(A.auto_granularity(180), "week")
        self.assertEqual(A.auto_granularity(181), "month")

    def test_partial_monday_weeks(self):
        b = A.build_buckets(A.date(2026, 12, 3), A.date(2026, 12, 20), "week")  # Thu..Sun
        self.assertEqual([(x.isoformat(), y.isoformat(), p) for x, y, p in b], [
            ("2026-12-03", "2026-12-06", True),
            ("2026-12-07", "2026-12-13", False),
            ("2026-12-14", "2026-12-20", False),
        ])

    def test_clipped_months_and_year_boundary(self):
        b = A.build_buckets(A.date(2026, 11, 15), A.date(2027, 1, 10), "month")
        self.assertEqual([(x.isoformat(), y.isoformat(), p) for x, y, p in b], [
            ("2026-11-15", "2026-11-30", True),
            ("2026-12-01", "2026-12-31", False),
            ("2027-01-01", "2027-01-10", True),
        ])
        self.assertEqual(A.bucket_label(A.date(2027, 1, 1), A.date(2027, 1, 10), "month", True, True), "Jan 2027 (1–10)")

    def test_zero_filled_buckets_and_same_boundaries(self):
        a = analysis(request([tx("2026-12-02", 100), tx("2026-12-05", 50, "FROM")], granularity="day"))
        self.assertEqual([b["spent"] for b in a["buckets"]], [0, 100, 0, 0, 0, 0, 0, 0])
        flow = a["charts"]["cashFlow"]["data"]
        trend = a["charts"]["trend"]["data"][0]
        self.assertEqual(flow[0]["x"], trend["x"])
        self.assertEqual(flow[0]["y"][4], 0.5)

    def test_manual_granularity_and_daily_limit(self):
        a = analysis(request(granularity="week"))
        self.assertEqual(a["granularity"], "week")
        self.assertEqual([b["partial"] for b in a["buckets"]], [True, True])  # Tue-Sun, Mon-Tue
        a = analysis(request([tx("2025-01-01", 1)], preset="all", granularity="day"))
        self.assertEqual(a["granularity"], "month")
        self.assertIsNotNone(a["granularityNote"])

    def test_comparison_buckets_align_by_relative_day(self):
        a = analysis(request([tx("2026-11-24", 300), tx("2026-12-02", 100)], compare=True))
        b = a["buckets"]
        self.assertEqual((b[0]["previousStart"], b[1]["previousStart"]), ("2026-11-23", "2026-11-24"))
        self.assertEqual(b[1]["previousSpent"], 300)

    def test_weekday_denominators(self):
        self.assertEqual(A.weekday_occurrences(A.date(2026, 12, 1), A.date(2026, 12, 8)), [1, 2, 1, 1, 1, 1, 1])
        self.assertEqual(A.weekday_occurrences(A.date(2026, 12, 1), A.date(2026, 12, 3)), [0, 1, 1, 1, 0, 0, 0])
        a = analysis(request([tx("2026-12-01", 100)], customStart="2026-12-01", customEnd="2026-12-03"))
        mon = a["weekdays"][0]
        self.assertIsNone(mon["average"])
        avg_trace = a["charts"]["weekdayAverage"]["data"][0]
        self.assertIsNone(avg_trace["y"][0])


class Counterparties(unittest.TestCase):
    def test_grouping_and_labels(self):
        txs = [
            tx("2026-12-01", 100, counterparty="  Canteen "),
            tx("2026-12-01", 100, counterparty="canteen"),
            tx("2026-12-01", 100, counterparty="Canteen"),
            tx("2026-12-01", 100, counterparty="Canteen  Two"),
            tx("2026-12-01", 100, counterparty="Canteen-Two"),
            tx("2026-12-01", 100, counterparty=""),
        ]
        a = analysis(request(txs))
        labels = {c["label"]: c["spent"] for c in a["counterparties"]}
        self.assertEqual(labels["Canteen"], 300)
        self.assertEqual(labels["Canteen Two"], 100)
        self.assertEqual(labels["Canteen-Two"], 100)
        self.assertEqual(labels[A.UNKNOWN_COUNTERPARTY], 100)

    def test_top_ten_sorted_stably(self):
        txs = [tx("2026-12-01", 100, counterparty=f"P{i:02d}") for i in range(12)]
        a = analysis(request(txs))
        self.assertEqual(a["counterpartyCount"], 12)
        self.assertEqual([c["label"] for c in a["counterparties"]], [f"P{i:02d}" for i in range(10)])

    def test_untrusted_text_is_escaped_in_chart_specs(self):
        evil = '<a href="javascript:alert(1)">x</a>'
        a = analysis(request([tx("2026-12-01", 100, counterparty=evil)]))
        rendered = [t.get("hovertext") for c in a["charts"].values() for t in c["data"]]
        rendered += [c["layout"].get("yaxis", {}).get("ticktext") for c in a["charts"].values()]
        spec = json.dumps(rendered)
        self.assertNotIn("<a href", spec)
        self.assertIn("&lt;a href", spec)


class Performance(unittest.TestCase):
    def test_ten_thousand_transactions(self):
        import random
        import time

        rnd = random.Random(42)
        txs = [
            tx(f"2026-{rnd.randint(1, 12):02d}-{rnd.randint(1, 28):02d}", rnd.randint(100, 500000), rnd.choice(["TO", "TO", "TO", "FROM"]), rnd.choice(["food", "travel", "miscellaneous", "gone"]), f"Shop {rnd.randint(1, 300)}")
            for _ in range(10_000)
        ]
        req = request(txs, preset="this-year", compare=True)
        started = time.perf_counter()
        text = A.compute_json(json.dumps(req))
        elapsed = time.perf_counter() - started
        out = json.loads(text)
        self.assertTrue(out["ok"])
        a = out["result"]["analysis"]
        self.assertEqual(sum(r["spent"] for r in a["categories"]), a["summary"]["spent"])
        self.assertLess(elapsed, 5)


if __name__ == "__main__":
    unittest.main()
