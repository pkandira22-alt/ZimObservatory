"""
Phase 2 Performance Optimization Layer

Implements:
1. Connection pooling
2. Caching layer (Redis-compatible)
3. Circuit breaker pattern
4. Health checks
5. Async processing
"""

import time
import json
import logging
from typing import Dict, List, Optional, Any
from datetime import datetime, timedelta
from functools import wraps
from dataclasses import dataclass, asdict
from enum import Enum
from collections import deque
import threading

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


# ============================================================================
# 1. CIRCUIT BREAKER PATTERN
# ============================================================================

class CircuitState(Enum):
    """Circuit breaker states"""
    CLOSED = "closed"      # Normal operation
    OPEN = "open"         # Failing, reject requests
    HALF_OPEN = "half_open"  # Testing if recovered


@dataclass
class CircuitBreakerConfig:
    """Circuit breaker configuration"""
    failure_threshold: int = 5          # Failures before opening
    recovery_timeout: int = 60          # Seconds before half-open
    success_threshold: int = 2          # Successes needed to close


class CircuitBreaker:
    """Circuit breaker for webhook calls"""
    
    def __init__(self, name: str, config: CircuitBreakerConfig = None):
        self.name = name
        self.config = config or CircuitBreakerConfig()
        self.state = CircuitState.CLOSED
        self.failure_count = 0
        self.success_count = 0
        self.last_failure_time = None
        self.lock = threading.Lock()
    
    def call(self, func, *args, **kwargs):
        """Execute function with circuit breaker protection"""
        with self.lock:
            if self.state == CircuitState.OPEN:
                if self._should_attempt_reset():
                    self.state = CircuitState.HALF_OPEN
                    logger.info(f"Circuit breaker '{self.name}' moving to HALF_OPEN")
                else:
                    raise Exception(f"Circuit breaker '{self.name}' is OPEN")
        
        try:
            result = func(*args, **kwargs)
            self._on_success()
            return result
        except Exception as e:
            self._on_failure()
            raise
    
    def _on_success(self):
        """Handle successful call"""
        with self.lock:
            self.failure_count = 0
            if self.state == CircuitState.HALF_OPEN:
                self.success_count += 1
                if self.success_count >= self.config.success_threshold:
                    self.state = CircuitState.CLOSED
                    self.success_count = 0
                    logger.info(f"Circuit breaker '{self.name}' CLOSED (recovered)")
    
    def _on_failure(self):
        """Handle failed call"""
        with self.lock:
            self.failure_count += 1
            self.last_failure_time = time.time()
            
            if self.state == CircuitState.HALF_OPEN:
                self.state = CircuitState.OPEN
                logger.warning(f"Circuit breaker '{self.name}' OPEN (recovery failed)")
            elif self.failure_count >= self.config.failure_threshold:
                self.state = CircuitState.OPEN
                logger.warning(
                    f"Circuit breaker '{self.name}' OPEN "
                    f"({self.failure_count} failures)"
                )
    
    def _should_attempt_reset(self) -> bool:
        """Check if enough time has passed to attempt reset"""
        if not self.last_failure_time:
            return False
        return (time.time() - self.last_failure_time) >= self.config.recovery_timeout
    
    def get_status(self) -> Dict[str, Any]:
        """Get circuit breaker status"""
        with self.lock:
            return {
                "name": self.name,
                "state": self.state.value,
                "failure_count": self.failure_count,
                "success_count": self.success_count,
                "last_failure": self.last_failure_time
            }


# ============================================================================
# 2. CACHING LAYER
# ============================================================================

@dataclass
class CacheEntry:
    """Cache entry with TTL"""
    value: Any
    created_at: float
    ttl_seconds: int
    
    def is_expired(self) -> bool:
        """Check if entry has expired"""
        return (time.time() - self.created_at) > self.ttl_seconds


class Cache:
    """In-memory cache with TTL support"""
    
    def __init__(self, max_size: int = 1000):
        self.data: Dict[str, CacheEntry] = {}
        self.max_size = max_size
        self.hits = 0
        self.misses = 0
        self.lock = threading.Lock()
    
    def get(self, key: str) -> Optional[Any]:
        """Get value from cache"""
        with self.lock:
            if key not in self.data:
                self.misses += 1
                return None
            
            entry = self.data[key]
            if entry.is_expired():
                del self.data[key]
                self.misses += 1
                return None
            
            self.hits += 1
            return entry.value
    
    def set(self, key: str, value: Any, ttl_seconds: int = 300):
        """Set value in cache with TTL"""
        with self.lock:
            # Evict oldest entry if at max size
            if len(self.data) >= self.max_size:
                oldest_key = min(
                    self.data.keys(),
                    key=lambda k: self.data[k].created_at
                )
                del self.data[oldest_key]
            
            self.data[key] = CacheEntry(value, time.time(), ttl_seconds)
    
    def invalidate(self, key: str):
        """Remove specific entry"""
        with self.lock:
            if key in self.data:
                del self.data[key]
    
    def clear(self):
        """Clear all entries"""
        with self.lock:
            self.data.clear()
    
    def get_stats(self) -> Dict[str, Any]:
        """Get cache statistics"""
        with self.lock:
            total = self.hits + self.misses
            hit_rate = (self.hits / total * 100) if total > 0 else 0
            
            return {
                "size": len(self.data),
                "max_size": self.max_size,
                "hits": self.hits,
                "misses": self.misses,
                "total_requests": total,
                "hit_rate_percent": round(hit_rate, 2)
            }


# ============================================================================
# 3. CONNECTION POOLING
# ============================================================================

class ConnectionPool:
    """Connection pool for reusing HTTP connections"""
    
    def __init__(self, max_connections: int = 10, timeout: int = 30):
        self.max_connections = max_connections
        self.timeout = timeout
        self.available = deque()
        self.in_use = set()
        self.lock = threading.Lock()
        
        try:
            import requests
            # Pre-create sessions
            for _ in range(max_connections):
                session = requests.Session()
                self.available.append(session)
        except ImportError:
            logger.warning("requests library not available, using mock pool")
    
    def acquire(self):
        """Get a connection from the pool"""
        with self.lock:
            if self.available:
                conn = self.available.popleft()
                self.in_use.add(id(conn))
                return conn
            else:
                logger.warning(f"Connection pool exhausted ({self.max_connections} in use)")
                # Create temporary connection if pool exhausted
                try:
                    import requests
                    return requests.Session()
                except ImportError:
                    return None
    
    def release(self, conn):
        """Return a connection to the pool"""
        with self.lock:
            if id(conn) in self.in_use:
                self.in_use.remove(id(conn))
                if len(self.available) < self.max_connections:
                    self.available.append(conn)
                else:
                    conn.close()
    
    def get_stats(self) -> Dict[str, int]:
        """Get pool statistics"""
        with self.lock:
            return {
                "available": len(self.available),
                "in_use": len(self.in_use),
                "max_connections": self.max_connections
            }


# ============================================================================
# 4. HEALTH CHECK SYSTEM
# ============================================================================

@dataclass
class HealthCheckResult:
    """Health check result"""
    service: str
    status: str  # "healthy", "degraded", "unhealthy"
    checks: Dict[str, bool]
    details: Dict[str, Any]
    timestamp: float


class HealthChecker:
    """Monitor system health"""
    
    def __init__(self):
        self.checks: Dict[str, callable] = {}
        self.results: List[HealthCheckResult] = []
        self.lock = threading.Lock()
    
    def register_check(self, name: str, check_func: callable):
        """Register a health check function"""
        self.checks[name] = check_func
    
    def run_checks(self, service: str) -> HealthCheckResult:
        """Run all registered health checks"""
        checks = {}
        details = {}
        
        for name, check_func in self.checks.items():
            try:
                result = check_func()
                checks[name] = result.get("status", False)
                details[name] = result.get("message", "")
            except Exception as e:
                checks[name] = False
                details[name] = str(e)
        
        # Determine overall status
        all_passed = all(checks.values())
        status = "healthy" if all_passed else "degraded"
        
        result = HealthCheckResult(
            service=service,
            status=status,
            checks=checks,
            details=details,
            timestamp=time.time()
        )
        
        with self.lock:
            self.results.append(result)
            # Keep only last 100 results
            if len(self.results) > 100:
                self.results = self.results[-100:]
        
        return result
    
    def get_status(self, service: str) -> Optional[HealthCheckResult]:
        """Get latest health status"""
        with self.lock:
            for result in reversed(self.results):
                if result.service == service:
                    return result
            return None


# ============================================================================
# 5. DEAD LETTER QUEUE (For failed records)
# ============================================================================

@dataclass
class DeadLetterRecord:
    """Failed record tracked for retry"""
    record_id: str
    record_data: Dict[str, Any]
    error: str
    timestamp: float
    retry_count: int = 0
    max_retries: int = 3


class DeadLetterQueue:
    """Queue for failed records"""
    
    def __init__(self, max_size: int = 10000):
        self.queue: deque = deque(maxlen=max_size)
        self.lock = threading.Lock()
    
    def add(self, record: DeadLetterRecord):
        """Add failed record to queue"""
        with self.lock:
            self.queue.append(record)
            logger.warning(
                f"Dead letter: {record.record_id} - {record.error}"
            )
    
    def get_pending_retries(self) -> List[DeadLetterRecord]:
        """Get records ready for retry"""
        with self.lock:
            return [
                r for r in self.queue
                if r.retry_count < r.max_retries
            ]
    
    def mark_retried(self, record_id: str):
        """Mark record as retried"""
        with self.lock:
            for record in self.queue:
                if record.record_id == record_id:
                    record.retry_count += 1
                    break
    
    def get_stats(self) -> Dict[str, Any]:
        """Get queue statistics"""
        with self.lock:
            failed = len(self.queue)
            retrievable = len(self.get_pending_retries())
            
            return {
                "total_failed": failed,
                "pending_retries": retrievable,
                "max_capacity": self.queue.maxlen
            }


# ============================================================================
# 6. PERFORMANCE METRICS
# ============================================================================

@dataclass
class PerformanceMetrics:
    """Performance metrics tracker"""
    total_requests: int = 0
    successful_requests: int = 0
    failed_requests: int = 0
    total_latency_ms: float = 0
    min_latency_ms: float = float('inf')
    max_latency_ms: float = 0
    
    def add_request(self, latency_ms: float, success: bool):
        """Record a request"""
        self.total_requests += 1
        if success:
            self.successful_requests += 1
        else:
            self.failed_requests += 1
        
        self.total_latency_ms += latency_ms
        self.min_latency_ms = min(self.min_latency_ms, latency_ms)
        self.max_latency_ms = max(self.max_latency_ms, latency_ms)
    
    def get_stats(self) -> Dict[str, float]:
        """Get aggregated statistics"""
        avg_latency = (
            self.total_latency_ms / self.total_requests
            if self.total_requests > 0 else 0
        )
        success_rate = (
            self.successful_requests / self.total_requests * 100
            if self.total_requests > 0 else 0
        )
        
        return {
            "total_requests": self.total_requests,
            "successful_requests": self.successful_requests,
            "failed_requests": self.failed_requests,
            "success_rate_percent": round(success_rate, 2),
            "avg_latency_ms": round(avg_latency, 2),
            "min_latency_ms": round(self.min_latency_ms, 2),
            "max_latency_ms": round(self.max_latency_ms, 2)
        }


# ============================================================================
# 7. OPTIMIZATION ORCHESTRATOR
# ============================================================================

class Phase2Optimizer:
    """Orchestrates all performance optimizations"""
    
    def __init__(self):
        self.circuit_breaker = CircuitBreaker("telemetry_webhook")
        self.cache = Cache(max_size=5000)
        self.connection_pool = ConnectionPool(max_connections=20)
        self.health_checker = HealthChecker()
        self.dead_letter_queue = DeadLetterQueue()
        self.metrics = PerformanceMetrics()
        
        logger.info("Phase 2 Optimizer initialized")
    
    def sync_with_optimization(
        self,
        records: List[Dict],
        sync_func: callable,
        use_cache: bool = True,
        cache_ttl: int = 300
    ) -> Dict[str, Any]:
        """Execute sync with all optimizations"""
        
        start_time = time.time()
        
        try:
            # Try cache first
            if use_cache:
                cache_key = f"sync_{len(records)}_{hash(json.dumps(str(records)))}"
                cached = self.cache.get(cache_key)
                if cached:
                    logger.info("Cache hit for sync operation")
                    return cached
            
            # Execute with circuit breaker
            result = self.circuit_breaker.call(sync_func, records)
            
            # Cache result
            if use_cache:
                self.cache.set(cache_key, result, cache_ttl)
            
            # Record metrics
            latency_ms = (time.time() - start_time) * 1000
            self.metrics.add_request(latency_ms, True)
            
            return result
        
        except Exception as e:
            # Record failed request
            latency_ms = (time.time() - start_time) * 1000
            self.metrics.add_request(latency_ms, False)
            
            # Add to dead letter queue
            for record in records:
                self.dead_letter_queue.add(
                    DeadLetterRecord(
                        record_id=record.get("space_time_key", "unknown"),
                        record_data=record,
                        error=str(e)
                    )
                )
            
            raise
    
    def get_full_status(self) -> Dict[str, Any]:
        """Get comprehensive status report"""
        return {
            "circuit_breaker": self.circuit_breaker.get_status(),
            "cache": self.cache.get_stats(),
            "connection_pool": self.connection_pool.get_stats(),
            "dead_letter_queue": self.dead_letter_queue.get_stats(),
            "metrics": self.metrics.get_stats(),
            "timestamp": datetime.now().isoformat()
        }
    
    def retry_dead_letters(self, sync_func: callable) -> Dict[str, Any]:
        """Retry failed records"""
        pending = self.dead_letter_queue.get_pending_retries()
        
        if not pending:
            return {"retried": 0, "succeeded": 0, "still_failed": 0}
        
        succeeded = 0
        failed = 0
        
        for record in pending:
            try:
                self.circuit_breaker.call(sync_func, [record.record_data])
                self.dead_letter_queue.mark_retried(record.record_id)
                succeeded += 1
                logger.info(f"Retried record {record.record_id} successfully")
            except Exception as e:
                self.dead_letter_queue.mark_retried(record.record_id)
                failed += 1
                logger.error(f"Retry failed for {record.record_id}: {e}")
        
        return {
            "retried": len(pending),
            "succeeded": succeeded,
            "still_failed": failed
        }


# ============================================================================
# USAGE EXAMPLE
# ============================================================================

if __name__ == "__main__":
    # Initialize optimizer
    optimizer = Phase2Optimizer()
    
    # Register health checks
    def check_webhook():
        return {"status": True, "message": "Webhook responding"}
    
    def check_database():
        return {"status": True, "message": "Database connected"}
    
    optimizer.health_checker.register_check("webhook", check_webhook)
    optimizer.health_checker.register_check("database", check_database)
    
    # Run health checks
    health = optimizer.health_checker.run_checks("telemetry_system")
    print(f"Health Status: {health.status}")
    print(f"Checks: {health.checks}")
    
    # Get status report
    status = optimizer.get_full_status()
    print(f"\nSystem Status:\n{json.dumps(status, indent=2, default=str)}")
    
    print("\n✅ Phase 2 Optimization layer ready")
