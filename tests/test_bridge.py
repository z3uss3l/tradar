"""Offline tests for local bridge cache, incremental refresh and freshness guards."""
import hashlib
import json
import os
import sys
import tempfile
import threading
import time
import unittest
from datetime import date, datetime, timedelta, timezone
from email.message import Message
from urllib.error import HTTPError
from zoneinfo import ZoneInfo
from pathlib import Path
from unittest import mock

TMP = tempfile.mkdtemp(prefix="qt-bridge-test-")
os.environ["QUANTTREND_BRIDGE_CACHE"] = TMP
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import quanttrend_bridge as B


def bars(start, count, base=100.0):
    rows, day, i = [], start, 0
    while len(rows) < count:
        if day.weekday() < 5:
            close = base + i * 0.1
            rows.append({"date": day.isoformat(), "open": close, "high": close + 1,
                         "low": close - 1, "close": close, "volume": 1000.0})
            i += 1
        day += timedelta(days=1)
    return rows


class BridgeCacheTests(unittest.TestCase):
    def setUp(self):
        for item in Path(TMP).glob("*"):
            if item.is_file():
                item.unlink()
        B.TTL_SECONDS = 3600
        B.MAX_STALE_SECONDS = 7 * 86400
        B.DAILY_LIMIT = 300

    def test_fresh_cache_skips_provider(self):
        history = bars(date.today() - timedelta(days=80), 50)
        with mock.patch.object(B, "yahoo_bars", return_value=(history, "unknown", "America/New_York")) as fetch:
            B.get_bars("yahoo", "SPY", False)
            _, meta = B.get_bars("yahoo", "SPY", False)
        self.assertEqual(fetch.call_count, 1)
        self.assertEqual(meta["status"], "hit")

    def test_oversized_cache_and_quota_files_are_rejected_before_reading(self):
        with tempfile.TemporaryDirectory() as root:
            directory = Path(root)
            key = "yahoo|SPY|0"
            cache_path = directory / (hashlib.sha256(key.encode()).hexdigest() + ".json")
            with cache_path.open("wb") as stream:
                stream.truncate(B.MAX_CACHE_BYTES + 1)
            with mock.patch.object(B, "cache_dir", return_value=directory):
                self.assertIsNone(B.cache_load(key))

            quota_path = directory / f"quota-{datetime.now(timezone.utc):%Y%m%d}.json"
            with quota_path.open("wb") as stream:
                stream.truncate(B.MAX_QUOTA_BYTES + 1)
            with mock.patch.object(B, "cache_dir", return_value=directory):
                with self.assertRaisesRegex(B.BridgeError, "überschreitet die zulässige Dateigröße"):
                    B.take_quota("yahoo")

    def test_cache_path_conflict_returns_actionable_bridge_error(self):
        with tempfile.TemporaryDirectory() as root:
            blocker = Path(root) / "not-a-directory"
            blocker.write_text("occupied", encoding="utf-8")
            with mock.patch.dict(os.environ, {"QUANTTREND_BRIDGE_CACHE": str(blocker / "cache")}):
                with self.assertRaisesRegex(B.BridgeError, "Bridge-Cache-Verzeichnis ist nicht verfügbar"):
                    B.get_bars("yahoo", "SPY", False)

    def test_uncached_yahoo_fetch_uses_provider_timezone_not_stooq_symbol_inference(self):
        history = bars(date.today() - timedelta(days=80), 50)
        with mock.patch.object(B, "timezone_for_symbol", side_effect=AssertionError("Yahoo must supply its own timezone")):
            with mock.patch.object(B, "yahoo_bars", return_value=(history, "unknown", "America/New_York")):
                record, meta = B.get_bars("yahoo", "SPY", False)
        self.assertEqual(record["timezone"], "America/New_York")
        self.assertEqual(meta["status"], "miss")

    def test_fresh_provider_bars_are_returned_when_cache_write_fails(self):
        history = bars(date.today() - timedelta(days=80), 50)
        with mock.patch.object(B, "yahoo_bars", return_value=(history, "unknown", "America/New_York")):
            with mock.patch.object(B, "cache_store", side_effect=OSError("disk unavailable")):
                record, meta = B.get_bars("yahoo", "SPY", False)
        self.assertEqual(record["bars"], history)
        self.assertEqual(meta["status"], "uncached")

    def test_incremental_refresh_requires_ohlc_overlap(self):
        old = bars(date.today() - timedelta(days=100), 65)
        B.cache_store("yahoo|SPY|0", {"fetched_at": time.time() - 7200, "basis": "unknown", "timezone": "America/New_York", "bars": old})
        last = date.fromisoformat(old[-1]["date"])
        recent = old[-8:] + bars(last + timedelta(days=1), 4, old[-1]["close"] + 0.1)
        with mock.patch.object(B, "yahoo_bars", return_value=(recent, "unknown", "America/New_York")) as fetch:
            record, meta = B.get_bars("yahoo", "SPY", False)
        self.assertEqual(meta["status"], "delta")
        self.assertIn(fetch.call_args.args[2], ("1mo", "3mo", "6mo", "1y"))
        self.assertEqual(len(record["bars"]), len(old) + 4)

    def test_overlap_mismatch_forces_full_refresh(self):
        old = bars(date.today() - timedelta(days=100), 65)
        B.cache_store("yahoo|SPY|0", {"fetched_at": time.time() - 7200, "basis": "unknown", "timezone": "America/New_York", "bars": old})
        rebased = [{**b, "open": b["open"] / 2, "high": b["high"] / 2,
                    "low": b["low"] / 2, "close": b["close"] / 2} for b in old[-8:]]
        calls = []
        def fake(symbol, adjusted, span="5y"):
            calls.append(span)
            return (rebased, "unknown", "America/New_York") if span != "5y" else (bars(date.today() - timedelta(days=260), 190), "unknown", "America/New_York")
        with mock.patch.object(B, "yahoo_bars", side_effect=fake):
            record, meta = B.get_bars("yahoo", "SPY", False)
        self.assertEqual(calls[-1], "5y")
        self.assertEqual(meta["status"], "miss")
        self.assertGreater(len(record["bars"]), len(old))

    def test_full_history_must_cover_every_stored_trading_date(self):
        old = bars(date.today() - timedelta(days=100), 65)
        complete = old + bars(date.fromisoformat(old[-1]["date"]) + timedelta(days=1), 3)
        self.assertTrue(B.full_history_covers(old, complete))
        missing = [bar for index, bar in enumerate(old) if index != 20] + complete[len(old):]
        self.assertFalse(B.full_history_covers(old, missing))
        self.assertFalse(B.full_history_covers(old, complete[1:]))

    def test_adjusted_series_always_refetches_full_history(self):
        old = bars(date.today() - timedelta(days=100), 65)
        B.cache_store("yahoo|SPY|1", {"fetched_at": time.time() - 7200, "basis": "adjusted", "timezone": "America/New_York", "bars": old})
        with mock.patch.object(B, "yahoo_bars", return_value=(old, "adjusted", "America/New_York")) as fetch:
            B.get_bars("yahoo", "SPY", True)
        self.assertEqual(fetch.call_args.args, ("SPY", True))

    def test_adjusted_raw_volume_survives_cache_roundtrip_and_is_hash_protected(self):
        key = "yahoo|EUNL.DE|1"
        adjusted = bars(date.today() - timedelta(days=10), 3)
        adjusted[0]["volume"] = None
        adjusted[0]["raw_volume"] = 1234.0
        B.cache_store(key, {
            "fetched_at": time.time(),
            "basis": "adjusted",
            "timezone": "Europe/Berlin",
            "bars": adjusted,
        })
        loaded = B.cache_load(key)
        self.assertIsNotNone(loaded)
        self.assertIsNone(loaded["bars"][0]["volume"])
        self.assertEqual(loaded["bars"][0]["raw_volume"], 1234.0,
                         "as-traded volume must survive the persistent bridge cache")
        path = B.cache_dir() / (hashlib.sha256(key.encode()).hexdigest() + ".json")
        payload = json.loads(path.read_text(encoding="utf-8"))
        payload["bars"][0]["raw_volume"] = 9999.0
        path.write_text(json.dumps(payload), encoding="utf-8")
        self.assertIsNone(B.cache_load(key),
                          "raw-volume archive tampering must invalidate the cache SHA-256")

    def test_http_429_retry_after_header_is_preserved(self):
        headers = Message()
        headers["Retry-After"] = "90"
        error = HTTPError(
            "https://query1.finance.yahoo.com/v8/finance/chart/SPY",
            429, "Too Many Requests", headers, None
        )
        opener = mock.Mock()
        opener.open.side_effect = error
        with mock.patch.object(B, "build_opener", return_value=opener):
            with self.assertRaises(B.ProviderRateLimitError) as caught:
                B.fetch_url("https://query1.finance.yahoo.com/v8/finance/chart/SPY")
        self.assertEqual(caught.exception.retry_after, 90)

    def test_yahoo_429_persists_cooldown_and_blocks_repeated_provider_calls(self):
        old = bars(date.today() - timedelta(days=100), 65)
        B.cache_store("yahoo|SPY|0", {
            "fetched_at": time.time() - 7200, "basis": "unknown",
            "timezone": "America/New_York", "bars": old
        })
        limited = B.ProviderRateLimitError("Provider HTTP 429", 120)
        with mock.patch.object(B, "yahoo_bars", side_effect=limited) as fetch:
            _, first = B.get_bars("yahoo", "SPY", False)
            self.assertEqual(first["status"], "stale")
            pause = B.provider_pause_state("yahoo")
            self.assertIsNotNone(pause)
            self.assertEqual(pause["generation"], 1)
            self.assertGreater(pause["until"], time.time())
            _, second = B.get_bars("yahoo", "SPY", False)
            self.assertEqual(second["status"], "stale")
            self.assertEqual(fetch.call_count, 1, "an active cooldown must block a second Yahoo request")
            self.assertEqual(B.provider_pause_state("yahoo")["until"], pause["until"],
                             "locally blocked retries must not extend the provider cooldown")

    def test_parallel_success_cannot_clear_a_newer_provider_cooldown(self):
        history = bars(date.today() - timedelta(days=80), 50)
        success_started = threading.Event()
        release_success = threading.Event()
        outcomes = {}

        def fake_yahoo(symbol, adjusted, span="5y"):
            if symbol == "SPY":
                success_started.set()
                if not release_success.wait(timeout=5):
                    raise AssertionError("parallel success request was not released")
                return history, "unknown", "America/New_York"
            if symbol == "QQQ":
                if not success_started.wait(timeout=5):
                    raise AssertionError("success request did not start first")
                raise B.ProviderRateLimitError("Provider HTTP 429", 120)
            raise AssertionError("unexpected Yahoo symbol: " + symbol)

        def successful_request():
            try:
                outcomes["success"] = B.get_bars("yahoo", "SPY", False)
            except BaseException as exc:
                outcomes["success_error"] = exc

        def limited_request():
            try:
                B.get_bars("yahoo", "QQQ", False)
            except BaseException as exc:
                outcomes["limited_error"] = exc

        with mock.patch.object(B, "yahoo_bars", side_effect=fake_yahoo):
            first = threading.Thread(target=successful_request)
            first.start()
            self.assertTrue(success_started.wait(timeout=5))
            second = threading.Thread(target=limited_request)
            second.start()
            second.join(timeout=5)
            self.assertFalse(second.is_alive(), "429 request must finish while the first request is in flight")
            self.assertIsInstance(outcomes.get("limited_error"), B.BridgeError)
            pause = B.provider_pause_state("yahoo")
            self.assertIsNotNone(pause)
            self.assertEqual(pause["generation"], 1)

            release_success.set()
            first.join(timeout=5)
            self.assertFalse(first.is_alive(), "successful request must finish after release")
            self.assertNotIn("success_error", outcomes)
            self.assertIn("success", outcomes)
            retained = B.provider_pause_state("yahoo")
            self.assertIsNotNone(retained, "an older successful request must not clear a newer 429 cooldown")
            self.assertEqual(retained["generation"], 1)
            self.assertGreater(retained["until"], time.time())

    def test_legacy_pause_state_is_compatible_and_generation_survives_reset(self):
        path = B.cache_dir() / "pause-yahoo.json"
        path.write_text(json.dumps({
            "until": time.time() - 1,
            "strikes": 3,
            "last_limited": time.time() - 120
        }), encoding="utf-8")

        legacy = B.provider_pause_state("yahoo")
        self.assertEqual(legacy["generation"], 0, "legacy pause files default to generation zero")
        B.clear_provider_pause("yahoo", legacy["generation"])

        cleared = B.provider_pause_state("yahoo")
        self.assertEqual(cleared["generation"], 0, "successful reset retains the generation tombstone")
        self.assertEqual(cleared["until"], 0.0)
        self.assertEqual(cleared["strikes"], 0)

        B.record_provider_limited("yahoo", 60)
        next_pause = B.provider_pause_state("yahoo")
        self.assertEqual(next_pause["generation"], 1, "the next 429 must advance rather than reuse a cleared generation")
        self.assertEqual(next_pause["strikes"], 1)

    def test_quota_fallback_is_explicitly_stale(self):
        old = bars(date.today() - timedelta(days=100), 65)
        B.cache_store("yahoo|SPY|0", {"fetched_at": time.time() - 7200, "basis": "unknown", "timezone": "America/New_York", "bars": old})
        B.DAILY_LIMIT = 0
        _, meta = B.get_bars("yahoo", "SPY", False)
        self.assertEqual(meta["status"], "stale")
        self.assertIn("Tageskontingent", meta["stale_reason"])

    def test_quota_without_cache_fails_closed(self):
        B.DAILY_LIMIT = 0
        with self.assertRaises(B.BridgeError):
            B.get_bars("stooq", "spy.us", False)

    def test_corrupt_cache_is_rejected(self):
        import hashlib
        cache = B.cache_dir() / (hashlib.sha256(b"yahoo|SPY|0").hexdigest() + ".json")
        cache.write_text('{"schema":1,"fetched_at":9999999999,"basis":"unknown","bars":[],"sha256":"bad"}')
        self.assertIsNone(B.cache_load("yahoo|SPY|0"))

    def test_future_cache_timestamp_is_rejected(self):
        history = bars(date.today() - timedelta(days=80), 50)
        cache = B.cache_dir() / (hashlib.sha256(b"yahoo|SPY|0").hexdigest() + ".json")
        record = {"schema": 1, "fetched_at": time.time() + 3600, "basis": "unknown",
                  "timezone": "America/New_York", "bars": history,
                  "sha256": hashlib.sha256(B._canonical_bars(history)).hexdigest()}
        cache.write_text(json.dumps(record), encoding="utf-8")
        self.assertIsNone(B.cache_load("yahoo|SPY|0"))
        with self.assertRaisesRegex(B.BridgeError, "Zeitstempel"):
            B.cache_store("yahoo|SPY|0", {"fetched_at": time.time() + 3600, "basis": "unknown",
                                         "timezone": "America/New_York", "bars": history})

    def test_cache_rejects_boolean_and_negative_timestamps(self):
        history = bars(date.today() - timedelta(days=80), 50)
        key = "yahoo|SPY|0"
        cache = B.cache_dir() / (hashlib.sha256(key.encode()).hexdigest() + ".json")
        for invalid in (True, -1):
            record = {"schema": 1, "fetched_at": invalid, "basis": "unknown",
                      "timezone": "America/New_York", "bars": history,
                      "sha256": hashlib.sha256(B._canonical_bars(history)).hexdigest()}
            cache.write_text(json.dumps(record), encoding="utf-8")
            self.assertIsNone(B.cache_load(key))
            with self.assertRaisesRegex(B.BridgeError, "Zeitstempel"):
                B.cache_store(key, {"fetched_at": invalid, "basis": "unknown",
                                    "timezone": "America/New_York", "bars": history})

    def test_adjusted_yahoo_ohlc_does_not_retain_raw_share_volume(self):
        day = datetime.now(ZoneInfo("Europe/Berlin")).date() - timedelta(days=5)
        stamp = int(datetime(day.year, day.month, day.day, tzinfo=ZoneInfo("Europe/Berlin")).timestamp())
        next_day = day - timedelta(days=1)
        stamp2 = int(datetime(next_day.year, next_day.month, next_day.day, tzinfo=ZoneInfo("Europe/Berlin")).timestamp())
        payload = {"chart": {"result": [{
            "meta": {"exchangeTimezoneName": "Europe/Berlin"},
            "timestamp": [stamp2, stamp],
            "indicators": {
                "quote": [{"open": [99, 100], "high": [101, 102], "low": [98, 99], "close": [100, 101], "volume": [900, 1000]}],
                "adjclose": [{"adjclose": [94, 95]}]
            }
        }]}}
        with mock.patch.object(B, "fetch_url", return_value=json.dumps(payload).encode("utf-8")):
            result, basis, _ = B.yahoo_bars("EUNL.DE", True)
        self.assertEqual(basis, "adjusted")
        self.assertEqual(len(result), 2)
        self.assertIsNone(result[0]["volume"],
                          "adjusted OHLC must not expose raw volume as model-ready volume")
        self.assertEqual(result[0]["raw_volume"], 900)
        self.assertEqual(result[1]["raw_volume"], 1000)
        self.assertIsNone(result[1]["volume"])

    def test_yahoo_daily_bars_use_exchange_local_calendar_dates(self):
        timezone_name = "Europe/Berlin"
        exchange_tz = ZoneInfo(timezone_name)
        first = datetime.now(exchange_tz).date() - timedelta(days=5)
        second = first + timedelta(days=1)
        stamps = [
            int(datetime(first.year, first.month, first.day, tzinfo=exchange_tz).timestamp()),
            int(datetime(second.year, second.month, second.day, tzinfo=exchange_tz).timestamp()),
        ]
        payload = {"chart": {"result": [{
            "meta": {"exchangeTimezoneName": timezone_name},
            "timestamp": stamps,
            "indicators": {"quote": [{
                "open": [100, 101], "high": [102, 103], "low": [99, 100],
                "close": [101, 102], "volume": [1000, 1100]
            }]}
        }]}}
        with mock.patch.object(B, "fetch_url", return_value=json.dumps(payload).encode("utf-8")):
            result, basis, tz = B.yahoo_bars("EUNL.DE", False)
        self.assertEqual([row["date"] for row in result], [first.isoformat(), second.isoformat()])
        self.assertEqual(basis, "unknown")
        self.assertEqual(tz, timezone_name)

    def test_legacy_stooq_cache_migrates_timezone_but_legacy_yahoo_cache_is_rejected(self):
        history = bars(date.today() - timedelta(days=80), 50)
        digest = hashlib.sha256(B._canonical_bars(history)).hexdigest()
        stooq_key = "stooq|spy.us|0"
        stooq_path = B.cache_dir() / (hashlib.sha256(stooq_key.encode()).hexdigest() + ".json")
        stooq_path.write_text(json.dumps({"schema": 1, "fetched_at": time.time(), "basis": "unknown",
                                          "bars": history, "sha256": digest}), encoding="utf-8")
        migrated = B.cache_load(stooq_key)
        self.assertEqual(migrated["timezone"], "America/New_York")

        yahoo_key = "yahoo|SPY|0"
        yahoo_path = B.cache_dir() / (hashlib.sha256(yahoo_key.encode()).hexdigest() + ".json")
        yahoo_path.write_text(json.dumps({"schema": 1, "fetched_at": time.time(), "basis": "unknown",
                                          "bars": history, "sha256": digest}), encoding="utf-8")
        self.assertIsNone(B.cache_load(yahoo_key))

    def test_stooq_brent_symbol_uses_cme_chicago_timezone(self):
        self.assertEqual(B.timezone_for_symbol("bz.f"), "America/Chicago")
        self.assertEqual(B.timezone_for_symbol("gc.f"), "America/Chicago")
        self.assertEqual(B.timezone_for_symbol("cb.f"), "Europe/London")
        self.assertEqual(B.timezone_for_symbol("btcusd"), "UTC")
        with self.assertRaisesRegex(B.BridgeError, "Keine verifizierte Börsen-Zeitzone"):
            B.timezone_for_symbol("custom.f")

    def test_missing_iana_timezone_data_fails_with_actionable_bridge_error(self):
        with mock.patch.object(B, "ZoneInfo", side_effect=B.ZoneInfoNotFoundError("missing")):
            with self.assertRaisesRegex(B.BridgeError, "IANA-Zeitzonendaten"):
                B.stooq_bars("spy.us")

    def test_only_explicitly_allowed_origins_pass(self):
        self.assertTrue(B.allowed_origin("https://trade.erdgebunden.de"))
        self.assertTrue(B.allowed_origin("https://quanttrend-tradar-preview.onrender.com"))
        self.assertFalse(B.allowed_origin("https://evil.example"))
        self.assertFalse(B.allowed_origin("null"))


    def test_invalid_present_volume_fails_closed_but_missing_volume_remains_unknown(self):
        day = (date.today() - timedelta(days=5)).isoformat()
        base = {"date": day, "open": 100.0, "high": 101.0, "low": 99.0, "close": 100.5}
        for invalid in (-1, "NaN", "Infinity", "not-a-number", True):
            with self.subTest(volume=invalid):
                with self.assertRaisesRegex(B.BridgeError, "Ungültiges Volumen"):
                    B.validate_bars([{**base, "volume": invalid}])
        for missing in (None, ""):
            with self.subTest(volume=missing):
                parsed = B.validate_bars([{**base, "volume": missing},
                                          {**base, "date": (date.today() - timedelta(days=4)).isoformat(), "volume": missing}])
                self.assertEqual([row["volume"] for row in parsed], [None, None])
        valid = B.validate_bars([{**base, "volume": 0},
                                 {**base, "date": (date.today() - timedelta(days=4)).isoformat(), "volume": "1250"}])
        self.assertEqual([row["volume"] for row in valid], [0.0, 1250.0])

    def test_provider_volume_corruption_is_not_silently_downgraded_to_missing(self):
        day = (date.today() - timedelta(days=5)).isoformat()
        payload = {"chart": {"result": [{
            "meta": {"exchangeTimezoneName": "UTC"},
            "timestamp": [int(datetime.fromisoformat(day).replace(tzinfo=timezone.utc).timestamp())],
            "indicators": {"quote": [{"open": [100], "high": [101], "low": [99],
                                       "close": [100], "volume": [-100]}]}
        }]}}
        with mock.patch.object(B, "fetch_url", return_value=json.dumps(payload).encode("utf-8")):
            with self.assertRaisesRegex(B.BridgeError, "Ungültiges Volumen"):
                B.yahoo_bars("SPY", False)

if __name__ == "__main__":
    unittest.main()
