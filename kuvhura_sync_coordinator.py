"""
KUVHURA Real-Time Synchronization Coordinator

Orchestrates real-time data synchronization across all KUVHURA components:
- Component state management
- Bidirectional sync coordination
- Conflict resolution
- Change tracking and versioning
- Event broadcasting
- Health monitoring

Usage:
    coordinator = SyncCoordinator()
    coordinator.start()
    coordinator.sync_component('component_9', data)
"""

import threading
import time
import json
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Callable
from dataclasses import dataclass, asdict
from enum import Enum
import hashlib

logger = logging.getLogger(__name__)


class SyncStatus(Enum):
    """Component synchronization status"""
    IDLE = "idle"
    SYNCING = "syncing"
    SYNCED = "synced"
    ERROR = "error"
    CONFLICT = "conflict"


class ChangeType(Enum):
    """Type of change in component"""
    CREATE = "create"
    UPDATE = "update"
    DELETE = "delete"
    MERGE = "merge"


@dataclass
class ComponentChange:
    """Record of a component change"""
    component_name: str
    change_type: ChangeType
    timestamp: str
    data: Dict[str, Any]
    version: str
    source: str
    conflict_resolution: str = "auto"

    def to_dict(self):
        return {
            "component_name": self.component_name,
            "change_type": self.change_type.value,
            "timestamp": self.timestamp,
            "data": self.data,
            "version": self.version,
            "source": self.source,
            "conflict_resolution": self.conflict_resolution,
        }


@dataclass
class ComponentState:
    """Current state of a component"""
    name: str
    version: str
    status: SyncStatus
    last_sync: str
    data_hash: str
    metadata: Dict[str, Any]
    changes: List[ComponentChange]

    def to_dict(self):
        return {
            "name": self.name,
            "version": self.version,
            "status": self.status.value,
            "last_sync": self.last_sync,
            "data_hash": self.data_hash,
            "metadata": self.metadata,
            "changes_count": len(self.changes),
        }


class SyncCoordinator:
    """Coordinates real-time synchronization across all components"""

    def __init__(self, sync_interval: int = 30):
        """
        Initialize sync coordinator.

        Args:
            sync_interval: Seconds between sync cycles
        """
        self.sync_interval = sync_interval
        self.component_states: Dict[str, ComponentState] = {}
        self.change_history: List[ComponentChange] = []
        self.sync_lock = threading.Lock()
        self.sync_listeners: List[Callable] = []
        self.running = False
        self.sync_thread = None
        self.last_global_sync = None
        self.sync_conflicts: List[Dict[str, Any]] = []

    def register_component(self, component_name: str, initial_data: Dict[str, Any] = None):
        """Register a new component for synchronization"""
        with self.sync_lock:
            if component_name in self.component_states:
                logger.warning(f"Component {component_name} already registered")
                return

            state = ComponentState(
                name=component_name,
                version="1.0.0",
                status=SyncStatus.IDLE,
                last_sync=datetime.now(timezone.utc).isoformat(),
                data_hash=self._hash_data(initial_data or {}),
                metadata={
                    "created_at": datetime.now(timezone.utc).isoformat(),
                    "sync_count": 0,
                    "error_count": 0,
                },
                changes=[],
            )

            self.component_states[component_name] = state
            logger.info(f"Component registered: {component_name}")

    def sync_component(
        self,
        component_name: str,
        data: Dict[str, Any],
        source: str = "auto",
        change_type: ChangeType = ChangeType.UPDATE,
    ) -> bool:
        """
        Synchronize component data.

        Args:
            component_name: Name of component
            data: Component data to sync
            source: Source of change (auto, webhook, scheduler, manual)
            change_type: Type of change

        Returns:
            True if sync successful, False otherwise
        """
        with self.sync_lock:
            if component_name not in self.component_states:
                logger.error(f"Component not registered: {component_name}")
                return False

            state = self.component_states[component_name]
            new_hash = self._hash_data(data)

            # Check for conflicts
            if state.status == SyncStatus.SYNCING:
                logger.warning(f"Component {component_name} already syncing; queueing change")
                return False

            # Detect changes
            if new_hash == state.data_hash:
                logger.debug(f"No changes detected for {component_name}")
                return True

            # Create change record
            change = ComponentChange(
                component_name=component_name,
                change_type=change_type,
                timestamp=datetime.now(timezone.utc).isoformat(),
                data=data,
                version=state.version,
                source=source,
            )

            # Update state
            state.status = SyncStatus.SYNCING
            state.data_hash = new_hash
            state.last_sync = change.timestamp
            state.changes.append(change)
            state.metadata["sync_count"] += 1

            # Store in history
            self.change_history.append(change)

            # Update version
            state.version = self._increment_version(state.version)

            # Broadcast to listeners
            self._broadcast_change(change)

            # Mark as synced
            state.status = SyncStatus.SYNCED

            logger.info(
                f"Synced {component_name}: {change_type.value} → v{state.version}"
            )

            return True

    def merge_states(
        self,
        component_name: str,
        remote_data: Dict[str, Any],
        strategy: str = "auto",
    ) -> bool:
        """
        Merge component state with remote data.

        Args:
            component_name: Name of component
            remote_data: Remote component data
            strategy: Merge strategy (auto, local, remote, manual)

        Returns:
            True if merge successful, False otherwise
        """
        with self.sync_lock:
            if component_name not in self.component_states:
                return False

            state = self.component_states[component_name]
            local_hash = state.data_hash
            remote_hash = self._hash_data(remote_data)

            if local_hash == remote_hash:
                logger.info(f"No merge needed for {component_name}; already in sync")
                return True

            # Resolve conflict based on strategy
            if strategy == "auto":
                # Use timestamp-based resolution
                merged_data = self._auto_merge(state.changes[-1].data if state.changes else {}, remote_data)
            elif strategy == "local":
                merged_data = state.changes[-1].data if state.changes else remote_data
            elif strategy == "remote":
                merged_data = remote_data
            else:
                logger.warning(f"Unknown merge strategy: {strategy}")
                return False

            # Record merge
            change = ComponentChange(
                component_name=component_name,
                change_type=ChangeType.MERGE,
                timestamp=datetime.now(timezone.utc).isoformat(),
                data=merged_data,
                version=state.version,
                source="merge",
                conflict_resolution=strategy,
            )

            state.changes.append(change)
            state.data_hash = self._hash_data(merged_data)
            state.version = self._increment_version(state.version)
            state.last_sync = change.timestamp

            self.change_history.append(change)
            self._broadcast_change(change)

            logger.info(f"Merged {component_name} with strategy={strategy}")

            return True

    def get_component_state(self, component_name: str) -> ComponentState:
        """Get current state of a component"""
        with self.sync_lock:
            return self.component_states.get(component_name)

    def get_all_states(self) -> Dict[str, ComponentState]:
        """Get states of all components"""
        with self.sync_lock:
            return {name: state for name, state in self.component_states.items()}

    def get_change_history(
        self, component_name: str = None, limit: int = 100
    ) -> List[ComponentChange]:
        """Get change history"""
        with self.sync_lock:
            if component_name:
                changes = [c for c in self.change_history if c.component_name == component_name]
            else:
                changes = self.change_history

            return changes[-limit:]

    def add_sync_listener(self, callback: Callable):
        """Add callback to listen for sync events"""
        self.sync_listeners.append(callback)
        logger.info(f"Added sync listener: {callback.__name__}")

    def start(self):
        """Start background synchronization"""
        if self.running:
            logger.warning("Sync coordinator already running")
            return

        self.running = True
        self.sync_thread = threading.Thread(target=self._sync_loop, daemon=True)
        self.sync_thread.start()
        logger.info("Sync coordinator started")

    def stop(self):
        """Stop background synchronization"""
        self.running = False
        if self.sync_thread:
            self.sync_thread.join(timeout=5)
        logger.info("Sync coordinator stopped")

    def get_sync_status(self) -> Dict[str, Any]:
        """Get overall synchronization status"""
        with self.sync_lock:
            statuses = {
                name: state.to_dict() for name, state in self.component_states.items()
            }
            
            return {
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "components": statuses,
                "total_components": len(self.component_states),
                "synced_components": sum(
                    1 for s in statuses.values() if s["status"] == "synced"
                ),
                "conflict_count": len(self.sync_conflicts),
                "total_changes": len(self.change_history),
                "last_global_sync": self.last_global_sync,
            }

    # ========================================================================
    # Private Methods
    # ========================================================================

    def _hash_data(self, data: Dict[str, Any]) -> str:
        """Generate hash of data"""
        json_str = json.dumps(data, sort_keys=True)
        return hashlib.sha256(json_str.encode()).hexdigest()[:16]

    def _increment_version(self, version: str) -> str:
        """Increment semantic version"""
        try:
            parts = version.split('.')
            parts[2] = str(int(parts[2]) + 1)
            return '.'.join(parts)
        except (ValueError, IndexError):
            return "1.0.0"

    def _auto_merge(self, local_data: Dict, remote_data: Dict) -> Dict:
        """Auto-merge two data dictionaries"""
        merged = {**local_data}
        
        for key, remote_value in remote_data.items():
            if key not in merged:
                merged[key] = remote_value
            elif isinstance(merged[key], dict) and isinstance(remote_value, dict):
                merged[key] = self._auto_merge(merged[key], remote_value)
            # Remote value preferred for scalar updates
            else:
                merged[key] = remote_value
        
        return merged

    def _broadcast_change(self, change: ComponentChange):
        """Broadcast change to all listeners"""
        for listener in self.sync_listeners:
            try:
                listener(change)
            except Exception as error:
                logger.error(f"Listener error: {str(error)}")

    def _sync_loop(self):
        """Background sync loop"""
        while self.running:
            try:
                self.last_global_sync = datetime.now(timezone.utc).isoformat()
                
                with self.sync_lock:
                    # Periodic sync health check
                    for name, state in self.component_states.items():
                        if state.status == SyncStatus.ERROR:
                            logger.warning(f"Component {name} in error state")
                
                time.sleep(self.sync_interval)
            
            except Exception as error:
                logger.error(f"Sync loop error: {str(error)}")
                time.sleep(60)


# ============================================================================
# Example Usage
# ============================================================================

if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)

    # Create coordinator
    coordinator = SyncCoordinator(sync_interval=10)

    # Register components
    coordinator.register_component("component_9", {"version": "1.0.0", "status": "active"})

    # Add listener
    def on_change(change: ComponentChange):
        print(f"🔔 Change: {change.component_name} - {change.change_type.value}")

    coordinator.add_sync_listener(on_change)

    # Start coordinator
    coordinator.start()

    # Simulate syncs
    for i in range(3):
        time.sleep(2)
        coordinator.sync_component(
            "component_9",
            {"version": f"1.0.{i+1}", "status": "active", "iteration": i+1}
        )

    # Get status
    status = coordinator.get_sync_status()
    print("\n📊 Final Status:")
    print(json.dumps(status, indent=2))

    # Stop coordinator
    coordinator.stop()
