"""LedgerX analytics engine.

Pure Python standard library, so the same module runs under ordinary CPython (unit tests,
``python -m unittest discover -s tests/python``) and under Pyodide inside the analytics Web Worker.

The only entry points are :func:`compute` (dict in, dict out) and :func:`compute_json`
(JSON text in, JSON text out). User data is only ever passed in as JSON data: nothing from a
transaction is ever executed or interpolated into code.

Money is integer minor units (paise / cents) throughout. Ratios (averages, medians) are kept as
exact fractions and rounded half-up only for display. Every integer returned must fit in a
JavaScript safe integer; otherwise an ``overflow`` error is returned instead of a rounded value.
"""

from __future__ import annotations

import calendar
import json
import re
import statistics
import sys
from collections import Counter, defaultdict
from datetime import date, timedelta
from fractions import Fraction
from typing import Any

PROTOCOL_VERSION = 1
MAX_SAFE_INTEGER = 2**53 - 1

UNCATEGORISED_KEY = "uncat"  # real categories are always keyed "cat:<id>", so this can never collide
UNCATEGORISED_LABEL = "Uncategorised"
UNCATEGORISED_COLOR = "#8a8f98"
UNKNOWN_COUNTERPARTY = "Unknown counterparty"

PRESETS = ("this-month", "last-month", "last-30", "last-90", "this-year", "all", "custom")
GRANULARITIES = ("auto", "day", "week", "month")
MAX_DAILY_BUCKET_DAYS = 366
TOP_COUNTERPARTIES = 10

CURRENCY_SYMBOLS = {"INR": "₹", "USD": "$"}
MINUS = "−"
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
WEEKDAY_SHORT = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
# Fill patterns that tell apart categories which share a colour (the colour itself is kept).
PATTERN_SHAPES = ("/", "\\", "x", ".", "+", "-", "|")

_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")


class AnalyticsError(Exception):
    """A structured, user-presentable failure."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


# ───────────────────────────── small helpers ─────────────────────────────


def category_key(category_id: str) -> str:
    return "cat:" + category_id


def parse_date(value: Any, field: str) -> date:
    if not isinstance(value, str) or not _DATE_RE.match(value):
        raise AnalyticsError("invalid-input", f"{field} must be a YYYY-MM-DD date.")
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise AnalyticsError("invalid-input", f"{field} is not a real calendar date.") from None


def days_inclusive(start: date, end: date) -> int:
    return (end - start).days + 1


def half_up(num: int, den: int) -> int:
    """num/den rounded to the nearest integer, halves away from zero. Exact integer arithmetic."""
    if den <= 0:
        raise ValueError("denominator must be positive")
    if num >= 0:
        return (2 * num + den) // (2 * den)
    return -((2 * -num + den) // (2 * den))


def ratio(num: int, den: int) -> dict:
    """An exact money ratio in minor units, plus its half-up rounded display value."""
    f = Fraction(num, den)
    return {"num": f.numerator, "den": f.denominator, "rounded": half_up(f.numerator, f.denominator)}


def pct_tenths(num: int, den: int) -> int:
    """num/den as a percentage in tenths of a percent, rounded half-up (e.g. 1/3 -> 333)."""
    return half_up(num * 1000, den)


def format_pct(tenths: int) -> str:
    sign = MINUS if tenths < 0 else ""
    a = abs(tenths)
    return f"{sign}{a // 10}%" if a % 10 == 0 else f"{sign}{a // 10}.{a % 10}%"


def group_digits(n: int, currency: str) -> str:
    s = str(n)
    if currency == "INR" and len(s) > 3:
        head, tail = s[:-3], s[-3:]
        parts: list[str] = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        return ",".join(parts + [tail])
    return f"{n:,}"


def format_money(minor: int, currency: str, plus: bool = False) -> str:
    """Same output as the app's formatMoney: ₹12,34,567.00 / $1,234,567.00, true minus sign."""
    a = abs(minor)
    body = f"{CURRENCY_SYMBOLS[currency]}{group_digits(a // 100, currency)}.{a % 100:02d}"
    if minor < 0:
        return MINUS + body
    if plus and minor > 0:
        return "+" + body
    return body


def esc(text: str) -> str:
    """Neutralise Plotly's pseudo-HTML (links, tags) in user-provided chart text."""
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def long_date(d: date) -> str:
    return f"{d.day} {MONTHS[d.month - 1]} {d.year}"


def short_day(d: date, with_year: bool) -> str:
    return f"{d.day} {MONTHS[d.month - 1]}" + (f" {d.year}" if with_year else "")


def collapse_ws(text: str) -> str:
    return " ".join(text.split())


def counterparty_key(raw: Any) -> tuple[str, str]:
    """(grouping key, collapsed display text). Trim, collapse whitespace, case-fold. No fuzzy matching."""
    collapsed = collapse_ws(raw) if isinstance(raw, str) else ""
    return collapsed.casefold(), collapsed


def drill(**parts: Any) -> str:
    """A compact JSON drill-down key carried as Plotly customdata and in table rows."""
    return json.dumps(parts, separators=(",", ":"), sort_keys=True)


# ───────────────────────────── ranges & buckets ─────────────────────────────


def resolve_range(
    preset: str, custom_start: Any, custom_end: Any, today: date, earliest: date | None
) -> tuple[date, date] | None:
    """Inclusive [start, end] for a preset. None only for All time with no eligible records."""
    if preset == "this-month":
        return today.replace(day=1), today
    if preset == "last-month":
        last_day_prev = today.replace(day=1) - timedelta(days=1)
        return last_day_prev.replace(day=1), last_day_prev
    if preset == "last-30":
        return today - timedelta(days=29), today
    if preset == "last-90":
        return today - timedelta(days=89), today
    if preset == "this-year":
        return date(today.year, 1, 1), today
    if preset == "all":
        return (earliest, today) if earliest is not None else None
    if preset == "custom":
        if not custom_start or not custom_end:
            raise AnalyticsError("invalid-range", "Choose both a start date and an end date.")
        start = parse_date(custom_start, "Start date")
        end = parse_date(custom_end, "End date")
        if start > end:
            raise AnalyticsError("invalid-range", "The start date must be on or before the end date.")
        if end > today:
            raise AnalyticsError("invalid-range", "The end date cannot be after today.")
        return start, end
    raise AnalyticsError("invalid-input", "Unknown date preset.")


def comparison_range(start: date, end: date) -> tuple[date, date]:
    """The immediately preceding interval with the same number of calendar days."""
    n = days_inclusive(start, end)
    return start - timedelta(days=n), start - timedelta(days=1)


def auto_granularity(days: int) -> str:
    if days <= 45:
        return "day"
    if days <= 180:
        return "week"
    return "month"


def effective_granularity(requested: str, days: int) -> tuple[str, str | None]:
    auto = auto_granularity(days)
    if requested == "auto":
        return auto, None
    if requested == "day" and days > MAX_DAILY_BUCKET_DAYS:
        return auto, f"Daily buckets are available for ranges up to {MAX_DAILY_BUCKET_DAYS} days."
    return requested, None


def build_buckets(start: date, end: date, granularity: str) -> list[tuple[date, date, bool]]:
    """(bucket start, bucket end, partial) tuples, clipped to [start, end]. Weeks start on Monday."""
    out: list[tuple[date, date, bool]] = []
    cur = start
    one = timedelta(days=1)
    while cur <= end:
        if granularity == "day":
            bend, partial = cur, False
        elif granularity == "week":
            monday = cur - timedelta(days=cur.weekday())
            bend = min(end, monday + timedelta(days=6))
            partial = days_inclusive(cur, bend) < 7
        else:
            last = date(cur.year, cur.month, calendar.monthrange(cur.year, cur.month)[1])
            bend = min(end, last)
            partial = cur.day != 1 or bend != last
        out.append((cur, bend, partial))
        cur = bend + one
    return out


def bucket_label(bs: date, be: date, granularity: str, partial: bool, with_year: bool) -> str:
    if granularity == "day" or bs == be:
        return short_day(bs, with_year)
    if granularity == "week":
        y = f" {be.year}" if with_year else ""
        if bs.year != be.year:
            return f"{short_day(bs, True)}–{short_day(be, True)}"
        if bs.month == be.month:
            return f"{bs.day}–{be.day} {MONTHS[bs.month - 1]}{y}"
        return f"{bs.day} {MONTHS[bs.month - 1]}–{be.day} {MONTHS[be.month - 1]}{y}"
    month = f"{MONTHS[bs.month - 1]} {bs.year}"
    return f"{month} ({bs.day}–{be.day})" if partial else month


def weekday_occurrences(start: date, end: date) -> list[int]:
    n = days_inclusive(start, end)
    first = start.weekday()
    return [n // 7 + (1 if (wd - first) % 7 < n % 7 else 0) for wd in range(7)]


def change_info(current: int, previous: int, has_previous_records: bool) -> dict:
    """Comparison wording that never divides by zero or shows a misleading percentage."""
    if not has_previous_records:
        return {"status": "no-previous-records", "changePct": None}
    if previous == 0 and current == 0:
        return {"status": "no-change", "changePct": None}
    if previous == 0:
        return {"status": "no-previous-spending", "changePct": None}
    if current == previous:
        return {"status": "no-change", "changePct": 0}
    tenths = pct_tenths(current - previous, previous)
    return {"status": "increase" if current > previous else "decrease", "changePct": tenths / 10}


# ───────────────────────────── input parsing ─────────────────────────────


class Record:
    __slots__ = ("id", "title", "amount", "direction", "category_id", "key", "date", "created_at", "cp_key", "cp_text")

    def __init__(self, raw: dict, index: int):
        if not isinstance(raw, dict):
            raise AnalyticsError("invalid-input", f"Transaction {index} is not an object.")
        amount = raw.get("amountPaise")
        if not isinstance(amount, int) or isinstance(amount, bool) or amount <= 0 or amount > MAX_SAFE_INTEGER:
            raise AnalyticsError("invalid-input", f"Transaction {index} has an invalid amount.")
        direction = raw.get("direction")
        if direction not in ("TO", "FROM"):
            raise AnalyticsError("invalid-input", f"Transaction {index} has an invalid direction.")
        self.id = str(raw.get("id", ""))
        self.title = str(raw.get("title", ""))
        self.amount = amount
        self.direction = direction
        self.category_id = str(raw.get("category", ""))
        self.key = ""
        self.date = parse_date(raw.get("transactionDate"), f"Transaction {index} date")
        self.created_at = str(raw.get("createdAt", ""))
        self.cp_key, self.cp_text = counterparty_key(raw.get("counterparty"))


def parse_categories(raw: Any) -> list[dict]:
    if not isinstance(raw, list):
        raise AnalyticsError("invalid-input", "categories must be a list.")
    out: list[dict] = []
    seen: set[str] = set()
    for c in raw:
        if not isinstance(c, dict) or not isinstance(c.get("id"), str) or not c["id"] or c["id"] in seen:
            raise AnalyticsError("invalid-input", "Each category needs a unique id.")
        color = c.get("color")
        if not isinstance(color, str) or not _HEX_RE.match(color):
            raise AnalyticsError("invalid-input", "Each category needs a #rrggbb colour.")
        seen.add(c["id"])
        entry = {"id": c["id"], "label": str(c.get("label", c["id"])), "color": color}
        if isinstance(c.get("emoji"), str) and c["emoji"]:
            entry["emoji"] = c["emoji"]
        out.append(entry)
    return out


# ───────────────────────────── main computation ─────────────────────────────


def compute(request: dict) -> dict:
    if not isinstance(request, dict):
        raise AnalyticsError("invalid-input", "The request must be an object.")
    if request.get("protocolVersion") != PROTOCOL_VERSION:
        raise AnalyticsError("protocol-mismatch", "The analytics engine does not match this version of LedgerX.")
    today = parse_date(request.get("today"), "today")
    currency = request.get("currency")
    if currency not in CURRENCY_SYMBOLS:
        raise AnalyticsError("invalid-input", "Unsupported currency.")
    categories = parse_categories(request.get("categories"))
    raw_tx = request.get("transactions")
    if not isinstance(raw_tx, list):
        raise AnalyticsError("invalid-input", "transactions must be a list.")
    records = [Record(t, i) for i, t in enumerate(raw_tx)]

    filters = request.get("filters") or {}
    if not isinstance(filters, dict):
        raise AnalyticsError("invalid-input", "filters must be an object.")
    preset = filters.get("preset", "this-month")
    if preset not in PRESETS:
        raise AnalyticsError("invalid-input", "Unknown date preset.")
    requested_gran = filters.get("granularity", "auto")
    if requested_gran not in GRANULARITIES:
        raise AnalyticsError("invalid-input", "Unknown granularity.")
    compare_requested = bool(filters.get("compare", False))
    selection = filters.get("categories")
    if selection is not None and (not isinstance(selection, list) or not all(isinstance(k, str) for k in selection)):
        raise AnalyticsError("invalid-input", "categories filter must be null or a list of keys.")

    # Category identity: current settings by id; every missing id folds into one Uncategorised bucket.
    known = {c["id"]: c for c in categories}
    for r in records:
        r.key = category_key(r.category_id) if r.category_id in known else UNCATEGORISED_KEY
    orphan_ids = sorted({r.category_id for r in records if r.category_id not in known})

    meta: dict[str, dict] = {}
    for c in categories:
        k = category_key(c["id"])
        meta[k] = {"key": k, "label": c["label"], "color": c["color"], "ids": [c["id"]], **({"emoji": c["emoji"]} if "emoji" in c else {})}
    if orphan_ids:
        meta[UNCATEGORISED_KEY] = {"key": UNCATEGORISED_KEY, "label": UNCATEGORISED_LABEL, "color": UNCATEGORISED_COLOR, "ids": orphan_ids, "uncategorised": True}
    all_keys = list(meta.keys())
    # Shared colours keep the user's colour; later duplicates get a fill pattern as a second cue.
    colour_seen: Counter = Counter()
    for k in all_keys:
        c = meta[k]["color"].lower()
        meta[k]["pattern"] = PATTERN_SHAPES[(colour_seen[c] - 1) % len(PATTERN_SHAPES)] if colour_seen[c] else ""
        colour_seen[c] += 1

    if selection is None:
        selected = set(all_keys)
    else:
        selected = set(selection) & set(all_keys)
    filtered = selected != set(all_keys)
    selected_keys = [k for k in all_keys if k in selected]

    eligible = [r for r in records if r.date <= today]
    earliest = min((r.date for r in eligible), default=None)

    result: dict[str, Any] = {
        "currency": currency,
        "today": today.isoformat(),
        "preset": preset,
        "transactionCount": len(records),
        "futureExcludedCount": len(records) - len(eligible),
        "categoryOptions": [meta[k] for k in all_keys],
        "selectedKeys": selected_keys,
        "filtered": filtered,
        "range": None,
        "analysis": None,
    }

    rng = resolve_range(preset, filters.get("customStart"), filters.get("customEnd"), today, earliest)
    if rng is None:
        return result
    start, end = rng
    n_days = days_inclusive(start, end)
    result["range"] = {"start": start.isoformat(), "end": end.isoformat(), "days": n_days}
    result["analysis"] = analyse(
        eligible, meta, selected_keys, start, end, currency, preset, compare_requested, requested_gran
    )
    return result


def analyse(
    eligible: list[Record],
    meta: dict[str, dict],
    selected_keys: list[str],
    start: date,
    end: date,
    currency: str,
    preset: str,
    compare_requested: bool,
    requested_gran: str,
) -> dict:
    selected = set(selected_keys)
    n_days = days_inclusive(start, end)
    in_scope = [r for r in eligible if start <= r.date <= end and r.key in selected]
    out = [r for r in in_scope if r.direction == "TO"]
    inc = [r for r in in_scope if r.direction == "FROM"]

    spent = sum(r.amount for r in out)
    received = sum(r.amount for r in inc)
    count = len(out)
    median = statistics.median(Fraction(r.amount) for r in out) if out else None
    largest = min(out, key=lambda r: (-r.amount, r.date, r.created_at, r.id)) if out else None
    purchase_dates = {r.date for r in out}

    summary = {
        "spent": spent,
        "received": received,
        "net": received - spent,
        "purchaseCount": count,
        "averagePurchase": ratio(spent, count) if count else None,
        "averageDaily": ratio(spent, n_days),
        "medianPurchase": ratio(median.numerator, median.denominator) if median is not None else None,
        "largestPurchase": (
            {
                "id": largest.id,
                "title": largest.title,
                "date": largest.date.isoformat(),
                "categoryKey": largest.key,
                "counterparty": largest.cp_text or UNKNOWN_COUNTERPARTY,
                "amount": largest.amount,
            }
            if largest
            else None
        ),
        "spendFreeDays": n_days - len(purchase_dates),
        "days": n_days,
        "incomingCount": len(inc),
        "recordCount": len(in_scope),
    }

    # ── comparison interval ──
    comparison: dict[str, Any] = {"enabled": False, "reason": None}
    prev_out: list[Record] = []
    prev_start = prev_end = None
    prev_by_key: dict[str, int] = defaultdict(int)
    prev_keys_with_records: set[str] = set()
    if compare_requested and preset == "all":
        comparison = {"enabled": False, "reason": "all-time"}
    elif compare_requested:
        prev_start, prev_end = comparison_range(start, end)
        prev_scope = [r for r in eligible if prev_start <= r.date <= prev_end and r.key in selected]
        prev_out = [r for r in prev_scope if r.direction == "TO"]
        prev_spent = sum(r.amount for r in prev_out)
        for r in prev_scope:
            prev_keys_with_records.add(r.key)
        for r in prev_out:
            prev_by_key[r.key] += r.amount
        comparison = {
            "enabled": True,
            "reason": None,
            "start": prev_start.isoformat(),
            "end": prev_end.isoformat(),
            "days": n_days,
            "previousSpent": prev_spent,
            "previousReceived": sum(r.amount for r in prev_scope if r.direction == "FROM"),
            "previousCount": len(prev_out),
            "previousRecordCount": len(prev_scope),
            **change_info(spent, prev_spent, bool(prev_scope)),
        }

    # ── categories ──
    spent_by_key: dict[str, int] = defaultdict(int)
    count_by_key: dict[str, int] = defaultdict(int)
    for r in out:
        spent_by_key[r.key] += r.amount
        count_by_key[r.key] += 1
    category_rows = []
    for k in selected_keys:
        m = meta[k]
        s, c = spent_by_key.get(k, 0), count_by_key.get(k, 0)
        row = {
            "key": k,
            "label": m["label"],
            "color": m["color"],
            "spent": s,
            "count": c,
            "sharePct": pct_tenths(s, spent) / 10 if spent > 0 else None,
            "averagePurchase": ratio(s, c) if c else None,
        }
        if comparison["enabled"]:
            prev = prev_by_key.get(k, 0)
            row["previousSpent"] = prev
            row["change"] = change_info(s, prev, k in prev_keys_with_records)
        category_rows.append(row)
    active_keys = [k for k in selected_keys if spent_by_key.get(k, 0) > 0]

    # ── time buckets ──
    granularity, gran_note = effective_granularity(requested_gran, n_days)
    raw_buckets = build_buckets(start, end, granularity)
    bucket_of_offset: list[int] = []
    for i, (bs, be, _) in enumerate(raw_buckets):
        bucket_of_offset.extend([i] * days_inclusive(bs, be))
    with_year = start.year != end.year
    buckets = []
    for i, (bs, be, partial) in enumerate(raw_buckets):
        buckets.append(
            {
                "index": i,
                "start": bs.isoformat(),
                "end": be.isoformat(),
                "days": days_inclusive(bs, be),
                "partial": partial,
                "label": bucket_label(bs, be, granularity, partial, with_year),
                "spent": 0,
                "received": 0,
                "count": 0,
                "byCategory": {},
            }
        )
    for r in in_scope:
        b = buckets[bucket_of_offset[(r.date - start).days]]
        if r.direction == "TO":
            b["spent"] += r.amount
            b["count"] += 1
            b["byCategory"][r.key] = b["byCategory"].get(r.key, 0) + r.amount
        else:
            b["received"] += r.amount
    for b in buckets:
        b["net"] = b["received"] - b["spent"]
    if prev_start is not None:
        # Relative-day alignment: bucket i of the previous interval covers the same day offsets.
        prev_bucket_spent = [0] * len(buckets)
        for r in prev_out:
            prev_bucket_spent[bucket_of_offset[(r.date - prev_start).days]] += r.amount
        for i, (bs, be, _) in enumerate(raw_buckets):
            buckets[i]["previousStart"] = (prev_start + (bs - start)).isoformat()
            buckets[i]["previousEnd"] = (prev_start + (be - start)).isoformat()
            buckets[i]["previousSpent"] = prev_bucket_spent[i]

    # ── counterparties ──
    cp_total: dict[str, int] = defaultdict(int)
    cp_count: dict[str, int] = defaultdict(int)
    cp_variants: dict[str, Counter] = defaultdict(Counter)
    cp_by_cat: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for r in out:
        cp_total[r.cp_key] += r.amount
        cp_count[r.cp_key] += 1
        cp_variants[r.cp_key][r.cp_text] += 1
        cp_by_cat[r.cp_key][r.key] += r.amount

    def cp_label(key: str) -> str:
        if key == "":
            return UNKNOWN_COUNTERPARTY
        return min(cp_variants[key].items(), key=lambda kv: (-kv[1], kv[0]))[0]

    cp_sorted = sorted(cp_total, key=lambda k: (-cp_total[k], cp_label(k).casefold(), k))
    counterparties = [
        {
            "key": k,
            "label": cp_label(k),
            "spent": cp_total[k],
            "count": cp_count[k],
            "byCategory": {ck: cp_by_cat[k][ck] for ck in selected_keys if cp_by_cat[k].get(ck)},
        }
        for k in cp_sorted[:TOP_COUNTERPARTIES]
    ]

    # ── weekdays ──
    occurrences = weekday_occurrences(start, end)
    wd_total = [0] * 7
    wd_count = [0] * 7
    wd_by_cat: list[dict[str, int]] = [defaultdict(int) for _ in range(7)]
    for r in out:
        wd = r.date.weekday()
        wd_total[wd] += r.amount
        wd_count[wd] += 1
        wd_by_cat[wd][r.key] += r.amount
    weekdays = [
        {
            "weekday": wd,
            "label": WEEKDAYS[wd],
            "occurrences": occurrences[wd],
            "spent": wd_total[wd],
            "count": wd_count[wd],
            "average": ratio(wd_total[wd], occurrences[wd]) if occurrences[wd] else None,
            "byCategory": {k: wd_by_cat[wd][k] for k in selected_keys if wd_by_cat[wd].get(k)},
        }
        for wd in range(7)
    ]

    # ── insights (structured facts; the UI words them) ──
    insights = []
    if spent > 0:
        top = max(category_rows, key=lambda row: (row["spent"], -selected_keys.index(row["key"])))
        insights.append({"id": "top-category", "key": top["key"], "label": top["label"], "amount": top["spent"], "sharePct": top["sharePct"]})
    if comparison["enabled"] and comparison["status"] in ("increase", "decrease"):
        insights.append(
            {
                "id": "spending-change",
                "direction": comparison["status"],
                "changePct": abs(comparison["changePct"]),
                "current": spent,
                "previous": comparison["previousSpent"],
                "previousStart": comparison["start"],
                "previousEnd": comparison["end"],
            }
        )
    if counterparties:
        top_cp = counterparties[0]
        insights.append({"id": "top-counterparty", "key": top_cp["key"], "label": top_cp["label"], "amount": top_cp["spent"], "count": top_cp["count"]})
    if count > 0:
        insights.append({"id": "spend-free-days", "count": summary["spendFreeDays"], "days": n_days})

    # ── drill-down scope (column-oriented to keep the payload small) ──
    scope = {
        "ids": [r.id for r in in_scope],
        "direction": [r.direction for r in in_scope],
        "category": [r.key for r in in_scope],
        "bucket": [bucket_of_offset[(r.date - start).days] for r in in_scope],
        "counterparty": [r.cp_key for r in in_scope],
        "weekday": [r.date.weekday() for r in in_scope],
    }

    analysis = {
        "granularity": granularity,
        "autoGranularity": auto_granularity(n_days),
        "granularityNote": gran_note,
        "summary": summary,
        "comparison": comparison,
        "categories": category_rows,
        "activeKeys": active_keys,
        "buckets": buckets,
        "counterparties": counterparties,
        "counterpartyCount": len(cp_total),
        "weekdays": weekdays,
        "insights": insights,
        "scope": scope,
    }
    charts, tables = build_charts(analysis, meta, currency, start, end)
    analysis["charts"] = charts
    analysis["tables"] = tables
    return analysis


# ───────────────────────────── chart specifications ─────────────────────────────
# Plain Plotly-compatible JSON. Colours that depend on the theme are "theme:<token>" strings that the
# renderer resolves from CSS custom properties, so a theme switch never needs a recomputation.


def _layout(**extra: Any) -> dict:
    layout = {
        "height": 320,
        "margin": {"l": 8, "r": 8, "t": 8, "b": 8},
        "showlegend": False,
        "dragmode": False,
        "hovermode": "closest",
        "bargap": 0.28,
        "xaxis": {"automargin": True, "fixedrange": True, "zeroline": False},
        "yaxis": {"automargin": True, "fixedrange": True, "zeroline": False},
    }
    for k, v in extra.items():
        if isinstance(v, dict) and isinstance(layout.get(k), dict):
            layout[k] = {**layout[k], **v}
        else:
            layout[k] = v
    return layout


def _legend() -> dict:
    return {"orientation": "h", "x": 0, "y": -0.18, "yanchor": "top", "traceorder": "normal", "itemclick": False, "itemdoubleclick": False}


def _major(minor: int) -> float:
    return minor / 100


def _marker(m: dict) -> dict:
    marker = {"color": m["color"], "line": {"color": "theme:surface", "width": 1}}
    if m.get("pattern"):
        marker["pattern"] = {"shape": m["pattern"], "fgcolor": "theme:surface", "fgopacity": 0.7}
    return marker


def build_charts(a: dict, meta: dict, currency: str, start: date, end: date) -> tuple[dict, dict]:
    fm = lambda v: format_money(v, currency)  # noqa: E731
    symbol = CURRENCY_SYMBOLS[currency]
    money_axis = {"tickprefix": symbol, "tickformat": ",.0f", "rangemode": "tozero", "gridcolor": "theme:grid"}
    s = a["summary"]
    spent = s["spent"]
    buckets = a["buckets"]
    xlabels = [esc(b["label"]) for b in buckets]
    active = a["activeKeys"]
    comp = a["comparison"]
    charts: dict[str, Any] = {}
    tables: dict[str, Any] = {}

    def bucket_heading(b: dict) -> str:
        span = long_date(date.fromisoformat(b["start"])) if b["start"] == b["end"] else f"{long_date(date.fromisoformat(b['start']))} – {long_date(date.fromisoformat(b['end']))}"
        unit = {"week": "week", "month": "month"}.get(a["granularity"])
        return span + (f" (partial {unit}, {b['days']} days)" if b["partial"] and unit else "")

    # 1. Spending by category (donut)
    slices = sorted((row for row in a["categories"] if row["spent"] > 0), key=lambda row: -row["spent"])
    if spent > 0:
        charts["categoryDonut"] = {
            "data": [
                {
                    "type": "pie",
                    "hole": 0.62,
                    "sort": False,
                    "direction": "clockwise",
                    "labels": [esc(row["label"]) for row in slices],
                    "values": [row["spent"] for row in slices],
                    "text": [format_pct(int(round(row["sharePct"] * 10))) for row in slices],
                    "textinfo": "text",
                    "textposition": "inside",
                    "insidetextorientation": "horizontal",
                    "hoverinfo": "text",
                    "hovertext": [
                        f"<b>{esc(row['label'])}</b><br>{fm(row['spent'])} · {format_pct(int(round(row['sharePct'] * 10)))}<br>{row['count']} purchase{'s' if row['count'] != 1 else ''}"
                        for row in slices
                    ],
                    "customdata": [drill(cat=row["key"]) for row in slices],
                    "marker": {
                        "colors": [row["color"] for row in slices],
                        "line": {"color": "theme:surface", "width": 2},
                        "pattern": {"shape": [meta[row["key"]]["pattern"] for row in slices], "fgcolor": "theme:surface", "fgopacity": 0.7},
                    },
                }
            ],
            "layout": _layout(
                height=300,
                annotations=[
                    {"text": f"<b>{fm(spent)}</b><br>Total spent", "showarrow": False, "x": 0.5, "y": 0.5, "xref": "paper", "yref": "paper", "font": {"size": 15}}
                ],
            ),
        }
    tables["categoryDonut"] = {
        "columns": [{"label": "Category", "kind": "text"}, {"label": "Spent", "kind": "money"}, {"label": "Share", "kind": "percent"}, {"label": "Purchases", "kind": "count"}],
        "rows": [{"cells": [row["label"], row["spent"], row["sharePct"], row["count"]], "drill": drill(cat=row["key"]), "swatch": row["color"]} for row in slices],
    }

    # 2. Spending over time (line/area, optional dashed comparison aligned by relative day)
    if spent > 0 or (comp["enabled"] and comp.get("previousSpent", 0) > 0):
        traces = []
        markers = len(buckets) <= 62
        traces.append(
            {
                "type": "scatter",
                "mode": "lines+markers" if markers else "lines",
                "name": "Selected period",
                "x": xlabels,
                "y": [_major(b["spent"]) for b in buckets],
                "fill": "tozeroy",
                "fillcolor": "theme:accentFill",
                "line": {"color": "theme:accentLine", "width": 2.5, "shape": "linear"},
                "marker": {"size": 6, "color": "theme:accentLine"},
                "hoverinfo": "text",
                "hovertext": [f"<b>{esc(bucket_heading(b))}</b><br>Spent {fm(b['spent'])}<br>{b['count']} purchase{'s' if b['count'] != 1 else ''}" for b in buckets],
                "customdata": [drill(bucket=b["index"]) for b in buckets],
            }
        )
        if comp["enabled"]:
            traces.append(
                {
                    "type": "scatter",
                    "mode": "lines",
                    "name": "Previous period",
                    "x": xlabels,
                    "y": [_major(b["previousSpent"]) for b in buckets],
                    "line": {"color": "theme:muted", "width": 2, "dash": "dash", "shape": "linear"},
                    "hoverinfo": "text",
                    "hovertext": [
                        f"<b>Previous: {long_date(date.fromisoformat(b['previousStart']))}"
                        + ("" if b["previousStart"] == b["previousEnd"] else f" – {long_date(date.fromisoformat(b['previousEnd']))}")
                        + f"</b><br>Spent {fm(b['previousSpent'])}"
                        for b in buckets
                    ],
                }
            )
        charts["trend"] = {
            "data": traces,
            "layout": _layout(yaxis=money_axis, xaxis={"type": "category"}, showlegend=comp["enabled"], legend=_legend()),
        }
    trend_cols = [{"label": "Period", "kind": "text"}, {"label": "Spent", "kind": "money"}, {"label": "Purchases", "kind": "count"}]
    if comp["enabled"]:
        trend_cols += [{"label": "Previous period", "kind": "text"}, {"label": "Previous spent", "kind": "money"}]
    tables["trend"] = {
        "columns": trend_cols,
        "rows": [
            {
                "cells": [bucket_heading(b), b["spent"], b["count"]]
                + ([f"{long_date(date.fromisoformat(b['previousStart']))} – {long_date(date.fromisoformat(b['previousEnd']))}" if b["previousStart"] != b["previousEnd"] else long_date(date.fromisoformat(b["previousStart"])), b["previousSpent"]] if comp["enabled"] else []),
                "drill": drill(bucket=b["index"]) if b["count"] else None,
            }
            for b in buckets
        ],
    }

    # 3. Category spending over time (stacked bars, exact category colours, same totals as the trend)
    if spent > 0:
        charts["categoryStack"] = {
            "data": [
                {
                    "type": "bar",
                    "name": esc(meta[k]["label"]),
                    "x": xlabels,
                    "y": [_major(b["byCategory"].get(k, 0)) for b in buckets],
                    "marker": _marker(meta[k]),
                    "hoverinfo": "text",
                    "hovertext": [
                        f"<b>{esc(bucket_heading(b))}</b><br>{esc(meta[k]['label'])}: {fm(b['byCategory'].get(k, 0))}<br>Period total: {fm(b['spent'])}"
                        for b in buckets
                    ],
                    "customdata": [drill(cat=k, bucket=b["index"]) for b in buckets],
                }
                for k in active
            ],
            "layout": _layout(barmode="stack", yaxis=money_axis, xaxis={"type": "category"}, showlegend=True, legend=_legend(), height=340),
        }
    tables["categoryStack"] = {
        "columns": [{"label": "Period", "kind": "text"}] + [{"label": meta[k]["label"], "kind": "money", "swatch": meta[k]["color"]} for k in active] + [{"label": "Total", "kind": "money"}],
        "rows": [{"cells": [bucket_heading(b)] + [b["byCategory"].get(k, 0) for k in active] + [b["spent"]], "drill": drill(bucket=b["index"]) if b["count"] else None} for b in buckets if spent > 0],
    }

    # 4. Top counterparties (horizontal stacked bars by category)
    cps = a["counterparties"]
    if cps:
        ticks = [esc(c["label"] if len(c["label"]) <= 22 else c["label"][:21] + "…") for c in cps]
        cp_keys = [k for k in active if any(c["byCategory"].get(k) for c in cps)]
        charts["counterparties"] = {
            "data": [
                {
                    "type": "bar",
                    "orientation": "h",
                    "name": esc(meta[k]["label"]),
                    "y": list(range(len(cps))),
                    "x": [_major(c["byCategory"].get(k, 0)) for c in cps],
                    "marker": _marker(meta[k]),
                    "hoverinfo": "text",
                    "hovertext": [
                        f"<b>{esc(c['label'])}</b><br>{esc(meta[k]['label'])}: {fm(c['byCategory'].get(k, 0))}<br>Total: {fm(c['spent'])} · {c['count']} purchase{'s' if c['count'] != 1 else ''}"
                        for c in cps
                    ],
                    "customdata": [drill(cp=c["key"], cat=k) for c in cps],
                }
                for k in cp_keys
            ],
            "layout": _layout(
                barmode="stack",
                height=max(220, 44 * len(cps) + 90),
                xaxis={**money_axis},
                yaxis={"tickmode": "array", "tickvals": list(range(len(cps))), "ticktext": ticks, "autorange": "reversed"},
                showlegend=True,
                legend=_legend(),
            ),
        }
    tables["counterparties"] = {
        "columns": [{"label": "Counterparty", "kind": "text"}, {"label": "Spent", "kind": "money"}, {"label": "Purchases", "kind": "count"}],
        "rows": [{"cells": [c["label"], c["spent"], c["count"]], "drill": drill(cp=c["key"])} for c in cps],
    }

    # 5. Weekday pattern: totals, and average per occurrence of each weekday in the range
    wds = a["weekdays"]
    if spent > 0:
        for mode in ("total", "average"):
            traces = []
            for k in active:
                ys: list[float | None] = []
                texts = []
                for w in wds:
                    v = w["byCategory"].get(k, 0)
                    occ = w["occurrences"]
                    if mode == "average":
                        ys.append(None if occ == 0 else v / occ / 100)
                    else:
                        ys.append(_major(v))
                    if occ == 0:
                        texts.append(f"<b>{w['label']}</b><br>Not in the selected range")
                        continue
                    avg = format_money(half_up(w["spent"], occ), currency)
                    texts.append(
                        f"<b>{w['label']}</b> · {esc(meta[k]['label'])} {fm(v)}"
                        f"<br>Total {fm(w['spent'])} over {occ} {w['label']}{'s' if occ != 1 else ''}"
                        f"<br>Average {avg} per {w['label']}"
                    )
                traces.append(
                    {
                        "type": "bar",
                        "name": esc(meta[k]["label"]),
                        "x": list(WEEKDAY_SHORT),
                        "y": ys,
                        "marker": _marker(meta[k]),
                        "hoverinfo": "text",
                        "hovertext": texts,
                        "customdata": [drill(wd=w["weekday"], cat=k) for w in wds],
                    }
                )
            charts["weekday" + mode.capitalize()] = {
                "data": traces,
                "layout": _layout(barmode="stack", yaxis=money_axis, xaxis={"type": "category"}, showlegend=True, legend=_legend()),
            }
    tables["weekday"] = {
        "columns": [{"label": "Weekday", "kind": "text"}, {"label": "Days in range", "kind": "count"}, {"label": "Total spent", "kind": "money"}, {"label": "Average per day", "kind": "ratio"}, {"label": "Purchases", "kind": "count"}],
        "rows": [{"cells": [w["label"], w["occurrences"], w["spent"], w["average"], w["count"]], "drill": drill(wd=w["weekday"]) if w["count"] else None} for w in wds] if spent > 0 else [],
    }

    # 6. Money received vs spent (directions, not categories)
    if s["recordCount"] > 0:
        flow_text = [
            f"<b>{esc(bucket_heading(b))}</b><br>Received {fm(b['received'])}<br>Spent {fm(b['spent'])}<br>Net {format_money(b['net'], currency, plus=True)}"
            for b in buckets
        ]
        charts["cashFlow"] = {
            "data": [
                {"type": "bar", "name": "Received", "x": xlabels, "y": [_major(b["received"]) for b in buckets], "marker": {"color": "theme:received"}, "hoverinfo": "text", "hovertext": flow_text, "customdata": [drill(flow=1, bucket=b["index"]) for b in buckets]},
                {"type": "bar", "name": "Spent", "x": xlabels, "y": [_major(b["spent"]) for b in buckets], "marker": {"color": "theme:spent", "pattern": {"shape": "/", "fgcolor": "theme:surface", "fgopacity": 0.5}}, "hoverinfo": "text", "hovertext": flow_text, "customdata": [drill(flow=1, bucket=b["index"]) for b in buckets]},
            ],
            "layout": _layout(barmode="group", yaxis=money_axis, xaxis={"type": "category"}, showlegend=True, legend=_legend()),
        }
    tables["cashFlow"] = {
        "columns": [{"label": "Period", "kind": "text"}, {"label": "Received", "kind": "money"}, {"label": "Spent", "kind": "money"}, {"label": "Net", "kind": "signedMoney"}],
        "rows": [{"cells": [bucket_heading(b), b["received"], b["spent"], b["net"]], "drill": drill(flow=1, bucket=b["index"]) if (b["received"] or b["spent"]) else None} for b in buckets] if s["recordCount"] > 0 else [],
    }
    return charts, tables


# ───────────────────────────── safety & JSON bridge ─────────────────────────────


def check_safe(value: Any, path: str = "result") -> None:
    """Every integer must survive the trip to JavaScript; every float must be finite."""
    if isinstance(value, bool) or value is None or isinstance(value, str):
        return
    if isinstance(value, int):
        if abs(value) > MAX_SAFE_INTEGER:
            raise AnalyticsError("overflow", "These totals are larger than LedgerX can show exactly.")
        return
    if isinstance(value, float):
        if value != value or value in (float("inf"), float("-inf")):
            raise AnalyticsError("internal", f"Non-finite number at {path}.")
        return
    if isinstance(value, dict):
        for k, v in value.items():
            check_safe(v, path)
        return
    if isinstance(value, (list, tuple)):
        for v in value:
            check_safe(v, path)
        return
    raise AnalyticsError("internal", f"Unexpected value type at {path}.")


def _envelope_ids(request: Any) -> tuple[Any, Any]:
    if not isinstance(request, dict):
        return None, None
    rid, rev = request.get("requestId"), request.get("dataRevision")
    ok = lambda v: isinstance(v, int) and not isinstance(v, bool) and 0 <= v <= MAX_SAFE_INTEGER  # noqa: E731
    return (rid if ok(rid) else None), (rev if ok(rev) else None)


def compute_json(text: str) -> str:
    """JSON request text -> JSON response text. Never raises; never emits NaN or Infinity."""
    request: Any = None
    try:
        request = json.loads(text)
        rid, rev = _envelope_ids(request)
        result = compute(request)
        check_safe(result)
        payload = {"protocolVersion": PROTOCOL_VERSION, "requestId": rid, "dataRevision": rev, "ok": True, "result": result}
        return json.dumps(payload, allow_nan=False, ensure_ascii=False, separators=(",", ":"))
    except AnalyticsError as err:
        error = {"code": err.code, "message": err.message}
    except Exception as err:  # pragma: no cover - defensive: surface a typed error, never a crash
        error = {"code": "internal", "message": f"Analytics failed ({type(err).__name__})."}
    rid, rev = _envelope_ids(request)
    return json.dumps({"protocolVersion": PROTOCOL_VERSION, "requestId": rid, "dataRevision": rev, "ok": False, "error": error}, ensure_ascii=False)


if __name__ == "__main__":  # CPython bridge used by the frontend test suite
    sys.stdout.buffer.write(compute_json(sys.stdin.buffer.read().decode("utf-8")).encode("utf-8"))
