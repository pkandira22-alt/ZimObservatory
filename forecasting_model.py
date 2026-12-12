#!/usr/bin/env python3
"""Fetch public historical series and evaluate simple one-period-ahead forecasts.

Data sources:
- World Bank (GDP, Inflation): https://api.worldbank.org/v2
- ZIMSTAT (CPI/Inflation): https://zimstat.co.zw/
- ZIMSTAT NADA Microdata Catalog: https://nada.zimstat.co.zw/index.php/api/catalog
- ZIMSTAT Data Portal: https://share.zimstat.co.zw/
- Yahoo Finance (Gold futures): https://query1.finance.yahoo.com/
"""

import calendar
import datetime as dt
import json
import logging
import math
import urllib.error
import urllib.parse
import urllib.request

try:
    import xlrd
except ModuleNotFoundError:  # Optional dependency; required only for live ZIMSTAT .xls parsing
    class _MissingXLRD:
        class XLRDError(Exception):
            pass

        @staticmethod
        def open_workbook(*_args, **_kwargs):
            raise ValueError(
                "The optional 'xlrd' package is required to parse ZIMSTAT .xls workbooks."
            )

    xlrd = _MissingXLRD()


USER_AGENT = "KUVHURA-Observatory/1.0"
WORLD_BANK_BASE = "https://api.worldbank.org/v2"
YAHOO_CHART_URLS = (
    "https://query1.finance.yahoo.com/v8/finance/chart/GC%3DF",
    "https://query2.finance.yahoo.com/v8/finance/chart/GC%3DF",
)
ZIMSTAT_CPI_URL = (
    "https://www.zimstat.co.zw/wp-content/uploads/Macro/Prices/CPI/"
    "{year}/CPI_Weighted_{month:02d}_{year}.xls"
)
ZIMSTAT_NADA_API = "https://nada.zimstat.co.zw/index.php/api/catalog"
ZIMSTAT_DATA_PORTAL = "https://share.zimstat.co.zw/"
DATA_TIMEOUT_SECONDS = 30
ANNUAL_HOLDOUT = 10
MONTHLY_HOLDOUT = 24
ANNUAL_MIN_TRAIN = 15
MONTHLY_MIN_TRAIN = 60
INFLATION_MIN_TRAIN = 12
INFLATION_HOLDOUT = 6


def _request_json(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=DATA_TIMEOUT_SECONDS) as response:
        return json.load(response)


def _request_bytes(url):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=DATA_TIMEOUT_SECONDS) as response:
        return response.read()


def fetch_world_bank_series(indicator):
    query = urllib.parse.urlencode({"format": "json", "per_page": 1000})
    url = f"{WORLD_BANK_BASE}/country/ZW/indicator/{indicator}?{query}"
    payload = _request_json(url)
    if not isinstance(payload, list) or len(payload) < 2 or not isinstance(payload[1], list):
        raise ValueError(f"Unexpected World Bank response for {indicator}")

    observations = []
    for item in payload[1]:
        if item.get("value") is None:
            continue
        value = float(item["value"])
        if math.isfinite(value):
            observations.append((int(item["date"]), value))
    observations.sort(key=lambda item: item[0])
    if not observations:
        raise ValueError(f"World Bank returned no observations for {indicator}")
    return observations, payload[0].get("lastupdated")


WORLD_BANK_TELEMETRY_INDICATORS = {
    "GDP_Growth": "NY.GDP.MKTP.KD.ZG",
    "Inflation": "FP.CPI.TOTL.ZG",
    "Debt_GNI": "DT.DOD.DECT.GN.ZS",
}


def fetch_world_bank_telemetry():
    """Fetch latest World Bank macroeconomic telemetry for Zimbabwe (ZWE)."""
    try:
        telemetry = {}
        for name, code in WORLD_BANK_TELEMETRY_INDICATORS.items():
            observations, last_updated = fetch_world_bank_series(code)
            year, value = observations[-1]
            telemetry[name] = {
                "code": code,
                "year": year,
                "value": value,
                "lastUpdated": last_updated,
            }
        print("Successfully fetched World Bank telemetry:", telemetry)
        return telemetry
    except Exception as error:
        print("Error fetching World Bank data, using fallback baseline:", error)
        return None


def fetch_zimstat_nada_catalog(limit=20):
    """Fetch available datasets from ZIMSTAT NADA (Microdata) Catalog.
    
    Returns a list of recent datasets from the ZIMSTAT data portal including
    Labour Force Surveys, Agriculture Surveys, Poverty Surveys, and other
    macroeconomic and social indicators.
    """
    query = urllib.parse.urlencode({"ps": limit, "sk": 0})
    url = f"{ZIMSTAT_NADA_API}/search?{query}"
    payload = _request_json(url)
    if not isinstance(payload, dict) or not isinstance(payload.get("result"), dict):
        raise ValueError("Unexpected ZIMSTAT NADA catalog response")
    rows = payload["result"].get("rows")
    if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
        raise ValueError("Unexpected ZIMSTAT NADA catalog rows")

    return [
        {
            "id": row.get("id"),
            "idno": row.get("idno"),
            "title": row.get("title"),
            "year_start": row.get("year_start"),
            "year_end": row.get("year_end"),
            "total_views": row.get("total_views"),
            "total_downloads": row.get("total_downloads"),
            "created": row.get("created"),
            "changed": row.get("changed"),
        }
        for row in rows
    ]


def fetch_zimstat_monthly_inflation():
    current_month = dt.datetime.now(dt.timezone.utc).date().replace(day=1)
    latest_completed_month = current_month - dt.timedelta(days=1)
    workbook_data = None
    workbook_url = None

    for months_ago in range(12):
        year = latest_completed_month.year
        month = latest_completed_month.month - months_ago
        while month <= 0:
            year -= 1
            month += 12
        url = ZIMSTAT_CPI_URL.format(year=year, month=month)
        try:
            workbook_data = _request_bytes(url)
        except urllib.error.HTTPError as error:
            if error.code == 404:
                continue
            raise
        workbook_url = url
        break

    if workbook_data is None or workbook_url is None:
        raise ValueError("No recent monthly weighted CPI workbook is available from ZIMSTAT")

    try:
        sheet = xlrd.open_workbook(file_contents=workbook_data).sheet_by_name("CPI 1")
    except (xlrd.XLRDError, IndexError) as error:
        raise ValueError(f"Unexpected ZIMSTAT CPI workbook format: {error}") from error

    header_row = next(
        (
            row
            for row in range(min(sheet.nrows, 10))
            if any(str(sheet.cell_value(row, col)).strip() == "All Items" for col in range(sheet.ncols))
        ),
        None,
    )
    if header_row is None:
        raise ValueError("ZIMSTAT CPI workbook is missing its All Items column")

    header_cells = [str(sheet.cell_value(header_row, col)).strip().lower() for col in range(sheet.ncols)]
    if "all items" not in header_cells:
        raise ValueError("ZIMSTAT CPI workbook is missing its All Items column")
    try:
        monthly_rate_col = next(
            index for index, value in enumerate(header_cells)
            if "inflation rate" in value and "monthly" in value
        )
    except StopIteration as error:
        raise ValueError("ZIMSTAT CPI workbook is missing the monthly All Items inflation rate") from error

    month_names = {
        month_name.lower(): month
        for month in range(1, 13)
        for month_name in (calendar.month_name[month], calendar.month_abbr[month])
    }
    observations = []
    current_year = None
    for row in range(header_row + 1, sheet.nrows):
        year_cell = sheet.cell_value(row, 0)
        if isinstance(year_cell, (int, float)) and 1900 <= year_cell <= 2200:
            current_year = int(year_cell)
        month_cell = str(sheet.cell_value(row, 1)).strip()
        month_number = month_names.get(month_cell.lower())
        rate = sheet.cell_value(row, monthly_rate_col)
        if current_year is None or month_number is None:
            continue
        if not isinstance(rate, (int, float)) or not math.isfinite(rate):
            continue
        observations.append((f"{current_year:04d}-{month_number:02d}", float(rate)))

    if not observations:
        raise ValueError("ZIMSTAT CPI workbook contains no dated monthly inflation observations")
    return observations, workbook_url


def fetch_gold_monthly_series():
    query = urllib.parse.urlencode({"range": "10y", "interval": "1mo"})
    errors = []
    for chart_url in YAHOO_CHART_URLS:
        try:
            payload = _request_json(f"{chart_url}?{query}")
            chart = payload.get("chart", {})
            if chart.get("error"):
                raise ValueError(f"Yahoo Finance returned an error: {chart['error']}")
            results = chart.get("result") or []
            if not results:
                raise ValueError("Yahoo Finance returned no gold futures data")

            result = results[0]
            timestamps = result.get("timestamp") or []
            quote_series = result.get("indicators", {}).get("quote") or [{}]
            quotes = quote_series[0] if quote_series else {}
            closes = quotes.get("close") or []
            observations = []
            for timestamp, value in zip(timestamps, closes):
                if value is not None and math.isfinite(float(value)):
                    month = dt.datetime.fromtimestamp(timestamp, dt.timezone.utc).strftime("%Y-%m")
                    observations.append((month, float(value)))
            if not observations:
                raise ValueError("Yahoo Finance returned no valid monthly gold prices")
            return observations
        except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as error:
            errors.append(f"{urllib.parse.urlparse(chart_url).netloc}: {error}")
    raise ValueError("Gold futures data unavailable from Yahoo Finance chart hosts: " + "; ".join(errors))


def fetch_gold_spot_quote():
    payload = _request_json("https://api.gold-api.com/price/XAU")
    price = float(payload["price"])
    updated_at = dt.datetime.fromisoformat(payload["updatedAt"].replace("Z", "+00:00"))
    if not math.isfinite(price):
        raise ValueError("Gold spot quote is not a finite number")
    return {
        "price": price,
        "updatedAt": updated_at.isoformat(timespec="seconds"),
    }


def _signed_log1p(value):
    return math.copysign(math.log1p(abs(value)), value)


def _signed_expm1(value):
    clamped = max(-22.0, min(22.0, value))
    return math.copysign(math.expm1(abs(clamped)), clamped)


def _predict(history, method, horizon=1):
    if method == "last_value":
        return history[-1]
    if method == "mean_5":
        return sum(history[-5:]) / min(5, len(history))
    if method == "drift_5":
        width = min(5, len(history) - 1)
        if width < 1:
            return history[-1]
        annual_change = (history[-1] - history[-1 - width]) / width
        return history[-1] + annual_change * horizon
    if method == "seasonal_12":
        return history[-13] if len(history) >= 13 else history[-1]
    if method == "drift_12":
        if len(history) < 13:
            return history[-1]
        return history[-1] + (history[-1] - history[-13]) * (horizon / 12)
    if method == "damped_holt":
        if len(history) < 3:
            return history[-1]
        alpha, beta, phi = 0.45, 0.15, 0.80
        level = history[0]
        trend = history[1] - history[0]
        for value in history[1:]:
            prev_level, prev_trend = level, trend
            level = alpha * value + (1 - alpha) * (prev_level + phi * prev_trend)
            trend = beta * (level - prev_level) + (1 - beta) * phi * prev_trend
        damping_sum = sum(phi ** step for step in range(1, horizon + 1))
        return level + damping_sum * trend
    if method == "ar1_ridge":
        n = len(history)
        if n < horizon + 5:
            return history[-1]
        xs = history[:-horizon]
        ys = history[horizon:]
        x_mean = sum(xs) / len(xs)
        y_mean = sum(ys) / len(ys)
        sxx = sum((x - x_mean) ** 2 for x in xs) + 4.0
        sxy = sum((x - x_mean) * (y - y_mean) for x, y in zip(xs, ys))
        slope = sxy / sxx if sxx > 1e-12 else 0.0
        return y_mean + slope * (history[-1] - x_mean)
    if method == "huber_ewma":
        if len(history) < 4:
            return history[-1]
        diffs = sorted(abs(history[i] - history[i - 1]) for i in range(1, len(history)))
        delta = max(diffs[len(diffs) // 2] * 1.5, 1e-3)
        level = history[0]
        for value in history[1:]:
            err = value - level
            clipped = max(-delta, min(delta, err))
            level += 0.35 * clipped
        return level
    if method == "winsor_log_ar1":
        n = len(history)
        if n < horizon + 6:
            return history[-1]
        logs = [_signed_log1p(v) for v in history]
        sorted_logs = sorted(logs)
        cap_hi = sorted_logs[int(len(sorted_logs) * 0.90)]
        cap_lo = sorted_logs[int(len(sorted_logs) * 0.10)]
        winsor = [max(cap_lo, min(cap_hi, v)) for v in logs]
        xs = winsor[:-horizon]
        ys = winsor[horizon:]
        x_mean = sum(xs) / len(xs)
        y_mean = sum(ys) / len(ys)
        sxx = sum((x - x_mean) ** 2 for x in xs) + 3.0
        sxy = sum((x - x_mean) * (y - y_mean) for x, y in zip(xs, ys))
        slope = max(0.0, min(0.92, sxy / sxx if sxx > 1e-12 else 0.0))
        pred_log = y_mean + slope * (winsor[-1] - x_mean)
        return _signed_expm1(pred_log)
    raise ValueError(f"Unknown forecast method: {method}")


def _mae(pairs):
    if not pairs:
        return None
    return sum(abs(prediction - actual) for prediction, actual in pairs) / len(pairs)


def _log_mae(pairs):
    if not pairs:
        return None
    return sum(abs(_signed_log1p(prediction) - _signed_log1p(actual)) for prediction, actual in pairs) / len(pairs)


def _rolling_backtest(values, methods, horizon, min_train, holdout_count, selection_metric="mae"):
    eligible_origins = list(range(min_train - 1, len(values) - horizon))
    test_count = min(holdout_count, max(0, len(eligible_origins) // 2))
    test_origins = eligible_origins[-test_count:] if test_count else []
    validation_origins = eligible_origins[:-test_count] if test_count else []
    if len(validation_origins) < 3 or len(test_origins) < 3:
        return {
            "status": "insufficient_history",
            "reason": "Not enough rolling-origin observations for separate model selection and holdout testing.",
            "validationForecasts": len(validation_origins),
            "holdoutForecasts": len(test_origins),
        }

    validation_errors = {}
    validation_selection = {}
    for method in methods:
        pairs = [
            (_predict(values[:origin + 1], method, horizon), values[origin + horizon])
            for origin in validation_origins
        ]
        validation_errors[method] = _mae(pairs)
        validation_selection[method] = _log_mae(pairs) if selection_metric == "log_mae" else validation_errors[method]
    selected_method = min(validation_selection, key=validation_selection.get)

    holdout = {}
    for method in methods:
        pairs = [
            (_predict(values[:origin + 1], method, horizon), values[origin + horizon])
            for origin in test_origins
        ]
        holdout[method] = {
            "mae": _mae(pairs),
            "logMae": _log_mae(pairs),
            "forecasts": len(pairs),
            "start": test_origins[0],
            "end": test_origins[-1],
        }

    naive_mae = holdout["last_value"]["mae"]
    selected_mae = holdout[selected_method]["mae"]
    skill = 0.0 if naive_mae == 0 else 1 - selected_mae / naive_mae
    beats_naive = selected_method != "last_value" and selected_mae < naive_mae
    return {
        "status": "skill_over_naive" if beats_naive else "no_skill_over_naive",
        "selectionMetric": selection_metric,
        "selectedMethod": selected_method,
        "validationMAE": validation_errors[selected_method],
        "holdoutMAE": selected_mae,
        "naiveHoldoutMAE": naive_mae,
        "skillVsNaive": skill,
        "beatsNaive": beats_naive,
        "validationForecasts": len(validation_origins),
        "holdoutForecasts": len(test_origins),
        "holdoutMethodMetrics": holdout,
        "holdoutOriginsOverlap": horizon > 1,
    }


def _unavailable_target(target, reason):
    return {"id": target, "status": "unavailable", "reason": reason}


def _forecast_annual_target(target_id, indicator, label, unit, now_year):
    values, source_updated = fetch_world_bank_series(indicator)
    years, observations = zip(*values)
    backtest = _rolling_backtest(
        list(observations),
        ("last_value", "mean_5", "drift_5", "damped_holt", "ar1_ridge"),
        horizon=1,
        min_train=ANNUAL_MIN_TRAIN,
        holdout_count=ANNUAL_HOLDOUT,
    )
    target = {
        "id": target_id,
        "label": label,
        "unit": unit,
        "source": f"World Bank indicator {indicator}",
        "sourceUrl": f"{WORLD_BANK_BASE}/country/ZW/indicator/{indicator}?format=json",
        "sourceUpdatedAt": source_updated,
        "observedThrough": years[-1],
        "backtest": backtest,
    }

    if target_id == "inflation" and now_year - years[-1] > 1:
        target.update({
            "status": "stale_data",
            "reason": (
                f"The latest World Bank inflation observation is {years[-1]}; "
                "it is too stale for a current forecast."
            ),
        })
        return target

    if len(observations) < ANNUAL_MIN_TRAIN + 6:
        target.update({
            "status": "insufficient_history",
            "reason": "Not enough dated observations for a separate rolling-origin holdout.",
        })
        return target

    skill_passed = (
        backtest.get("status") == "skill_over_naive"
        and backtest.get("holdoutForecasts", 0) >= 5
    )
    forecast_method = backtest.get("selectedMethod", "last_value") if skill_passed else "last_value"
    target.update({
        "status": "validated_candidate" if skill_passed else "baseline_only",
        "forecast": {
            "period": years[-1] + 1,
            "value": _predict(list(observations), forecast_method),
            "method": forecast_method if skill_passed else "last-observation baseline",
        },
        "reason": None if skill_passed else (
            "No tested candidate reliably outperformed the last-observation benchmark "
            "on the held-out years; this value is a reference baseline, not a validated "
            "predictive model."
        ),
    })
    return target


def _forecast_inflation_target(now):
    observations, source_url = fetch_zimstat_monthly_inflation()
    dates, values = zip(*observations)
    backtest = _rolling_backtest(
        list(values),
        ("last_value", "mean_5", "drift_5", "damped_holt", "ar1_ridge", "huber_ewma", "winsor_log_ar1"),
        horizon=1,
        min_train=INFLATION_MIN_TRAIN,
        holdout_count=INFLATION_HOLDOUT,
    )
    observed_through = dt.datetime.strptime(dates[-1], "%Y-%m").date()
    target_month = observed_through.replace(day=1) + dt.timedelta(days=32)
    target_month = target_month.replace(day=1)
    if (now.date().replace(day=1) - observed_through.replace(day=1)).days > 62:
        return {
            "id": "inflation",
            "label": "Zimbabwe weighted CPI monthly inflation",
            "unit": "% monthly",
            "source": "Zimbabwe National Statistics Agency (ZIMSTAT), weighted CPI",
            "sourceUrl": source_url,
            "observedThrough": dates[-1],
            "backtest": backtest,
            "status": "stale_data",
            "reason": f"The latest ZIMSTAT monthly inflation observation is {dates[-1]}; it is too stale for a current forecast.",
        }

    skill_passed = (
        backtest.get("status") == "skill_over_naive"
        and backtest.get("holdoutForecasts", 0) >= 5
    )
    forecast_method = backtest.get("selectedMethod", "last_value") if skill_passed else "last_value"
    return {
        "id": "inflation",
        "label": "Zimbabwe weighted CPI monthly inflation",
        "unit": "% monthly",
        "source": "Zimbabwe National Statistics Agency (ZIMSTAT), weighted CPI",
        "sourceUrl": source_url,
        "observedThrough": dates[-1],
        "backtest": backtest,
        "status": "validated_candidate" if skill_passed else "baseline_only",
        "forecast": {
            "period": target_month.strftime("%Y-%m"),
            "value": _predict(list(values), forecast_method),
            "method": forecast_method if skill_passed else "last-observation baseline",
        },
        "reason": None if skill_passed else (
            "No tested candidate reliably outperformed the last-observation benchmark "
            "on the held-out months; this value is a reference baseline, not a validated "
            "predictive model."
        ),
    }


def _forecast_gold_target():
    try:
        observations = fetch_gold_monthly_series()
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as historical_error:
        try:
            quote = fetch_gold_spot_quote()
        except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as quote_error:
            raise ValueError(
                f"Historical futures data unavailable ({historical_error}); "
                f"live spot quote unavailable ({quote_error})"
            ) from quote_error
        return {
            "id": "gold",
            "label": "Gold spot price (live quote)",
            "unit": "USD per troy ounce",
            "source": "Gold API live spot quote",
            "sourceUrl": "https://gold-api.com/assets/gold",
            "observedThrough": quote["updatedAt"],
            "latestObservation": {
                "period": quote["updatedAt"],
                "value": quote["price"],
            },
            "status": "insufficient_history",
            "reason": (
                f"Yahoo Finance historical data is unavailable ({historical_error}). "
                "A current spot quote is shown, but no historical series is available "
                "to backtest or produce a forecast."
            ),
        }

    dates, values = zip(*observations)
    backtest = _rolling_backtest(
        list(values),
        ("last_value", "seasonal_12", "drift_12"),
        horizon=12,
        min_train=MONTHLY_MIN_TRAIN,
        holdout_count=MONTHLY_HOLDOUT,
    )
    last_month = dt.datetime.strptime(dates[-1], "%Y-%m").date()
    target_month = last_month.replace(year=last_month.year + 1, day=1)
    selected_method = backtest.get("selectedMethod", "last_value")
    skill_passed = (
        backtest.get("status") == "skill_over_naive"
        and backtest.get("holdoutForecasts", 0) >= 10
    )
    provisional = skill_passed and backtest.get("holdoutOriginsOverlap", False)
    forecast_method = selected_method if skill_passed else "last_value"
    target = {
        "id": "gold",
        "label": "Gold futures price (GC=F)",
        "unit": "USD per troy ounce",
        "source": "Yahoo Finance monthly gold futures closes",
        "sourceUrl": "https://finance.yahoo.com/quote/GC%3DF/",
        "observedThrough": dates[-1],
        "backtest": backtest,
        "status": (
            "provisional_candidate" if provisional
            else "validated_candidate" if skill_passed
            else "baseline_only"
        ),
        "forecast": {
            "period": target_month.strftime("%Y-%m"),
            "value": _predict(list(values), forecast_method, horizon=12),
            "method": forecast_method,
        },
    }
    if provisional:
        target["reason"] = (
            "The drift candidate improved holdout MAE over persistence, but the "
            "12-month-ahead test origins overlap. Treat this as provisional, not "
            "independently validated."
        )
    elif not skill_passed:
        target["reason"] = (
            "The selected one-year-ahead candidate did not beat the naive benchmark "
            "on the held-out window. The displayed value is a reference baseline, "
            "not a validated predictive model."
        )
    return target


def build_forecast_report():
    now = dt.datetime.now(dt.timezone.utc)
    targets = []

    try:
        targets.append(_forecast_annual_target(
            "gdp", "NY.GDP.MKTP.KD.ZG", "Zimbabwe GDP growth", "% annual", now.year
        ))
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as error:
        targets.append(_unavailable_target("gdp", f"Could not load historical data: {error}"))

    try:
        targets.append(_forecast_inflation_target(now))
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as error:
        targets.append(_unavailable_target("inflation", f"Could not load historical data: {error}"))

    try:
        targets.append(_forecast_gold_target())
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as error:
        targets.append(_unavailable_target("gold", f"Could not load historical data: {error}"))

    targets.extend([
        _unavailable_target(
            "protests",
            "No permissioned, dated Zimbabwe protest-event dataset is configured; media mentions are not event counts.",
        ),
        _unavailable_target(
            "phi",
            "Φ is a dashboard formula with unobserved, mostly fixed inputs; there is no historical outcome series to forecast or validate.",
        ),
        {
            "id": "other",
            "status": "not_requested",
            "reason": "No custom target was specified.",
        },
    ])
    
    catalog = {
        "source": ZIMSTAT_DATA_PORTAL,
        "nada_api": ZIMSTAT_NADA_API,
        "description": "Recent datasets from Zimbabwe National Statistics Agency (ZIMSTAT) NADA Microdata Catalog",
    }
    try:
        catalog["datasets"] = fetch_zimstat_nada_catalog(limit=15)
        catalog["status"] = "available"
    except (urllib.error.URLError, TimeoutError, OSError, ValueError) as error:
        logging.warning("Could not load ZIMSTAT datasets: %s", error)
        catalog.update(status="unavailable", error=str(error), datasets=[])

    return {
        "type": "forecast_report",
        "generatedAt": now.isoformat(timespec="seconds"),
        "horizon": "one annual observation for macro series; 12 months for gold",
        "methodology": (
            "Rolling-origin backtests select candidates on earlier validation origins "
            "and score them on later holdouts against last-observation persistence. "
            "Inflation uses ZIMSTAT's monthly weighted CPI series; GDP uses World Bank "
            "annual growth. Overlapping gold horizons are not independent. A baseline "
            "forecast is not described as validated skill."
        ),
        "targets": targets,
        "zimstatDataCatalog": catalog,
    }


if __name__ == "__main__":
    print(json.dumps(build_forecast_report(), indent=2, allow_nan=False))
