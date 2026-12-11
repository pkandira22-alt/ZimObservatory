from __future__ import annotations

from dataclasses import dataclass, field
from typing import Iterable, Literal, Sequence

import numpy as np
import pandas as pd


EstimatorKind = Literal["staggered_did", "event_study", "sdid"]


@dataclass(frozen=True)
class DataReadinessConfig:
    """Settings for period alignment, survey gates, and readiness audits."""

    unit_col: str = "sector_id"
    date_col: str = "obs_date"
    period_col: str = "period"
    onset_period: int = 202607
    anticipation_months: int = 2
    min_survey_n: int = 5
    survey_count_col: str = "survey_n"
    survey_gated_cols: tuple[str, ...] = ()
    composite_ratio_cols: tuple[str, ...] = ("phi", "phi_adj", "yp_yield")
    d1_blind_spot_cols: tuple[str, ...] = (
        "devolution_transfer_ratio",
        "oag_audit_compliance_share",
    )


@dataclass(frozen=True)
class CausalRelationship:
    """A directed treatment-to-outcome edge with edge-specific DAG roles."""

    edge_id: str
    treatment_col: str
    outcome_col: str
    estimator: EstimatorKind = "staggered_did"
    cohort_col: str = "first_treat_period"
    post_col: str = "post_shock"
    confounders: tuple[str, ...] = ()
    mediators: tuple[str, ...] = ()
    colliders_or_gates: tuple[str, ...] = ()
    post_periods: tuple[int, ...] = ()
    notes: str = ""


def _period_value(value: object) -> float:
    if pd.isna(value):
        return np.nan

    if isinstance(value, (int, float, np.integer, np.floating)) and not isinstance(
        value, (bool, np.bool_)
    ):
        numeric = float(value)
        if not np.isfinite(numeric) or not numeric.is_integer():
            return np.nan
        text = str(int(numeric))
        if len(text) != 6:
            return np.nan
        year, month = int(text[:4]), int(text[4:])
        return float(year * 100 + month) if year > 0 and 1 <= month <= 12 else np.nan

    text = str(value).strip()
    if text.isdigit() and len(text) == 6:
        year, month = int(text[:4]), int(text[4:])
        return float(year * 100 + month) if year > 0 and 1 <= month <= 12 else np.nan
    if len(text) == 7 and text[4] == "-" and text[:4].isdigit() and text[5:].isdigit():
        year, month = int(text[:4]), int(text[5:])
        return float(year * 100 + month) if year > 0 and 1 <= month <= 12 else np.nan

    parsed = pd.to_datetime(text, errors="coerce")
    if pd.isna(parsed):
        return np.nan
    return float(parsed.year * 100 + parsed.month)


def _to_yyyymm(series: pd.Series) -> pd.Series:
    """Convert date-like values to YYYYMM, preserving null and invalid values."""
    return pd.Series(
        (_period_value(value) for value in series),
        index=series.index,
        dtype="float64",
    )


def _month_sequence(periods: pd.Series) -> pd.Series:
    valid = periods.notna()
    years = np.floor(periods.where(valid) / 100.0)
    months = periods.where(valid) - years * 100.0
    return (years * 12.0 + months - 1.0).where(valid)


def prepare_and_audit_step1(
    df: pd.DataFrame, cfg: DataReadinessConfig
) -> tuple[pd.DataFrame, dict[str, object]]:
    """Align periods and apply readiness gates without imputing source values."""
    if cfg.anticipation_months < 0:
        raise ValueError("anticipation_months must be non-negative.")
    if cfg.min_survey_n < 0:
        raise ValueError("min_survey_n must be non-negative.")
    onset = _period_value(cfg.onset_period)
    if pd.isna(onset):
        raise ValueError(f"Invalid onset_period {cfg.onset_period!r}; expected YYYYMM.")

    work = df.copy()
    if cfg.date_col in work.columns:
        work[cfg.period_col] = _to_yyyymm(work[cfg.date_col])
    elif cfg.period_col in work.columns:
        work[cfg.period_col] = _to_yyyymm(work[cfg.period_col])
    else:
        raise KeyError(
            f"Neither '{cfg.date_col}' nor '{cfg.period_col}' found in DataFrame."
        )

    periods = work[cfg.period_col]
    month_seq = _month_sequence(periods)
    onset_seq = float(_month_sequence(pd.Series([onset])).iloc[0])
    anticipation_start = onset_seq - cfg.anticipation_months

    work["month_seq"] = month_seq
    work["post_shock"] = (
        (month_seq >= onset_seq).astype("float64").where(periods.notna())
    )
    work["pre_window_ant"] = (
        ((month_seq >= anticipation_start) & (month_seq < onset_seq))
        .astype("float64")
        .where(periods.notna())
    )

    gated_applied: dict[str, int] = {}
    if cfg.survey_gated_cols:
        existing_cols = [col for col in cfg.survey_gated_cols if col in work.columns]
        if cfg.survey_count_col in work.columns:
            counts = pd.to_numeric(work[cfg.survey_count_col], errors="coerce")
            low_n = counts.isna() | (counts < cfg.min_survey_n)
            for col in existing_cols:
                gated_applied[col] = int((low_n & work[col].notna()).sum())
                work.loc[low_n, col] = np.nan
        else:
            for col in existing_cols:
                gated_applied[col] = int(work[col].notna().sum())
                work[col] = np.nan

    work[cfg.period_col] = work[cfg.period_col].astype("Int64")
    null_rates = {
        col: round(float(work[col].isna().mean()), 4)
        for col in cfg.d1_blind_spot_cols
        if col in work.columns
    }
    report: dict[str, object] = {
        "rows_total": int(len(work)),
        "units_count": (
            int(work[cfg.unit_col].nunique(dropna=True))
            if cfg.unit_col in work.columns
            else 0
        ),
        "aligned_periods_yyyymm": sorted(
            int(period) for period in work[cfg.period_col].dropna().unique()
        ),
        "unaligned_or_null_periods": int(work[cfg.period_col].isna().sum()),
        "onset_period_yyyymm": int(onset),
        "d1_blind_spot_null_rates": null_rates,
        "d1_missing_cols": [
            col for col in cfg.d1_blind_spot_cols if col not in work.columns
        ],
        "survey_gate_min_n": cfg.min_survey_n,
        "survey_rows_gated_to_nan": gated_applied,
        "composite_ratios_flagged_do_not_treat_as_single_cause": [
            col for col in cfg.composite_ratio_cols if col in work.columns
        ],
    }
    return work, report


@dataclass
class KuvhuraCausalEngine:
    """Register causal edges and estimate their event-study and DiD models."""

    unit_col: str = "sector_id"
    time_col: str = "period"
    cluster_col: str = "sector_id"
    default_post_periods: tuple[int, ...] = ()
    relationships: dict[str, CausalRelationship] = field(default_factory=dict)

    def register(self, rel: CausalRelationship) -> "KuvhuraCausalEngine":
        if rel.edge_id in self.relationships:
            raise ValueError(f"Duplicate edge_id '{rel.edge_id}'.")
        if rel.estimator not in ("staggered_did", "event_study", "sdid"):
            raise ValueError(
                f"[{rel.edge_id}] Unsupported estimator {rel.estimator!r}."
            )

        confounders = set(rel.confounders)
        mediators = set(rel.mediators)
        colliders = set(rel.colliders_or_gates)
        overlap_cm = confounders & mediators
        overlap_cg = (confounders | mediators) & colliders
        if overlap_cm or overlap_cg:
            raise ValueError(
                f"[{rel.edge_id}] Invalid DAG roles: confounder/mediator "
                f"overlap={overlap_cm}, collider/gate overlap={overlap_cg}"
            )
        self.relationships[rel.edge_id] = rel
        return self

    def register_many(
        self, rels: Iterable[CausalRelationship]
    ) -> "KuvhuraCausalEngine":
        for rel in rels:
            self.register(rel)
        return self

    def registry_table(self) -> pd.DataFrame:
        return pd.DataFrame(
            [
                {
                    "edge_id": rel.edge_id,
                    "treatment": rel.treatment_col,
                    "outcome": rel.outcome_col,
                    "estimator": rel.estimator,
                    "n_confounders": len(rel.confounders),
                    "excluded_mediators": ", ".join(rel.mediators) or "none",
                    "excluded_colliders_gates": (
                        ", ".join(rel.colliders_or_gates) or "none"
                    ),
                }
                for rel in self.relationships.values()
            ]
        )

    def audit_panel(self, df: pd.DataFrame) -> dict[str, object]:
        """Summarize required columns, missingness, balance, and proxy outcomes."""
        referenced = {self.unit_col, self.time_col, self.cluster_col}
        for rel in self.relationships.values():
            referenced.update(
                [
                    rel.treatment_col,
                    rel.outcome_col,
                    rel.cohort_col,
                    rel.post_col,
                    *rel.confounders,
                ]
            )

        present = sorted(col for col in referenced if col in df.columns)
        missing = sorted(referenced - set(present))
        if self.unit_col in df.columns and self.time_col in df.columns:
            keys = df[[self.unit_col, self.time_col]]
            n_units = df[self.unit_col].nunique()
            n_periods = df[self.time_col].nunique()
            is_balanced = bool(
                n_units > 0
                and n_periods > 0
                and keys.notna().all().all()
                and not keys.duplicated().any()
                and len(df) == n_units * n_periods
            )
        else:
            is_balanced = False

        return {
            "n_edges": len(self.relationships),
            "n_rows": int(len(df)),
            "n_units": (
                int(df[self.unit_col].nunique()) if self.unit_col in df.columns else 0
            ),
            "n_periods": (
                int(df[self.time_col].nunique()) if self.time_col in df.columns else 0
            ),
            "is_balanced_panel": bool(is_balanced),
            "missing_required_cols": missing,
            "null_share_by_col": (
                df[present].isna().mean().round(4).to_dict() if present else {}
            ),
            "estimated_proxy_cols": sorted(
                col
                for col in df.columns
                if col.endswith(("_est", "_proxy", "_score"))
            ),
        }

    def estimate_edge(
        self,
        df: pd.DataFrame,
        rel: CausalRelationship,
        rel_leads: Sequence[int] = (-4, -3, -2),
        rel_lags: Sequence[int] = (0, 1, 2, 3),
        baseline_rel: int = -1,
        placebo_shift_periods: int = 3,
        m_grid: Sequence[float] = (0.0, 0.5, 1.0, 1.5, 2.0),
    ) -> dict[str, object]:
        if placebo_shift_periods < 1:
            raise ValueError("placebo_shift_periods must be at least 1.")
        base_cols = list(
            dict.fromkeys(
                [
                    self.unit_col,
                    self.time_col,
                    rel.treatment_col,
                    rel.outcome_col,
                    rel.cohort_col,
                    rel.post_col,
                    *rel.confounders,
                    self.cluster_col,
                ]
            )
        )
        missing_cols = [col for col in base_cols if col not in df.columns]
        if missing_cols:
            raise KeyError(f"[{rel.edge_id}] Missing columns in panel: {missing_cols}")

        work = df.copy()
        work["_period_yyyymm"] = _to_yyyymm(work[self.time_col])
        work["_time_seq"] = _month_sequence(work["_period_yyyymm"])
        work["_cohort_yyyymm"] = _to_yyyymm(work[rel.cohort_col])
        raw_cohort = pd.to_numeric(work[rel.cohort_col], errors="coerce")
        work.loc[raw_cohort == 0, "_cohort_yyyymm"] = 0.0
        invalid_cohort_values = (
            work[rel.cohort_col].notna()
            & work["_cohort_yyyymm"].isna()
            & raw_cohort.ne(0)
        )
        if invalid_cohort_values.any():
            raise ValueError(
                f"[{rel.edge_id}] Cohorts must be valid YYYYMM values, 0, or null."
            )
        raw_treatment = pd.to_numeric(work[rel.treatment_col], errors="coerce")
        invalid_treated_cohorts = (raw_treatment > 0) & (
            work["_cohort_yyyymm"].isna() | (work["_cohort_yyyymm"] <= 0)
        )
        if invalid_treated_cohorts.any():
            raise ValueError(
                f"[{rel.edge_id}] Treated rows must have a valid YYYYMM cohort."
            )
        work["_cohort_seq"] = _month_sequence(
            work["_cohort_yyyymm"].where(work["_cohort_yyyymm"] > 0)
        )
        work["rel_time"] = work["_time_seq"] - work["_cohort_seq"]
        work[self.time_col] = work["_period_yyyymm"].astype("Int64")

        event_cols: list[str] = []
        for event_time in dict.fromkeys([*rel_leads, *rel_lags]):
            if event_time == baseline_rel:
                continue
            col_name = f"rel_k_{event_time}".replace("-", "m")
            work[col_name] = (work["rel_time"] == event_time).astype(float)
            event_cols.append(col_name)
        if not event_cols:
            raise ValueError(f"[{rel.edge_id}] No event-study periods to estimate.")

        es_cols = list(
            dict.fromkeys(
                [
                    self.unit_col,
                    self.time_col,
                    rel.outcome_col,
                    *event_cols,
                    *rel.confounders,
                    self.cluster_col,
                ]
            )
        )
        clean_es = work.dropna(subset=es_cols).copy()
        if clean_es.empty:
            raise ValueError(f"[{rel.edge_id}] No complete rows for event-study model.")
        if clean_es.duplicated([self.unit_col, self.time_col]).any():
            raise ValueError(
                f"[{rel.edge_id}] Panel has duplicate unit/time observations."
            )
        panel_es = clean_es.set_index([self.unit_col, self.time_col])

        from linearmodels.panel import PanelOLS

        regressors = list(dict.fromkeys([*event_cols, *rel.confounders]))
        model = PanelOLS(
            panel_es[rel.outcome_col],
            panel_es[regressors],
            entity_effects=True,
            time_effects=True,
            drop_absorbed=True,
        )
        if self.cluster_col == self.unit_col:
            es_res = model.fit(cov_type="clustered", cluster_entity=True)
        else:
            es_res = model.fit(
                cov_type="clustered",
                clusters=panel_es[[self.cluster_col]],
            )

        estimated_event_cols = [col for col in event_cols if col in es_res.params.index]
        if not estimated_event_cols:
            raise ValueError(
                f"[{rel.edge_id}] All event-study terms were absorbed or unestimable."
            )
        lead_cols = [
            f"rel_k_{event_time}".replace("-", "m")
            for event_time in rel_leads
            if event_time != baseline_rel
            and f"rel_k_{event_time}".replace("-", "m") in es_res.params.index
        ]
        pretrend_wald = None
        if lead_cols:
            wald = es_res.wald_test(
                formula=f"{' = 0, '.join(lead_cols)} = 0"
            )
            pretrend_wald = {
                "lead_terms": lead_cols,
                "stat": float(np.asarray(wald.stat).item()),
                "pval": float(np.asarray(wald.pval).item()),
            }

        warnings: list[str] = []
        cs_event = None
        cs_event_study = None
        if rel.estimator == "staggered_did":
            try:
                from diff_diff import CallawaySantAnna
            except ImportError:
                warnings.append(
                    "Callaway-Sant'Anna and HonestDiD unavailable; install diff-diff."
                )
            else:
                cs_df = clean_es.dropna(subset=["_cohort_yyyymm"]).copy()
                cs_df["_cs_time"] = cs_df["_time_seq"].astype(int)
                cs_df["_cs_first_treat"] = (
                    cs_df["_cohort_seq"]
                    .where(cs_df["_cohort_yyyymm"] > 0, 0)
                    .astype(int)
                )
                cs_fit = CallawaySantAnna(
                    estimation_method="dr" if rel.confounders else "reg",
                    base_period="universal",
                ).fit(
                    cs_df,
                    outcome=rel.outcome_col,
                    time="_cs_time",
                    unit=self.unit_col,
                    first_treat="_cs_first_treat",
                    covariates=list(rel.confounders) or None,
                )
                cs_event_study = cs_fit.aggregate("event_study")
                cs_event = cs_event_study

        post_list = sorted(
            set(rel.post_periods or self.default_post_periods)
        )
        if not post_list and rel.estimator == "sdid":
            post_flags = pd.to_numeric(work[rel.post_col], errors="coerce")
            post_list = sorted(
                int(period)
                for period in work.loc[post_flags == 1, "_period_yyyymm"]
                .dropna()
                .unique()
            )
        if rel.estimator == "sdid" and not post_list:
            raise ValueError(
                f"[{rel.edge_id}] SDID requires post_periods or marked post rows."
            )
        sdid_summary = None
        placebo_time_summary = None
        if post_list:
            sdid_cols = list(
                dict.fromkeys(
                    [
                        self.unit_col,
                        self.time_col,
                        rel.treatment_col,
                        rel.outcome_col,
                    ]
                )
            )
            clean_sdid = work.dropna(subset=sdid_cols).copy()
            treatment = pd.to_numeric(clean_sdid[rel.treatment_col], errors="coerce")
            if not treatment.isin([0, 1]).all():
                raise ValueError(
                    f"[{rel.edge_id}] SDID requires a binary "
                    "treatment-assignment column."
                )
            treatment_by_unit = clean_sdid.assign(
                _treatment_assignment=treatment
            ).groupby(self.unit_col)["_treatment_assignment"].nunique()
            if (treatment_by_unit > 1).any():
                raise ValueError(
                    f"[{rel.edge_id}] SDID requires treatment assignment to be "
                    "constant within each unit."
                )
            treated_cohorts = (
                clean_sdid.loc[treatment == 1, "_cohort_yyyymm"].dropna().unique()
            )
            if len(treated_cohorts) > 1:
                raise ValueError(
                    f"[{rel.edge_id}] SDID does not support staggered "
                    "treatment cohorts."
                )
            post_sequences = _month_sequence(_to_yyyymm(pd.Series(post_list)))
            if post_sequences.isna().any():
                raise ValueError(
                    f"[{rel.edge_id}] SDID post periods must be valid YYYYMM values."
                )
            clean_sdid["_sdid_time"] = clean_sdid["_time_seq"].astype(int)
            sdid_post_periods = sorted(int(value) for value in post_sequences)
            missing_post_periods = set(sdid_post_periods) - set(
                clean_sdid["_sdid_time"]
            )
            if missing_post_periods:
                raise ValueError(
                    f"[{rel.edge_id}] SDID post periods are absent from the panel: "
                    f"{sorted(post_list)}"
                )
            try:
                from diff_diff import SyntheticDiD
            except ImportError:
                warnings.append("SyntheticDiD unavailable; install diff-diff.")
            else:
                sdid_result = SyntheticDiD(
                    variance_method="placebo", seed=2026
                ).fit(
                    clean_sdid,
                    outcome=rel.outcome_col,
                    treatment=rel.treatment_col,
                    unit=self.unit_col,
                    time="_sdid_time",
                    post_periods=sdid_post_periods,
                )
                sdid_summary = sdid_result.summary()

                first_post = min(sdid_post_periods)
                pre_only = clean_sdid[clean_sdid["_sdid_time"] < first_post].copy()
                pre_times = sorted(pre_only["_sdid_time"].unique())
                if len(pre_times) > placebo_shift_periods + 2:
                    placebo_post = pre_times[-placebo_shift_periods:]
                    placebo_result = SyntheticDiD(
                        variance_method="placebo", seed=2026
                    ).fit(
                        pre_only,
                        outcome=rel.outcome_col,
                        treatment=rel.treatment_col,
                        unit=self.unit_col,
                        time="_sdid_time",
                        post_periods=placebo_post,
                    )
                    placebo_time_summary = placebo_result.summary()

        honest_did_grid: dict[float, object] = {}
        if cs_event_study is not None:
            from diff_diff import HonestDiD

            for magnitude in m_grid:
                honest_did_grid[float(magnitude)] = HonestDiD(
                    method="relative_magnitude", M=float(magnitude), alpha=0.05
                ).fit(cs_event_study)
        elif rel.estimator == "staggered_did" and not any(
            "diff-diff" in warning for warning in warnings
        ):
            warnings.append(
                "HonestDiD not computed because no event-study result was produced."
            )

        return {
            "edge_id": rel.edge_id,
            "treatment": rel.treatment_col,
            "outcome": rel.outcome_col,
            "is_estimated_proxy_outcome": rel.outcome_col.endswith(
                ("_est", "_proxy", "_score")
            ),
            "null_share_by_col": df[base_cols].isna().mean().round(4).to_dict(),
            "excluded_mediators": list(rel.mediators),
            "excluded_colliders_gates": list(rel.colliders_or_gates),
            "event_study_params": es_res.params[estimated_event_cols].to_dict(),
            "event_study_se": es_res.std_errors[estimated_event_cols].to_dict(),
            "pretrend_joint_wald": pretrend_wald,
            "cs_event_agg": cs_event,
            "sdid_summary": sdid_summary,
            "in_time_placebo_summary": placebo_time_summary,
            "honest_did_grid": honest_did_grid,
            "warnings": warnings,
        }

    def run_all(self, df: pd.DataFrame, **kwargs: object) -> dict[str, object]:
        return {
            "_panel_audit": self.audit_panel(df),
            "edges": {
                edge_id: self.estimate_edge(df, rel, **kwargs)
                for edge_id, rel in self.relationships.items()
            },
        }


def run_kuvhura_pipeline(
    raw_df: pd.DataFrame,
    readiness_cfg: DataReadinessConfig,
    engine: KuvhuraCausalEngine,
    **est_kwargs: object,
) -> dict[str, object]:
    """Align source data before estimating all registered causal edges."""
    aligned_df, step1_report = prepare_and_audit_step1(raw_df, readiness_cfg)
    run_results = engine.run_all(aligned_df, **est_kwargs)
    return {
        "step1_readiness": step1_report,
        "aligned_panel": aligned_df,
        "panel_audit": run_results["_panel_audit"],
        "causal_edges": run_results["edges"],
    }
