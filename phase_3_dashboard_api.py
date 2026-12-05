"""
Phase 3: Interactive Web Dashboard API

Provides REST endpoints for real-time telemetry dashboard:
1. Live data feed
2. Ministry cards & metrics
3. Heatmaps & spatial visualizations
4. Filtering & drill-down
5. Export capabilities
"""

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import JSONResponse, FileResponse
from fastapi.middleware.cors import CORSMiddleware
from typing import List, Dict, Optional, Any
from dataclasses import dataclass
from datetime import datetime, timedelta
import json
import csv
import io
import logging
from enum import Enum

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ============================================================================
# 1. DATA MODELS
# ============================================================================

class MetricType(str, Enum):
    """Metric types"""
    COUNT = "count"
    PERCENTAGE = "percentage"
    CURRENCY = "currency"
    RATIO = "ratio"


@dataclass
class MinistryCard:
    """Ministry summary card"""
    ministry: str
    total_records: int
    anomaly_count: int
    missing_data_count: int
    avg_z_score: float
    last_updated: str
    health_status: str  # "healthy", "warning", "critical"


@dataclass
class MetricPoint:
    """Individual metric data point"""
    indicator: str
    value: float
    z_score: float
    anomaly_flag: bool
    ministry: str
    locality: str
    period: str
    timestamp: str


@dataclass
class HeatmapCell:
    """Heatmap cell data"""
    x: str  # Ministry or Locality
    y: str  # Period or Indicator
    value: float
    z_score: float
    is_anomaly: bool
    color: str  # Hex color


# ============================================================================
# 2. DASHBOARD DATA SERVICE
# ============================================================================

class DashboardDataService:
    """Service for retrieving and processing dashboard data"""
    
    def __init__(self, data_source=None):
        """
        Initialize with data source (Google Sheets, Database, etc.)
        """
        self.data_source = data_source
        self.cache = {}
        self.cache_ttl = 60  # 60 seconds
        logger.info("Dashboard Data Service initialized")
    
    def get_ministry_cards(
        self,
        limit: int = 10
    ) -> List[MinistryCard]:
        """Get summary cards for each ministry"""
        
        try:
            # Get raw telemetry data
            records = self._get_all_records()
            
            # Group by ministry
            by_ministry = {}
            for record in records:
                ministry = record.get("ministry", "Unknown")
                if ministry not in by_ministry:
                    by_ministry[ministry] = []
                by_ministry[ministry].append(record)
            
            # Build cards
            cards = []
            for ministry, records in list(by_ministry.items())[:limit]:
                anomalies = sum(1 for r in records if r.get("anomaly_flag"))
                missing = sum(1 for r in records if r.get("missing_data_flag"))
                z_scores = [
                    r.get("z_score", 0) for r in records
                    if isinstance(r.get("z_score"), (int, float))
                ]
                
                # Determine health status
                anomaly_rate = anomalies / len(records) if records else 0
                if anomaly_rate > 0.3:
                    health = "critical"
                elif anomaly_rate > 0.1:
                    health = "warning"
                else:
                    health = "healthy"
                
                cards.append(MinistryCard(
                    ministry=ministry,
                    total_records=len(records),
                    anomaly_count=anomalies,
                    missing_data_count=missing,
                    avg_z_score=sum(z_scores) / len(z_scores) if z_scores else 0,
                    last_updated=datetime.now().isoformat(),
                    health_status=health
                ))
            
            return cards
        
        except Exception as e:
            logger.error(f"Error getting ministry cards: {e}")
            return []
    
    def get_metrics_by_indicator(
        self,
        indicator: str,
        ministry: Optional[str] = None,
        locality: Optional[str] = None,
        days: int = 90
    ) -> List[MetricPoint]:
        """Get time series data for a specific indicator"""
        
        try:
            records = self._get_all_records()
            
            # Filter by indicator
            filtered = [
                r for r in records
                if r.get("indicator") == indicator
            ]
            
            # Apply additional filters
            if ministry:
                filtered = [r for r in filtered if r.get("ministry") == ministry]
            if locality:
                filtered = [r for r in filtered if r.get("locality") == locality]
            
            # Convert to metric points
            points = [
                MetricPoint(
                    indicator=r.get("indicator"),
                    value=r.get("value", 0),
                    z_score=r.get("z_score", 0),
                    anomaly_flag=r.get("anomaly_flag", False),
                    ministry=r.get("ministry"),
                    locality=r.get("locality"),
                    period=r.get("period"),
                    timestamp=r.get("fetched_at", datetime.now().isoformat())
                )
                for r in filtered
            ]
            
            return sorted(points, key=lambda p: p.timestamp, reverse=True)
        
        except Exception as e:
            logger.error(f"Error getting metrics: {e}")
            return []
    
    def get_heatmap_data(
        self,
        x_dimension: str,  # "ministry" or "locality"
        y_dimension: str,  # "period" or "indicator"
        metric: str = "avg_value"
    ) -> List[HeatmapCell]:
        """Generate heatmap data for spatial/temporal visualization"""
        
        try:
            records = self._get_all_records()
            
            # Group data
            heatmap_grid = {}
            for record in records:
                x = record.get(x_dimension, "Unknown")
                y = record.get(y_dimension, "Unknown")
                key = f"{x}|{y}"
                
                if key not in heatmap_grid:
                    heatmap_grid[key] = []
                heatmap_grid[key].append(record)
            
            # Aggregate and color
            cells = []
            for key, group in heatmap_grid.items():
                x, y = key.split("|")
                
                # Calculate aggregate metric
                values = [r.get("value", 0) for r in group if isinstance(r.get("value"), (int, float))]
                z_scores = [r.get("z_score", 0) for r in group if isinstance(r.get("z_score"), (int, float))]
                
                avg_value = sum(values) / len(values) if values else 0
                avg_z_score = sum(z_scores) / len(z_scores) if z_scores else 0
                is_anomaly = any(r.get("anomaly_flag") for r in group)
                
                # Color based on z-score
                if is_anomaly or abs(avg_z_score) > 2:
                    color = "#FF6B6B"  # Red for critical
                elif abs(avg_z_score) > 1.5:
                    color = "#FFA500"  # Orange for warning
                elif abs(avg_z_score) > 1:
                    color = "#FFD700"  # Yellow for caution
                else:
                    color = "#90EE90"  # Green for normal
                
                cells.append(HeatmapCell(
                    x=x,
                    y=y,
                    value=avg_value,
                    z_score=avg_z_score,
                    is_anomaly=is_anomaly,
                    color=color
                ))
            
            return cells
        
        except Exception as e:
            logger.error(f"Error generating heatmap: {e}")
            return []
    
    def search_records(
        self,
        query: str,
        filters: Dict[str, str] = None
    ) -> List[Dict]:
        """Search records by text and filters"""
        
        try:
            records = self._get_all_records()
            
            # Text search across all fields
            query_lower = query.lower()
            results = [
                r for r in records
                if any(
                    query_lower in str(v).lower()
                    for v in r.values()
                )
            ]
            
            # Apply filters
            if filters:
                for key, value in filters.items():
                    results = [r for r in results if r.get(key) == value]
            
            return results
        
        except Exception as e:
            logger.error(f"Error searching records: {e}")
            return []
    
    def _get_all_records(self) -> List[Dict]:
        """
        Get all telemetry records from data source
        
        Note: This is a placeholder. In production, this would connect to:
        - Google Sheets API
        - PostgreSQL database
        - Redis cache
        - etc.
        """
        
        if self.data_source:
            return self.data_source.get_records()
        
        # Return mock data for demonstration
        return [
            {
                "indicator": "test_indicator",
                "value": 100.0,
                "ministry": "Ministry of Health",
                "locality": "Harare",
                "period": "2024-Q1",
                "fetched_at": datetime.now().isoformat(),
                "z_score": 0.5,
                "anomaly_flag": False,
                "missing_data_flag": False,
                "status": "reported"
            }
        ]


# ============================================================================
# 3. FASTAPI APPLICATION
# ============================================================================

app = FastAPI(
    title="KUVHURA Dashboard API",
    description="Real-time telemetry dashboard for KUVHURA Observatory",
    version="3.0.0"
)

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize service
data_service = DashboardDataService()


# ============================================================================
# 4. API ENDPOINTS
# ============================================================================

@app.get("/health")
async def health_check() -> Dict[str, str]:
    """Health check endpoint"""
    return {
        "status": "healthy",
        "timestamp": datetime.now().isoformat(),
        "version": "3.0.0"
    }


@app.get("/api/ministries")
async def get_ministries(limit: int = Query(10, ge=1, le=50)) -> Dict[str, Any]:
    """Get ministry summary cards"""
    
    try:
        cards = data_service.get_ministry_cards(limit=limit)
        
        return {
            "status": "success",
            "count": len(cards),
            "data": [
                {
                    "ministry": c.ministry,
                    "total_records": c.total_records,
                    "anomaly_count": c.anomaly_count,
                    "missing_data_count": c.missing_data_count,
                    "avg_z_score": round(c.avg_z_score, 2),
                    "last_updated": c.last_updated,
                    "health_status": c.health_status
                }
                for c in cards
            ],
            "timestamp": datetime.now().isoformat()
        }
    
    except Exception as e:
        logger.error(f"Error in get_ministries: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/metrics/{indicator}")
async def get_indicator_metrics(
    indicator: str,
    ministry: Optional[str] = Query(None),
    locality: Optional[str] = Query(None),
    days: int = Query(90, ge=1, le=365)
) -> Dict[str, Any]:
    """Get time series data for specific indicator"""
    
    try:
        points = data_service.get_metrics_by_indicator(
            indicator=indicator,
            ministry=ministry,
            locality=locality,
            days=days
        )
        
        return {
            "status": "success",
            "indicator": indicator,
            "count": len(points),
            "filters": {
                "ministry": ministry,
                "locality": locality,
                "days": days
            },
            "data": [
                {
                    "indicator": p.indicator,
                    "value": p.value,
                    "z_score": round(p.z_score, 2),
                    "anomaly_flag": p.anomaly_flag,
                    "ministry": p.ministry,
                    "locality": p.locality,
                    "period": p.period,
                    "timestamp": p.timestamp
                }
                for p in points
            ],
            "timestamp": datetime.now().isoformat()
        }
    
    except Exception as e:
        logger.error(f"Error in get_indicator_metrics: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/heatmap")
async def get_heatmap(
    x_dimension: str = Query("ministry"),
    y_dimension: str = Query("period"),
    metric: str = Query("avg_value")
) -> Dict[str, Any]:
    """Get heatmap data for visualization"""
    
    try:
        cells = data_service.get_heatmap_data(
            x_dimension=x_dimension,
            y_dimension=y_dimension,
            metric=metric
        )
        
        return {
            "status": "success",
            "dimensions": {
                "x": x_dimension,
                "y": y_dimension
            },
            "metric": metric,
            "cell_count": len(cells),
            "data": [
                {
                    "x": c.x,
                    "y": c.y,
                    "value": c.value,
                    "z_score": round(c.z_score, 2),
                    "is_anomaly": c.is_anomaly,
                    "color": c.color
                }
                for c in cells
            ],
            "timestamp": datetime.now().isoformat()
        }
    
    except Exception as e:
        logger.error(f"Error in get_heatmap: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/search")
async def search(
    q: str = Query(..., min_length=1),
    ministry: Optional[str] = Query(None),
    locality: Optional[str] = Query(None),
    indicator: Optional[str] = Query(None)
) -> Dict[str, Any]:
    """Search records with filters"""
    
    try:
        filters = {}
        if ministry:
            filters["ministry"] = ministry
        if locality:
            filters["locality"] = locality
        if indicator:
            filters["indicator"] = indicator
        
        results = data_service.search_records(q, filters)
        
        return {
            "status": "success",
            "query": q,
            "filters": filters,
            "result_count": len(results),
            "data": results,
            "timestamp": datetime.now().isoformat()
        }
    
    except Exception as e:
        logger.error(f"Error in search: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/export/csv")
async def export_csv(
    indicator: Optional[str] = Query(None),
    ministry: Optional[str] = Query(None),
    locality: Optional[str] = Query(None)
) -> FileResponse:
    """Export data as CSV"""
    
    try:
        # Get records
        points = data_service.get_metrics_by_indicator(
            indicator=indicator or "all",
            ministry=ministry,
            locality=locality
        )
        
        # Create CSV
        output = io.StringIO()
        writer = csv.DictWriter(
            output,
            fieldnames=[
                "indicator", "value", "z_score", "anomaly_flag",
                "ministry", "locality", "period", "timestamp"
            ]
        )
        
        writer.writeheader()
        for point in points:
            writer.writerow({
                "indicator": point.indicator,
                "value": point.value,
                "z_score": point.z_score,
                "anomaly_flag": point.anomaly_flag,
                "ministry": point.ministry,
                "locality": point.locality,
                "period": point.period,
                "timestamp": point.timestamp
            })
        
        # Return as file
        output.seek(0)
        return FileResponse(
            iter([output.getvalue()]),
            media_type="text/csv",
            filename=f"telemetry_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
        )
    
    except Exception as e:
        logger.error(f"Error in export_csv: {e}")
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/export/json")
async def export_json(
    indicator: Optional[str] = Query(None),
    ministry: Optional[str] = Query(None),
    locality: Optional[str] = Query(None)
) -> Dict[str, Any]:
    """Export data as JSON"""
    
    try:
        # Get records
        points = data_service.get_metrics_by_indicator(
            indicator=indicator or "all",
            ministry=ministry,
            locality=locality
        )
        
        return {
            "status": "success",
            "export_format": "json",
            "filters": {
                "indicator": indicator,
                "ministry": ministry,
                "locality": locality
            },
            "record_count": len(points),
            "data": [
                {
                    "indicator": p.indicator,
                    "value": p.value,
                    "z_score": p.z_score,
                    "anomaly_flag": p.anomaly_flag,
                    "ministry": p.ministry,
                    "locality": p.locality,
                    "period": p.period,
                    "timestamp": p.timestamp
                }
                for p in points
            ],
            "exported_at": datetime.now().isoformat()
        }
    
    except Exception as e:
        logger.error(f"Error in export_json: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# 5. STARTUP/SHUTDOWN
# ============================================================================

@app.on_event("startup")
async def startup_event():
    """Initialize on startup"""
    logger.info("🚀 Phase 3 Dashboard API starting...")
    logger.info("Available endpoints:")
    logger.info("  GET /health - Health check")
    logger.info("  GET /api/ministries - Ministry cards")
    logger.info("  GET /api/metrics/{indicator} - Time series data")
    logger.info("  GET /api/heatmap - Heatmap visualization")
    logger.info("  GET /api/search - Search records")
    logger.info("  GET /api/export/csv - Export as CSV")
    logger.info("  GET /api/export/json - Export as JSON")


@app.on_event("shutdown")
async def shutdown_event():
    """Cleanup on shutdown"""
    logger.info("🛑 Phase 3 Dashboard API shutting down...")


if __name__ == "__main__":
    import uvicorn
    
    logger.info("Starting Phase 3 Dashboard API...")
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=8000,
        reload=True
    )
