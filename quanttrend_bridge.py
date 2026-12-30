#!/usr/bin/env python3
"""QuantTrend local market-data bridge.

Binds exclusively to 127.0.0.1. Uses only Python's standard library.
Supported providers: Yahoo Finance chart API and Stooq daily CSV.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import os
import threading
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from urllib.request import HTTPRedirectHandler, build_opener
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

HOST = "127.0.0.1"
DEFAULT_PORT = 8765
def _read_version() -> str:
    try:
        version = (Path(__file__).resolve().parent / "VERSION").read_text(encoding="utf-8").strip()
    except OSError:
        return "dev"
    return version if re.fullmatch(r"\d+\.\d+\.\d+", version) else "dev"


VERSION = _read_version()
USER_AGENT = f"QuantTrendLocalBridge/{VERSION} (+localhost; read-only)"
TTL_SECONDS = int(os.environ.get("QUANTTREND_BRIDGE_TTL", "3600"))
MAX_STALE_SECONDS = int(os.environ.get("QUANTTREND_BRIDGE_MAX_STALE", str(7 * 86400)))
DAILY_LIMIT = int(os.environ.get("QUANTTREND_BRIDGE_DAILY", "300"))
MAX_BODY = 16 * 1024 * 1024
MAX_CACHE_BYTES = 32 * 1024 * 1024
MAX_QUOTA_BYTES = 64 * 1024
ASSET_SYMBOLS = {
    "SPY": {"yahoo": "SPY", "stooq": "spy.us"},
    "QQQ": {"yahoo": "QQQ", "stooq": "qqq.us"},
    "IWM": {"yahoo": "IWM", "stooq": "iwm.us"},
    "DIA": {"yahoo": "DIA", "stooq": "dia.us"},
    "VTI": {"yahoo": "VTI", "stooq": "vti.us"},
    "VOO": {"yahoo": "VOO", "stooq": "voo.us"},
    "ARKK": {"yahoo": "ARKK", "stooq": "arkk.us"},
    "XLF": {"yahoo": "XLF", "stooq": "xlf.us"},
    "XLK": {"yahoo": "XLK", "stooq": "xlk.us"},
    "XLE": {"yahoo": "XLE", "stooq": "xle.us"},
    "GLD": {"yahoo": "GLD", "stooq": "gld.us"},
    "TLT": {"yahoo": "TLT", "stooq": "tlt.us"},
    "VWCE.DE": {"yahoo": "VWCE.DE", "stooq": "vwce.de"},
    "EUNL.DE": {"yahoo": "EUNL.DE", "stooq": "eunl.de"},
    "IQQE.DE": {"yahoo": "IQQE.DE", "stooq": "iqqe.de"},
    "XMAW.DE": {"yahoo": "XMAW.DE", "stooq": "xmaw.de"},
    "NVDA": {"yahoo": "NVDA", "stooq": "nvda.us"},
    "AAPL": {"yahoo": "AAPL", "stooq": "aapl.us"},
    "TSLA": {"yahoo": "TSLA", "stooq": "tsla.us"},
    "MSFT": {"yahoo": "MSFT", "stooq": "msft.us"},
    "AMZN": {"yahoo": "AMZN", "stooq": "amzn.us"},
    "BTC": {"yahoo": "BTC-USD", "stooq": "btcusd"},
    "GOLD": {"yahoo": "GC=F", "stooq": "gc.f"},
    "OIL": {"yahoo": "BZ=F", "stooq": "bz.f"},
}
SYMBOL_RE = re.compile(r"^[A-Za-z0-9.^=_-]{1,32}$")


def allowed_origin(origin: str) -> bool:
    if origin in ("https://trade.erdgebunden.de", "https://quanttrend-tradar-preview.onrender.com"):
        return True
    match = re.fullmatch(r"http://(?:localhost|127\.0\.0\.1):(\d{1,5})", origin)
    if not match:
        return origin in ("http://localhost", "http://127.0.0.1")
    port = int(match.group(1))
    return 1 <= port <= 65535


def allowed_host(host: str, port: int) -> bool:
    normalized = host.strip().lower()
    return normalized in {f"127.0.0.1:{port}", f"localhost:{port}"}


class BridgeError(Exception):
    pass


class BridgeStorageError(BridgeError):
    pass


class ProviderRateLimitError(BridgeError):
    def __init__(self, message: str, retry_after: float = 60.0):
        super().__init__(message)
        self.retry_after = max(1.0, min(1800.0, retry_after))


class RejectRedirectHandler(HTTPRedirectHandler):
    """Provider redirects are rejected; the bridge never follows a new host or path."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch_url(url: str) -> bytes:
    parsed = urllib.parse.urlsplit(url)
    if (
        parsed.scheme != "https"
        or parsed.hostname not in {"query1.finance.yahoo.com", "stooq.com"}
        or parsed.username is not None
        or parsed.password is not None
        or parsed.port is not None
        or parsed.fragment
    ):
        raise BridgeError("Provider-URL liegt außerhalb der festen HTTPS-Allowlist.")
    req = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept": "application/json,text/csv,*/*"},
        method="GET",
    )
    try:
        opener = build_opener(RejectRedirectHandler())
        with opener.open(req, timeout=25) as response:
            data = response.read(MAX_BODY + 1)
            if len(data) > MAX_BODY:
                raise BridgeError("Provider-Antwort überschreitet 16 MiB.")
            if response.status != 200:
                raise BridgeError(f"Provider HTTP {response.status}.")
            return data
    except urllib.error.HTTPError as exc:
        if exc.code == 429:
            retry_after = 60.0
            raw_retry = exc.headers.get("Retry-After") if exc.headers else None
            if raw_retry:
                try:
                    retry_after = float(raw_retry)
                except (TypeError, ValueError):
                    retry_after = 60.0
            raise ProviderRateLimitError(
                f"Provider HTTP 429: {exc.reason}", retry_after
            ) from exc
        raise BridgeError(f"Provider HTTP {exc.code}: {exc.reason}") from exc
    except (urllib.error.URLError, TimeoutError) as exc:
        raise BridgeError(f"Provider nicht erreichbar: {exc}") from exc


def finite_number(value: Any, field: str) -> float:
    if isinstance(value, bool):
        raise BridgeError(f"Ungültiger Zahlenwert in {field}.")
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError) as exc:
        raise BridgeError(f"Ungültiger Zahlenwert in {field}.") from exc
    if not math.isfinite(number) or number <= 0:
        raise BridgeError(f"Nicht positiver oder nicht endlicher Wert in {field}.")
    return number


def validate_bars(rows: list[dict[str, Any]], as_of_date: date | None = None) -> list[dict[str, Any]]:
    today = as_of_date or datetime.now(timezone.utc).date()
    normalized: dict[str, dict[str, Any]] = {}
    for row in rows:
        try:
            d = date.fromisoformat(str(row["date"]))
        except (KeyError, TypeError, ValueError) as exc:
            raise BridgeError("Ungültiges Tagesdatum in Provider-Daten.") from exc
        if d >= today:
            continue
        bar = {"date": d.isoformat()}
        for key in ("open", "high", "low", "close"):
            bar[key] = finite_number(row.get(key), key)
        raw_volume = row.get("volume")
        if raw_volume is None or raw_volume == "":
            bar["volume"] = None
        else:
            if isinstance(raw_volume, bool):
                raise BridgeError(f"Ungültiges Volumen am {bar['date']}: boolescher Wert.")
            try:
                volume = float(raw_volume)
            except (TypeError, ValueError, OverflowError) as exc:
                raise BridgeError(f"Ungültiges Volumen am {bar['date']}: kein numerischer Wert.") from exc
            if not math.isfinite(volume) or volume < 0:
                raise BridgeError(f"Ungültiges Volumen am {bar['date']}: Wert muss endlich und nicht negativ sein.")
            bar["volume"] = volume
        if "raw_volume" in row:
            raw_value = row.get("raw_volume")
            if raw_value is None or raw_value == "":
                bar["raw_volume"] = None
            else:
                if isinstance(raw_value, bool):
                    raise BridgeError(f"Ungültiges Rohvolumen am {bar['date']}: boolescher Wert.")
                try:
                    raw_number = float(raw_value)
                except (TypeError, ValueError, OverflowError) as exc:
                    raise BridgeError(f"Ungültiges Rohvolumen am {bar['date']}: kein numerischer Wert.") from exc
                if not math.isfinite(raw_number) or raw_number < 0:
                    raise BridgeError(f"Ungültiges Rohvolumen am {bar['date']}: Wert muss endlich und nicht negativ sein.")
                bar["raw_volume"] = raw_number
        if bar["high"] < max(bar["open"], bar["close"], bar["low"]):
            raise BridgeError(f"OHLC-Inkonsistenz am {bar['date']}: High zu niedrig.")
        if bar["low"] > min(bar["open"], bar["close"], bar["high"]):
            raise BridgeError(f"OHLC-Inkonsistenz am {bar['date']}: Low zu hoch.")
        if bar["date"] in normalized:
            raise BridgeError(f"Doppelter Provider-Bar am {bar['date']} — keine stille Überschreibung.")
        normalized[bar["date"]] = bar
    result = [normalized[key] for key in sorted(normalized)]
    if len(result) < 2:
        raise BridgeError("Provider lieferte weniger als zwei abgeschlossene Tagesbars.")
    return result


def yahoo_bars(symbol: str, adjusted: bool, span: str = "5y") -> tuple[list[dict[str, Any]], str, str]:
    encoded = urllib.parse.quote(symbol, safe="")
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded}?range={span}&interval=1d&events=div%2Csplits"
    payload = json.loads(fetch_url(url).decode("utf-8"))
    chart = payload.get("chart") or {}
    if chart.get("error"):
        raise BridgeError(str(chart["error"].get("description") or "Yahoo meldet einen Fehler."))
    result = (chart.get("result") or [None])[0]
    if not result:
        raise BridgeError("Yahoo lieferte keine Zeitreihe.")
    timezone_name = (result.get("meta") or {}).get("exchangeTimezoneName")
    if not isinstance(timezone_name, str) or not timezone_name:
        raise BridgeError("Yahoo lieferte keine gültige Börsen-Zeitzone.")
    try:
        exchange_tz = ZoneInfo(timezone_name)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise BridgeError(f"IANA-Zeitzonendaten für Yahoo-Börse {timezone_name} fehlen oder sind ungültig.") from exc
    today_exchange = datetime.now(exchange_tz).date()
    timestamps = result.get("timestamp") or []
    quote = ((result.get("indicators") or {}).get("quote") or [{}])[0]
    adj = ((result.get("indicators") or {}).get("adjclose") or [{}])[0].get("adjclose") or []
    fields = {key: quote.get(key) or [] for key in ("open", "high", "low", "close", "volume")}
    rows = []
    for index, stamp in enumerate(timestamps):
        try:
            if isinstance(stamp, bool) or int(stamp) <= 0:
                continue
            dt = datetime.fromtimestamp(int(stamp), timezone.utc).astimezone(exchange_tz).date().isoformat()
            values = {key: fields[key][index] if index < len(fields[key]) else None for key in fields}
            if any(values[k] is None for k in ("open", "high", "low", "close")):
                continue
            if adjusted:
                adj_close = adj[index] if index < len(adj) else None
                raw_close = values["close"]
                if adj_close is None or raw_close in (None, 0):
                    continue
                factor = float(adj_close) / float(raw_close)
                if not math.isfinite(factor) or factor <= 0:
                    continue
                for key in ("open", "high", "low", "close"):
                    values[key] = float(values[key]) * factor
                # Keep the as-traded volume for audit/export, but do not expose it
                # as model-ready volume beside split/dividend-adjusted OHLC.
                values["raw_volume"] = values["volume"]
                values["volume"] = None
            rows.append({"date": dt, **values})
        except (ValueError, TypeError, OverflowError):
            continue
    return validate_bars(rows, as_of_date=today_exchange), "adjusted" if adjusted else "unknown", timezone_name


def timezone_for_symbol(symbol: str) -> str:
    normalized = symbol.lower()
    if normalized.endswith('.de'):
        return 'Europe/Berlin'
    if normalized.endswith('.us'):
        return 'America/New_York'
    if normalized in ('gc.f', 'bz.f'):
        return 'America/Chicago'
    if normalized == 'cb.f':
        return 'Europe/London'
    if normalized == 'btcusd':
        return 'UTC'
    raise BridgeError(f"Keine verifizierte Börsen-Zeitzone für Stooq-Symbol {symbol}; Abruf wird abgebrochen.")


def stooq_bars(symbol: str, since: date | None = None) -> tuple[list[dict[str, Any]], str, str]:
    timezone_name = timezone_for_symbol(symbol)
    try:
        exchange_tz = ZoneInfo(timezone_name)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise BridgeError(f"IANA-Zeitzonendaten für {timezone_name} fehlen oder sind ungültig.") from exc
    today_exchange = datetime.now(exchange_tz).date()
    encoded = urllib.parse.quote(symbol.lower(), safe=".")
    url = f"https://stooq.com/q/d/l/?s={encoded}&i=d"
    if since is not None:
        url += f"&d1={since:%Y%m%d}&d2={today_exchange:%Y%m%d}"
    text = fetch_url(url).decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames or not {"Date", "Open", "High", "Low", "Close"}.issubset(reader.fieldnames):
        raise BridgeError("Stooq lieferte keine erwartete CSV-Kopfzeile.")
    rows = []
    for row in reader:
        rows.append({
            "date": row.get("Date"),
            "open": row.get("Open"),
            "high": row.get("High"),
            "low": row.get("Low"),
            "close": row.get("Close"),
            "volume": row.get("Volume"),
        })
    return validate_bars(rows, as_of_date=today_exchange), "unknown", timezone_name


def data_flags(bars: list[dict[str, Any]]) -> list[dict[str, Any]]:
    flags: list[dict[str, Any]] = []
    for previous, current in zip(bars, bars[1:]):
        ratio = current["close"] / previous["close"]
        if ratio >= 1.8 or ratio <= 0.55:
            flags.append({"date": current["date"], "type": "large_close_change_review", "ratio": round(ratio, 6)})
        try:
            gap = (date.fromisoformat(current["date"]) - date.fromisoformat(previous["date"])).days
        except ValueError:
            gap = 0
        if gap > 7:
            flags.append({"date": current["date"], "type": "calendar_gap_review", "days": gap})
    return flags



# Persistent cache and provider budgets. Stale data is exposed only as an explicit
# diagnostic fallback; the browser refuses to install it into the active dataset.
_io_lock = threading.RLock()
_key_locks: dict[str, threading.Lock] = {}
_key_locks_guard = threading.Lock()


def cache_dir() -> Path:
    raw = os.environ.get("QUANTTREND_BRIDGE_CACHE") or (Path.home() / ".cache" / "quanttrend-bridge")
    path = Path(raw).expanduser()
    try:
        if path.is_symlink():
            raise BridgeStorageError("Bridge-Cache-Verzeichnis darf kein symbolischer Link sein.")
        path.mkdir(mode=0o700, parents=True, exist_ok=True)
        if path.is_symlink():
            raise BridgeError("Bridge-Cache-Verzeichnis darf kein symbolischer Link sein.")
        path.chmod(0o700)
        resolved = path.resolve(strict=True)
        if not resolved.is_dir():
            raise BridgeStorageError("Bridge-Cache-Pfad ist kein Verzeichnis.")
        return resolved
    except BridgeError:
        raise
    except OSError as exc:
        raise BridgeStorageError(f"Bridge-Cache-Verzeichnis ist nicht verfügbar: {exc.strerror or exc}") from exc


def _key_lock(key: str) -> threading.Lock:
    with _key_locks_guard:
        return _key_locks.setdefault(key, threading.Lock())


def _canonical_bars(bars: list[dict[str, Any]]) -> bytes:
    return json.dumps(bars, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")


def _atomic_write(path: Path, payload: dict[str, Any]) -> None:
    descriptor, temporary_name = tempfile.mkstemp(prefix=path.name + ".tmp.", dir=path.parent)
    temporary = Path(temporary_name)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
            json.dump(payload, stream, separators=(",", ":"), allow_nan=False)
        os.chmod(temporary, 0o600)
        os.replace(temporary, path)
        os.chmod(path, 0o600)
    finally:
        temporary.unlink(missing_ok=True)


def cache_load(key: str) -> dict[str, Any] | None:
    path = cache_dir() / (hashlib.sha256(key.encode()).hexdigest() + ".json")
    if path.is_symlink():
        return None
    try:
        if path.stat().st_size > MAX_CACHE_BYTES:
            return None
        record = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(record, dict) or record.get("schema") != 1:
            return None
        fetched_at = record.get("fetched_at")
        if isinstance(fetched_at, bool) or not isinstance(fetched_at, (int, float)) or not math.isfinite(fetched_at) or fetched_at < 0:
            return None
        # A future timestamp must never make an old or tampered cache entry appear fresh.
        if fetched_at > time.time() + 60:
            return None
        if record.get("basis") not in ("unknown", "adjusted", "raw"):
            return None
        timezone_name = record.get("timezone")
        if not timezone_name:
            try:
                provider, symbol, _ = key.split("|", 2)
            except ValueError:
                return None
            # Legacy Yahoo cache dates were converted in UTC and can be one day wrong.
            # Discard them; legacy Stooq dates are already exchange-calendar dates.
            if provider == "yahoo":
                return None
            timezone_name = timezone_for_symbol(symbol)
        if not isinstance(timezone_name, str) or not timezone_name:
            return None
        try:
            exchange_tz = ZoneInfo(timezone_name)
        except (ZoneInfoNotFoundError, ValueError):
            return None
        bars = validate_bars(record.get("bars"), as_of_date=datetime.now(exchange_tz).date())
        if len(bars) != len(record["bars"]):
            return None
        digest = hashlib.sha256(_canonical_bars(bars)).hexdigest()
        if digest != record.get("sha256"):
            return None
        return {**record, "timezone": timezone_name, "bars": bars}
    except (OSError, ValueError, TypeError, KeyError, BridgeError):
        return None


def cache_store(key: str, record: dict[str, Any]) -> None:
    fetched_at = record.get('fetched_at')
    if isinstance(fetched_at, bool) or not isinstance(fetched_at, (int, float)) or not math.isfinite(fetched_at) or fetched_at < 0 or fetched_at > time.time() + 60:
        raise BridgeError('Ungültiger oder zukünftiger Zeitstempel für Bridge-Cache.')
    timezone_name = record.get('timezone')
    if not isinstance(timezone_name, str) or not timezone_name:
        raise BridgeError('Börsen-Zeitzone für Bridge-Cache fehlt.')
    try:
        exchange_tz = ZoneInfo(timezone_name)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise BridgeError('Ungültige Börsen-Zeitzone für Bridge-Cache.') from exc
    bars = validate_bars(record["bars"], as_of_date=datetime.now(exchange_tz).date())
    if record.get("basis") not in ("unknown", "adjusted", "raw"):
        raise BridgeError("Unbekannte Preisbasis für Bridge-Cache.")
    payload = {
        "schema": 1,
        "fetched_at": float(fetched_at),
        "basis": record["basis"],
        "timezone": record["timezone"],
        "bars": bars,
        "sha256": hashlib.sha256(_canonical_bars(bars)).hexdigest(),
    }
    path = cache_dir() / (hashlib.sha256(key.encode()).hexdigest() + ".json")
    with _io_lock:
        _atomic_write(path, payload)


def provider_pause_state(provider: str) -> dict[str, Any] | None:
    path = cache_dir() / f"pause-{provider}.json"
    if path.is_symlink():
        raise BridgeStorageError("Bridge-Providerpause darf kein symbolischer Link sein.")
    try:
        if path.stat().st_size > MAX_QUOTA_BYTES:
            raise BridgeStorageError("Bridge-Providerpause überschreitet die zulässige Dateigröße.")
        state = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        raise BridgeStorageError("Bridge-Providerpause ist beschädigt; Fail-Closed.") from exc
    generation = state.get("generation", 0) if isinstance(state, dict) else None
    if (not isinstance(state, dict)
        or isinstance(state.get("until"), bool)
        or not isinstance(state.get("until"), (int, float))
        or not math.isfinite(state["until"]) or state["until"] < 0
        or isinstance(state.get("strikes"), bool)
        or not isinstance(state.get("strikes"), int)
        or not 0 <= state["strikes"] <= 5
        or isinstance(generation, bool)
        or not isinstance(generation, int)
        or generation < 0):
        raise BridgeStorageError("Bridge-Providerpause ist ungültig; Fail-Closed.")
    # Older pause records did not contain a generation. Treat them as generation zero.
    return {**state, "generation": generation}


def record_provider_limited(provider: str, retry_after: float) -> float:
    now = time.time()
    with _io_lock:
        state = provider_pause_state(provider) or {"until": 0.0, "strikes": 0, "generation": 0}
        strikes = min(5, int(state["strikes"]) + 1)
        generation = int(state.get("generation", 0)) + 1
        provider_delay = max(1.0, min(1800.0, retry_after))
        delay = min(1800.0, max(provider_delay, 60.0 * (2 ** (strikes - 1))))
        until = max(float(state["until"]), now + delay)
        _atomic_write(cache_dir() / f"pause-{provider}.json", {
            "until": until, "strikes": strikes, "last_limited": now, "generation": generation
        })
    return until


def clear_provider_pause(provider: str, expected_generation: int) -> None:
    path = cache_dir() / f"pause-{provider}.json"
    with _io_lock:
        if path.is_symlink():
            raise BridgeStorageError("Bridge-Providerpause darf kein symbolischer Link sein.")
        state = provider_pause_state(provider)
        if state is None:
            return
        # A successful request may reset only the cooldown state it observed when
        # it was admitted. A concurrent 429 increments the generation and wins.
        if state["generation"] != expected_generation or float(state["until"]) > time.time():
            return
        # Keep the generation tombstone instead of deleting the record. This
        # prevents an ABA reset (generation 1 -> absent -> generation 1) while
        # older requests are still in flight.
        state["until"] = 0.0
        state["strikes"] = 0
        try:
            _atomic_write(path, state)
        except OSError as exc:
            raise BridgeStorageError("Bridge-Providerpause konnte nicht zurückgesetzt werden.") from exc


def reserve_provider_quota(provider: str) -> int | None:
    """Atomically reserve one daily request and snapshot the provider-pause generation."""
    with _io_lock:
        pause = provider_pause_state(provider)
        if pause is not None and float(pause["until"]) > time.time():
            until = datetime.fromtimestamp(float(pause["until"]), timezone.utc).isoformat()
            raise BridgeError(f"Provider {provider} wegen HTTP 429 bis {until} pausiert.")
        generation = int(pause.get("generation", 0)) if pause is not None else 0
        path = cache_dir() / f"quota-{datetime.now(timezone.utc):%Y%m%d}.json"
        if path.is_symlink():
            raise BridgeError("Bridge-Providerkontingent darf kein symbolischer Link sein.")
        try:
            if path.exists() and path.stat().st_size > MAX_QUOTA_BYTES:
                raise BridgeError("Bridge-Providerkontingent überschreitet die zulässige Dateigröße.")
            used = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(used, dict):
                raise ValueError("invalid quota record")
        except FileNotFoundError:
            used = {}
        except (OSError, ValueError) as exc:
            raise BridgeError("Bridge-Providerkontingent ist beschädigt; Fail-Closed.") from exc
        current = used.get(provider, 0)
        if isinstance(current, bool) or not isinstance(current, int) or current < 0:
            raise BridgeError("Bridge-Providerkontingent ist ungültig; Fail-Closed.")
        if current >= DAILY_LIMIT:
            return None
        used[provider] = current + 1
        _atomic_write(path, used)
        for old in cache_dir().glob("quota-*.json"):
            if old != path:
                old.unlink(missing_ok=True)
        return generation


def take_quota(provider: str) -> bool:
    return reserve_provider_quota(provider) is not None

def delta_span(gap_days: int) -> str | None:
    for limit, span in ((25, "1mo"), (85, "3mo"), (170, "6mo"), (350, "1y")):
        if gap_days <= limit:
            return span
    return None


def full_history_covers(old: list[dict[str, Any]], new: list[dict[str, Any]]) -> bool:
    if not old or not new:
        return False
    new_dates = {bar.get("date") for bar in new}
    old_dates = [bar.get("date") for bar in old]
    return (
        new[0]["date"] <= old_dates[0]
        and new[-1]["date"] >= old_dates[-1]
        and all(day in new_dates for day in old_dates)
    )


def merge_delta(old: list[dict[str, Any]], new: list[dict[str, Any]], timezone_name: str = 'UTC') -> list[dict[str, Any]] | None:
    old_by_date = {bar["date"]: bar for bar in old}
    overlap = 0
    for bar in new:
        previous = old_by_date.get(bar["date"])
        if previous is None:
            continue
        overlap += 1
        for field in ("open", "high", "low", "close"):
            left, right = float(previous[field]), float(bar[field])
            if not math.isfinite(left) or not math.isfinite(right):
                return None
            if abs(left - right) / max(abs(left), abs(right), 1e-12) > 0.005:
                return None
    if overlap < 2:
        return None
    merged = dict(old_by_date)
    merged.update({bar["date"]: bar for bar in new})
    try:
        return validate_bars([merged[d] for d in sorted(merged)], as_of_date=datetime.now(ZoneInfo(timezone_name)).date())
    except BridgeError:
        return None


def get_bars(provider: str, symbol: str, adjusted: bool) -> tuple[dict[str, Any], dict[str, Any]]:
    key = f"{provider}|{symbol}|{int(adjusted)}"
    with _key_lock(key):
        record = cache_load(key)
        now = time.time()
        timezone_name = record.get('timezone') if record else None
        age = None if record is None else max(0.0, now - float(record["fetched_at"]))
        if record is not None and age <= TTL_SECONDS:
            return record, {"status": "hit", "age_seconds": round(age)}
        stale_ok = record is not None and age <= MAX_STALE_SECONDS

        def serve_stale(reason: str) -> tuple[dict[str, Any], dict[str, Any]]:
            return record, {"status": "stale", "age_seconds": round(age or 0), "stale_reason": reason}  # type: ignore[return-value]

        def full_refresh() -> tuple[list[dict[str, Any]], str, str, int]:
            generation = reserve_provider_quota(provider)
            if generation is None:
                raise BridgeError("Tageskontingent erreicht.")
            result = yahoo_bars(symbol, adjusted) if provider == "yahoo" else stooq_bars(symbol)
            return (*result, generation)

        try:
            bars: list[dict[str, Any]] | None = None
            basis = record["basis"] if record else "unknown"
            status = "miss"
            request_generation: int | None = None
            if record is not None and not adjusted:
                last = date.fromisoformat(record["bars"][-1]["date"])
                gap = max(0, (datetime.now(ZoneInfo(timezone_name)).date() - last).days)
                span = delta_span(gap) if provider == "yahoo" else ("delta" if gap <= 350 else None)
                if span is not None:
                    request_generation = reserve_provider_quota(provider)
                    if request_generation is None:
                        raise BridgeError("Tageskontingent erreicht.")
                    if provider == "yahoo":
                        recent, new_basis, new_timezone = yahoo_bars(symbol, False, span)
                    else:
                        recent, new_basis, new_timezone = stooq_bars(symbol, last - timedelta(days=10))
                    if new_basis == basis and new_timezone == timezone_name:
                        bars = merge_delta(record["bars"], recent, timezone_name)
                    if bars is not None:
                        status = "delta"
            if bars is None:
                bars, basis, timezone_name, request_generation = full_refresh()
                if record is not None and not full_history_covers(record["bars"], bars):
                    raise BridgeError("Vollständiger Provider-Backfill lässt bestehende Handelstage aus oder deckt den gespeicherten Zeitraum nicht ab.")
                status = "miss"
            if request_generation is not None:
                clear_provider_pause(provider, request_generation)
            new_record = {"fetched_at": time.time(), "basis": basis, "timezone": timezone_name, "bars": bars}
            try:
                cache_store(key, new_record)
            except OSError:
                status = "uncached"
            stored = cache_load(key) if status != "uncached" else None
            return stored or new_record, {"status": status, "age_seconds": 0}
        except ProviderRateLimitError as exc:
            until = record_provider_limited(provider, exc.retry_after)
            message = f"Provider {provider} wegen HTTP 429 bis {datetime.fromtimestamp(until, timezone.utc).isoformat()} pausiert."
            if stale_ok:
                return serve_stale(message)
            raise BridgeError(message) from exc
        except (BridgeError, json.JSONDecodeError, UnicodeDecodeError, ValueError, OSError) as exc:
            if stale_ok:
                return serve_stale(str(exc))
            if isinstance(exc, BridgeError):
                raise
            raise BridgeError(f"Providerdaten konnten nicht sicher verarbeitet werden: {exc}") from exc

class Handler(BaseHTTPRequestHandler):
    server_version = f"QuantTrendBridge/{VERSION}"

    def log_message(self, fmt: str, *args: Any) -> None:
        sys.stderr.write("[QuantTrendBridge] " + (fmt % args) + "\n")

    def cors(self) -> None:
        origin = self.headers.get("Origin", "")
        if allowed_origin(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")

    def send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.cors()
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        if not allowed_host(self.headers.get("Host", ""), self.server.server_port):
            self.send_json(421, {"error": "Host-Header ist für die Loopback-Bridge nicht freigegeben."})
            return
        origin = self.headers.get("Origin", "")
        if origin and not allowed_origin(origin):
            self.send_json(403, {"error": "Origin ist für die Loopback-Bridge nicht freigegeben."})
            return
        self.send_response(204)
        self.cors()
        self.end_headers()

    def do_GET(self) -> None:
        if not allowed_host(self.headers.get("Host", ""), self.server.server_port):
            self.send_json(421, {"error": "Host-Header ist für die Loopback-Bridge nicht freigegeben."})
            return
        origin = self.headers.get("Origin", "")
        if origin and not allowed_origin(origin):
            self.send_json(403, {"error": "Origin ist für die Loopback-Bridge nicht freigegeben."})
            return
        parsed = urllib.parse.urlsplit(self.path)
        if parsed.path == "/health":
            self.send_json(200, {"ok": True, "service": "QuantTrend Local Bridge", "version": VERSION, "bind": HOST})
            return
        if parsed.path != "/bars":
            self.send_json(404, {"error": "Unbekannter Endpunkt. Verfügbar: /health und /bars."})
            return
        query = urllib.parse.parse_qs(parsed.query, strict_parsing=False)
        asset = (query.get("asset") or [""])[0].upper()
        provider = (query.get("provider") or [""])[0].lower()
        override = (query.get("symbol") or [""])[0].strip()
        adjusted = (query.get("adjusted") or ["0"])[0] == "1"
        if asset not in ASSET_SYMBOLS:
            self.send_json(400, {"error": "Asset nicht freigegeben."})
            return
        if provider not in ("yahoo", "stooq"):
            self.send_json(400, {"error": "Provider muss yahoo oder stooq sein."})
            return
        symbol = override or ASSET_SYMBOLS[asset][provider]
        if not SYMBOL_RE.fullmatch(symbol):
            self.send_json(400, {"error": "Ungültiges Provider-Symbol."})
            return
        if adjusted and provider != "yahoo":
            self.send_json(400, {"error": "Adjusted OHLC ist nur für Yahoo verfügbar."})
            return
        try:
            record, cache = get_bars(provider, symbol, adjusted)
            bars, basis = record["bars"], record["basis"]
            canonical = json.dumps(bars, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")
            self.send_json(200, {
                "asset": asset,
                "source": f"{provider.title()} {symbol}",
                "basis": basis,
                "timezone": record.get('timezone') or timezone_for_symbol(symbol),
                "bars": bars,
                "flags": data_flags(bars),
                "sha256": hashlib.sha256(canonical).hexdigest(),
                "retrieved_at": datetime.fromtimestamp(record["fetched_at"], timezone.utc).isoformat(),
                "cache": cache,
            })
        except BridgeStorageError as exc:
            self.send_json(503, {"error": str(exc)})
        except BridgeError as exc:
            self.send_json(502, {"error": str(exc)})
        except (json.JSONDecodeError, UnicodeDecodeError, OSError) as exc:
            self.send_json(503, {"error": f"Lokale Bridge-Ressource nicht verfügbar: {exc}"})


def main() -> int:
    parser = argparse.ArgumentParser(description="QuantTrend loopback-only market data bridge")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    args = parser.parse_args()
    if not 1024 <= args.port <= 65535:
        parser.error("Port muss zwischen 1024 und 65535 liegen.")
    server = ThreadingHTTPServer((HOST, args.port), Handler)
    server.daemon_threads = True
    print(f"QuantTrend Local Bridge {VERSION} läuft ausschließlich auf http://{HOST}:{args.port}")
    print("Read-only: Yahoo Finance / Stooq. Beenden mit Ctrl+C.")
    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        print("\nBridge beendet.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
