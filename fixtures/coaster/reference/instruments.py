"""Ticker identities and presets; provider mappings require explicit configuration."""
from dataclasses import dataclass
from typing import Optional
import re
from zoneinfo import ZoneInfo


@dataclass(frozen=True)
class Instrument:
    instrument_id: str
    display_symbol: str
    display_name: str
    instrument_type: str
    region: str
    currency: str
    timezone: str
    unit: str
    price_basis: str
    exchange: Optional[str] = None
    calendar: Optional[str] = None
    provider_name: Optional[str] = None
    provider_symbol: Optional[str] = None
    history_start_date: Optional[str] = None
    history_is_complete: bool = False


def _index(key, symbol, name, region, currency, timezone):
    return Instrument(key, symbol, name, "INDEX", region, currency, timezone,
                      "POINTS", "PRICE_INDEX_CLOSE")


INSTRUMENTS = (
    _index("spx", "SPX", "S&P 500", "US", "USD", "America/New_York"),
    Instrument("spy", "SPY", "SPDR S&P 500 ETF Trust", "ETF", "US", "USD",
               "America/New_York", "USD", "SPLIT_ADJUSTED_CLOSE"),
    _index("ndx", "NDX", "Nasdaq 100", "US", "USD", "America/New_York"),
    Instrument("qqq", "QQQ", "Invesco QQQ", "ETF", "US", "USD",
               "America/New_York", "USD", "SPLIT_ADJUSTED_CLOSE"),
    _index("csi300", "000300", "CSI 300", "China", "CNY", "Asia/Shanghai"),
    _index("shanghai", "000001", "Shanghai Composite", "China", "CNY", "Asia/Shanghai"),
    _index("chinext", "399006", "ChiNext", "China", "CNY", "Asia/Shanghai"),
    _index("star50", "000688", "STAR 50", "China", "CNY", "Asia/Shanghai"),
    _index("hsi", "HSI", "Hang Seng", "Hong Kong", "HKD", "Asia/Hong_Kong"),
    _index("hstech", "HSTECH", "Hang Seng TECH", "Hong Kong", "HKD", "Asia/Hong_Kong"),
)
DEFAULT_PRIMARY_INSTRUMENT = "spy"


# Presets describe identity only; provider/exchange mappings remain explicit.
POPULAR_TICKERS = ("spy", "qqq", "voo", "iwm", "dia", "vti", "aapl", "msft", "nvda")
INSTRUMENTS += tuple(
    Instrument(symbol.lower(), symbol, name, kind, "US", "USD",
               "America/New_York", "USD", "SPLIT_ADJUSTED_CLOSE")
    for symbol, name, kind in (
        ("VOO", "Vanguard S&P 500 ETF", "ETF"),
        ("IWM", "iShares Russell 2000 ETF", "ETF"),
        ("DIA", "SPDR Dow Jones Industrial Average ETF Trust", "ETF"),
        ("VTI", "Vanguard Total Stock Market ETF", "ETF"),
        ("AAPL", "Apple", "STOCK"), ("MSFT", "Microsoft", "STOCK"),
        ("NVDA", "NVIDIA", "STOCK")))


def normalize_ticker(value):
    if not isinstance(value, str):
        raise ValueError("Invalid ticker")
    value = value.strip().lower()
    if not re.fullmatch(r"[a-z0-9^][a-z0-9.^=-]{0,23}", value):
        raise ValueError("Invalid ticker")
    return value


def validate_instrument(instrument):
    if normalize_ticker(instrument.instrument_id) != instrument.instrument_id:
        raise ValueError("Instrument ID must be canonical lowercase")
    for value in (instrument.display_symbol, instrument.display_name, instrument.region,
                  instrument.currency, instrument.timezone, instrument.unit):
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Missing instrument identity")
    ZoneInfo(instrument.timezone)
    if (instrument.instrument_type, instrument.price_basis) not in (
            ("ETF", "SPLIT_ADJUSTED_CLOSE"), ("STOCK", "SPLIT_ADJUSTED_CLOSE"),
            ("INDEX", "PRICE_INDEX_CLOSE")):
        raise ValueError("Unsupported instrument or price basis")
    if instrument.history_is_complete is not False:
        raise ValueError("Lifetime coverage certification is not implemented")
    return instrument
