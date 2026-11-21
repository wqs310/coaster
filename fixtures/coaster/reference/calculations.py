"""Pure calculations over canonical regular-session closes; no I/O or clock access."""
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, localcontext, ROUND_HALF_EVEN
from typing import Iterable, Optional, Tuple, Union

Number = Union[Decimal, str, int]
DEFAULT_THRESHOLDS = (5, 10, 15, 20, 25, 30, 40)


def decimal(value: Number) -> Decimal:
    # Floats are deliberately rejected: adapters must preserve decimal source text.
    if isinstance(value, bool) or not isinstance(value, (Decimal, str, int)):
        raise ValueError("Expected a decimal string, Decimal, or integer")
    try:
        result = Decimal(value)
    except Exception as exc:
        raise ValueError("Invalid decimal value") from exc
    if not result.is_finite():
        raise ValueError("Value must be finite")
    return result


def thresholds(values: Iterable[Number]) -> Tuple[Decimal, ...]:
    levels = tuple(decimal(v) for v in values)
    if any(not 0 < v < 100 for v in levels) or len(set(levels)) != len(levels):
        raise ValueError("Thresholds must be unique and strictly between 0 and 100")
    return tuple(sorted(levels))


@dataclass(frozen=True)
class DailyClose:
    trade_date: date
    close: Number

    def __post_init__(self):
        if type(self.trade_date) is not date:
            raise ValueError("Expected an exchange-local trade date")
        value = decimal(self.close)
        if value <= 0:
            raise ValueError("Close must be positive")
        object.__setattr__(self, "close", value)


@dataclass(frozen=True)
class Snapshot:
    trade_date: date
    close_price: Decimal
    previous_close: Optional[Decimal]
    ath_price: Decimal
    ath_date: date
    ath_is_verified: bool
    drawdown_pct: Decimal
    daily_change_pct: Optional[Decimal]
    recovery_needed_pct: Decimal
    days_underwater: int
    market_status: str

    @property
    def peak_label(self) -> str:
        return "All-time closing high" if self.ath_is_verified else "Highest available historical close"


@dataclass(frozen=True)
class ThresholdPlan:
    state: str  # NEXT_LEVEL, NO_LEVELS, ALL_LEVELS_REACHED
    reached: Tuple[Decimal, ...]
    next_threshold: Optional[Decimal] = None
    target_price: Optional[Decimal] = None
    distance_to_threshold_pct: Optional[Decimal] = None


def calculate_history(prices: Iterable[DailyClose], *, as_of: date,
                      history_is_complete: bool = False) -> Tuple[Snapshot, ...]:
    """Rebuild from full available history. Reject invalid batches atomically.

    Input may be unordered. Duplicate/future dates fail rather than silently
    choosing a value. Missing sessions are not filled. Completeness must be
    independently verified by ingestion before setting history_is_complete.
    """
    if type(as_of) is not date or type(history_is_complete) is not bool:
        raise ValueError("Expected date and boolean coverage flag")
    rows = sorted(prices, key=lambda p: p.trade_date)
    if not rows:
        raise ValueError("At least one valid close is required")
    if len({p.trade_date for p in rows}) != len(rows):
        raise ValueError("Duplicate trading date")
    if rows[-1].trade_date > as_of:
        raise ValueError("Future trading date")
    results = []
    peak = rows[0].close
    peak_date = rows[0].trade_date
    previous = None
    with localcontext() as ctx:
        ctx.prec = 50
        ctx.rounding = ROUND_HALF_EVEN
        for row in rows:
            close = row.close
            if close >= peak:
                peak, peak_date = close, row.trade_date
            status = "AT_ATH"
            if close < peak:
                status = "SEVERE_DRAWDOWN"
                for bound, label in ((5, "NEAR_PEAK"), (10, "PULLBACK"),
                                     (20, "CORRECTION"), (30, "BEAR_TERRITORY"),
                                     (40, "DEEP_DRAWDOWN")):
                    if (peak - close) * 100 < peak * bound:
                        status = label
                        break
            results.append(Snapshot(
                row.trade_date, close, previous, peak, peak_date,
                history_is_complete, (close - peak) / peak * 100,
                None if previous is None else (close - previous) / previous * 100,
                (peak - close) / close * 100,
                (row.trade_date - peak_date).days, status))
            previous = close
    return tuple(results)


def calculate_plan(snapshot: Snapshot,
                   levels: Iterable[Number] = DEFAULT_THRESHOLDS) -> ThresholdPlan:
    configured = thresholds(levels)
    if not configured:
        return ThresholdPlan("NO_LEVELS", ())
    with localcontext() as ctx:
        ctx.prec = 50
        ctx.rounding = ROUND_HALF_EVEN
        # Compare prices, not rounded drawdown percentages, at boundaries.
        reached = tuple(t for t in configured if
                        snapshot.close_price * 100 <= snapshot.ath_price * (100 - t))
        remaining = tuple(t for t in configured if t not in reached)
        if not remaining:
            return ThresholdPlan("ALL_LEVELS_REACHED", reached)
        level = remaining[0]
        target = snapshot.ath_price * (100 - level) / 100
        distance = (snapshot.close_price - target) / snapshot.close_price * 100
        return ThresholdPlan("NEXT_LEVEL", reached, level, target, distance)
