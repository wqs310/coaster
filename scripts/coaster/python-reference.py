"""Offline test oracle using the byte-pinned, unchanged Python reference.

Synthetic input is read as JSON from stdin; --catalog validates instrument inputs.
No credentials, network calls, inferred prices or database writes.
"""
from dataclasses import asdict
from datetime import date
from decimal import Decimal
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import argparse


ROOT = Path(__file__).resolve().parents[2]
PIN = json.loads((ROOT / "fixtures/coaster/reference-manifest.json").read_text())
REFERENCE = ROOT / "fixtures/coaster/reference/calculations.py"
if hashlib.sha256(REFERENCE.read_bytes()).hexdigest() != PIN["python_calculations_sha256"]:
    raise ValueError("Frozen Python source hash mismatch")
spec = importlib.util.spec_from_file_location("coaster_frozen_calculations", REFERENCE)
engine = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = engine
spec.loader.exec_module(engine)


def encode(value):
    if isinstance(value, (date, Decimal)):
        return value.isoformat() if isinstance(value, date) else str(value)
    raise TypeError("Unexpected oracle output")


def evaluate(case):
    rows = [engine.DailyClose(date.fromisoformat(p["trade_date"]), p["close"]) for p in case["prices"]]
    snapshots = engine.calculate_history(rows, as_of=date.fromisoformat(case["as_of"]),
                                         history_is_complete=case.get("history_is_complete", False))
    levels = case.get("levels", engine.DEFAULT_THRESHOLDS)
    return {"id": case["id"], "snapshots": [asdict(s) for s in snapshots],
            "plans": [asdict(engine.calculate_plan(s, levels)) for s in snapshots]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", action="store_true")
    args = parser.parse_args()
    if args.catalog:
        path = ROOT / "fixtures/coaster/reference/instruments.py"
        if hashlib.sha256(path.read_bytes()).hexdigest() != PIN["python_instruments_sha256"]:
            raise ValueError("Frozen instrument source hash mismatch")
        catalog_spec = importlib.util.spec_from_file_location("coaster_frozen_instruments", path)
        catalog = importlib.util.module_from_spec(catalog_spec)
        sys.modules[catalog_spec.name] = catalog
        catalog_spec.loader.exec_module(catalog)
        request = json.load(sys.stdin)
        normalized = []
        for value in request["tickers"]:
            try:
                normalized.append(catalog.normalize_ticker(value))
            except ValueError:
                normalized.append(None)
        valid = []
        for values in request["instruments"]:
            try:
                valid.append(asdict(catalog.validate_instrument(catalog.Instrument(**values))))
            except (ValueError, TypeError, KeyError):
                valid.append(None)
        print(json.dumps({"instruments": [asdict(i) for i in catalog.INSTRUMENTS],
                          "popular": catalog.POPULAR_TICKERS, "default": catalog.DEFAULT_PRIMARY_INSTRUMENT,
                          "normalized": normalized, "validated": valid}, allow_nan=False))
        return
    if not args.catalog:
        request = json.load(sys.stdin)
        results = []
        for case in request["cases"]:
            try:
                results.append(evaluate(case))
            except (ValueError, TypeError, KeyError):
                results.append({"id": case["id"], "error": True})
        print(json.dumps(results, default=encode, allow_nan=False))
        return


if __name__ == "__main__":
    main()
