"""
KUVHURA Expanded Telemetry Regime & Trajectory Engine
Maintains backward compatibility with primary regime buckets while adding
granular sub-state tracking, rate-of-change momentum, and recovery detection.

This module expands the 3-state regime classifier into an auditable multi-tier 
diagnostic system without breaking existing dashboard consumers that rely on 
the canonical regime field.

Lineage Tag: [Conceptual / Analytical Bucket]
"""

from typing import Dict, Any, Optional, Tuple


def classify_regime_expanded(
    smoothed_score: Optional[float],
    volatility: Optional[float],
    previous_smoothed: Optional[float] = None,
) -> Dict[str, Any]:
    """
    Expands the 3-state regime classifier into an auditable multi-tier diagnostic
    while preserving backward compatibility with legacy 'regime' consumers.

    Args:
        smoothed_score: Current smoothed durability/stress score
        volatility: Current volatility or macro stress level (0-100 scale)
        previous_smoothed: Previous step's smoothed score for delta calculation

    Returns:
        Dict with regime (primary/legacy), granular_regime (expanded), trajectory,
        velocity_delta, and stress_severity_index
    
    Lineage Tag: [Conceptual / Analytical Bucket]
    """
    if smoothed_score is None:
        return {
            "regime": "Unclassified / Stale",
            "granular_regime": "Stale / Offline",
            "stress_severity_index": None,
            "trajectory": "Unknown",
            "velocity_delta": 0.0,
            "lineage": "Conceptual / Analytical Bucket",
        }

    score = float(smoothed_score)
    vol = float(volatility or 0.0)

    # -------------------------------------------------------------------------
    # 1. Compute Real-Time Trajectory Velocity (Delta)
    # -------------------------------------------------------------------------
    delta = round(score - previous_smoothed, 4) if previous_smoothed is not None else 0.0
    if delta > 1.5:
        trajectory = "Rapid Escalation"
    elif delta > 0.3:
        trajectory = "Creeping Friction"
    elif delta < -1.5:
        trajectory = "Rapid De-escalation / Cooling"
    elif delta < -0.3:
        trajectory = "Subtle Recovery"
    else:
        trajectory = "Equilibrium / Steady"

    # -------------------------------------------------------------------------
    # 2. Canonical Primary Regime (Backward-Compatible Contract)
    # -------------------------------------------------------------------------
    # Preserves your existing thresholds (>=70 or >=55 with vol>=12, and >=40 or vol>=6)
    if score >= 70.0 or (score >= 55.0 and vol >= 12.0):
        primary_regime = "Acute Stress"
    elif score >= 40.0 or vol >= 6.0:
        primary_regime = "Elevated Friction"
    else:
        primary_regime = "Contained"

    # -------------------------------------------------------------------------
    # 3. High-Resolution Granular Sub-States (The Expansion)
    # -------------------------------------------------------------------------
    if primary_regime == "Acute Stress":
        if vol >= 15.0:
            granular_regime = "Acute Crisis — High Variance Volatility"
        elif delta < -0.5:
            granular_regime = "Acute Stress — Post-Peak Stabilization"
        else:
            granular_regime = "Acute Stress — Compounding Structural Strain"

    elif primary_regime == "Elevated Friction":
        if delta < -0.8 and score < 50.0:
            granular_regime = "Friction Easing / Mean-Reversion"
        elif vol >= 10.0:
            granular_regime = "Choppy Contestation / Volatile Friction"
        elif score >= 55.0:
            granular_regime = "Pre-Crisis Boundary Zone"
        else:
            granular_regime = "Persistent Institutional Friction"

    else:  # primary_regime == "Contained"
        if delta > 1.0 or vol >= 4.0:
            granular_regime = "Minor Instability / Emerging Agitation"
        elif delta < -0.5 and score <= 20.0:
            granular_regime = "Deep Quiescent / Normalized Baseline"
        else:
            granular_regime = "Stable Contained"

    # -------------------------------------------------------------------------
    # 4. Normalized Severity Scale (0.0 to 1.0)
    # -------------------------------------------------------------------------
    # Combines absolute level (70%) and volatility dispersion (30%)
    severity_index = round(min(1.0, max(0.0, (score * 0.70 + vol * 2.5 * 0.30) / 100.0)), 3)

    return {
        "regime": primary_regime,                      # <-- Legacy readers read this untouched
        "granular_regime": granular_regime,            # <-- New real-time UI/subscribers read this
        "stress_severity_index": severity_index,       # <-- 0.0 (calm) to 1.0 (extreme)
        "trajectory": trajectory,                      # <-- Escalation / Recovery direction
        "velocity_delta": delta,                       # <-- Absolute rate of change
        "lineage": "Conceptual / Analytical Bucket",
    }


def update_stochastic_layer_expanded(
    cache: dict,
    stream_key: str,
    raw_val: Optional[float],
    alpha: float = 0.2,
    max_hist: int = 30
) -> Dict[str, Any]:
    """
    Expands telemetry_cache.json stochastic_streams with the high-resolution
    regime classification without breaking existing data fields.

    Args:
        cache: Telemetry cache dictionary (typically from telemetry_cache.json)
        stream_key: Identifier for this telemetry stream (e.g. 'civic_discourse_tension')
        raw_val: Latest raw telemetry value
        alpha: EMA smoothing factor (default 0.2 = 80% prev + 20% new)
        max_hist: Maximum history length to retain (default 30 days)

    Returns:
        Updated entry dict with expanded regime/trajectory fields
    """
    streams = cache.setdefault("stochastic_streams", {})
    entry = streams.get(stream_key, {
        "history": [],
        "smoothed_history": [],
        "lineage_smoothed": "Proxy / Estimate",
        "lineage_regime": "Conceptual / Analytical Bucket",
    })

    if raw_val is not None:
        hist = list(entry.get("history", []))
        hist.append(float(raw_val))
        hist = hist[-max_hist:]

        # Calculate smoothed series (exponential moving average)
        shist = list(entry.get("smoothed_history", []))
        prev_smoothed = shist[-1] if shist else None
        
        if prev_smoothed is None:
            new_smoothed = round(float(raw_val), 4)
        else:
            new_smoothed = round((alpha * float(raw_val)) + ((1.0 - alpha) * float(prev_smoothed)), 4)
            
        shist.append(new_smoothed)
        shist = shist[-max_hist:]

        # Calculate volatility (sample standard deviation of last 10 points)
        clean = hist[-10:]
        if len(clean) >= 2:
            mean_v = sum(clean) / len(clean)
            vol = round((sum((x - mean_v) ** 2 for x in clean) / (len(clean) - 1)) ** 0.5, 4)
        else:
            vol = 0.0

        # Execute expanded regime classification
        classification = classify_regime_expanded(
            smoothed_score=new_smoothed,
            volatility=vol,
            previous_smoothed=prev_smoothed,
        )

        # Merge updates cleanly (keeps raw, smoothed, regime; adds granular extensions)
        entry.update({
            "latest_raw": round(float(raw_val), 4),
            "history": hist,
            "smoothed_value": new_smoothed,
            "smoothed_history": shist,
            "volatility_std_10": vol,
            
            # --- Primary Legacy Field (Intact) ---
            "regime": classification["regime"],
            
            # --- Expanded Real-Time Fields ---
            "granular_regime": classification["granular_regime"],
            "trajectory": classification["trajectory"],
            "velocity_delta": classification["velocity_delta"],
            "stress_severity_index": classification["stress_severity_index"],
            
            "status": "online",
        })
    else:
        # Offline / Stale handling: preserve last known state but mark as offline
        last_s = entry.get("smoothed_value")
        last_v = entry.get("volatility_std_10")
        clf = classify_regime_expanded(last_s, last_v)
        entry.update({
            "status": "stale_or_offline",
            "regime": clf["regime"],
            "granular_regime": clf["granular_regime"],
            "trajectory": "Offline",
            "velocity_delta": 0.0,
        })

    streams[stream_key] = entry
    return entry


def analyze_regime_distribution(timeline_entries: list) -> Dict[str, Any]:
    """
    Analyzes a timeline of entries to report regime distribution and trends.
    
    Args:
        timeline_entries: List of dicts with 'granular_regime', 'trajectory' fields
        
    Returns:
        Dict with regime_counts, trajectory_counts, stability_index, avg_severity
    """
    if not timeline_entries:
        return {
            "regime_counts": {},
            "trajectory_counts": {},
            "stability_index": 0.0,
            "avg_severity": 0.0,
            "total_entries": 0
        }
    
    regime_counts = {}
    trajectory_counts = {}
    severity_sum = 0.0
    
    for entry in timeline_entries:
        regime = entry.get("granular_regime", "Unknown")
        trajectory = entry.get("trajectory", "Unknown")
        severity = entry.get("stress_severity_index", 0.0)
        
        regime_counts[regime] = regime_counts.get(regime, 0) + 1
        trajectory_counts[trajectory] = trajectory_counts.get(trajectory, 0) + 1
        severity_sum += float(severity) if isinstance(severity, (int, float)) else 0.0
    
    # Stability: how often is trajectory "Equilibrium" vs others
    equilibrium_count = trajectory_counts.get("Equilibrium / Steady", 0)
    stability_index = round(equilibrium_count / len(timeline_entries), 3) if timeline_entries else 0.0
    
    avg_severity = round(severity_sum / len(timeline_entries), 3) if timeline_entries else 0.0
    
    return {
        "regime_counts": regime_counts,
        "trajectory_counts": trajectory_counts,
        "stability_index": stability_index,
        "avg_severity": avg_severity,
        "total_entries": len(timeline_entries)
    }


if __name__ == '__main__':
    # Example usage and testing
    print("KUVHURA Regime Expansion Module")
    print("=" * 70)
    
    # Test case 1: Calm state
    result = classify_regime_expanded(smoothed_score=75.0, volatility=2.5, previous_smoothed=74.5)
    print("\n1. Calm State (Phi=75.0, vol=2.5, delta=+0.5):")
    print(f"   Regime: {result['regime']}")
    print(f"   Granular: {result['granular_regime']}")
    print(f"   Trajectory: {result['trajectory']}")
    print(f"   Severity: {result['stress_severity_index']}")
    
    # Test case 2: Crisis escalation
    result = classify_regime_expanded(smoothed_score=12.0, volatility=18.0, previous_smoothed=25.0)
    print("\n2. Crisis Escalation (Phi=12.0, vol=18.0, delta=-13.0):")
    print(f"   Regime: {result['regime']}")
    print(f"   Granular: {result['granular_regime']}")
    print(f"   Trajectory: {result['trajectory']}")
    print(f"   Severity: {result['stress_severity_index']}")
    
    # Test case 3: Recovery path
    result = classify_regime_expanded(smoothed_score=42.0, volatility=4.0, previous_smoothed=35.0)
    print("\n3. Recovery Path (Phi=42.0, vol=4.0, delta=+7.0):")
    print(f"   Regime: {result['regime']}")
    print(f"   Granular: {result['granular_regime']}")
    print(f"   Trajectory: {result['trajectory']}")
    print(f"   Severity: {result['stress_severity_index']}")
    
    print("\n" + "=" * 70)
    print("Module loaded successfully. Ready for integration with telemetry pipeline.")
