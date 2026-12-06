import threading

import pytest

from kuvhura_sync_coordinator import SyncCoordinator, SyncStatus


def test_auto_merge_uses_registered_data_and_updates_version_and_hash():
    coordinator = SyncCoordinator()
    coordinator.register_component("dashboard", {"local": 1, "shared": "old"})

    assert coordinator.merge_states(
        "dashboard",
        {"remote": 2, "shared": "new"},
    )

    state = coordinator.get_component_state("dashboard")
    changes = coordinator.get_change_history("dashboard")
    assert state is not None
    assert state.version == "1.0.1"
    assert state.status is SyncStatus.SYNCED
    assert state.data_hash == coordinator._hash_data(
        {"local": 1, "remote": 2, "shared": "new"}
    )
    assert changes[-1].data == {"local": 1, "remote": 2, "shared": "new"}
    assert changes[-1].version == state.version


def test_sync_detaches_input_and_listener_cannot_mutate_history():
    coordinator = SyncCoordinator()
    coordinator.register_component("dashboard")
    payload = {"value": 1}
    callback_received = threading.Event()

    def listener(change):
        change.data["value"] = 99
        callback_received.set()

    coordinator.add_sync_listener(listener)
    assert coordinator.sync_component("dashboard", payload)
    payload["value"] = 2

    assert callback_received.is_set()
    assert coordinator.get_change_history("dashboard")[0].data == {"value": 1}


def test_sync_listener_can_reenter_coordinator_without_deadlocking():
    coordinator = SyncCoordinator()
    coordinator.register_component("dashboard")
    callback_called = threading.Event()

    def listener(_change):
        assert coordinator.get_sync_status()["total_components"] == 1
        callback_called.set()

    coordinator.add_sync_listener(listener)
    sync_thread = threading.Thread(
        target=coordinator.sync_component,
        args=("dashboard", {"value": 1}),
        daemon=True,
    )
    sync_thread.start()
    sync_thread.join(timeout=1)

    assert not sync_thread.is_alive()
    assert callback_called.is_set()


def test_stop_wakes_background_sync_loop_immediately():
    coordinator = SyncCoordinator(sync_interval=60)
    coordinator.start()
    coordinator.stop()

    assert coordinator.sync_thread is not None
    assert not coordinator.sync_thread.is_alive()
    assert not coordinator.running


def test_rejects_invalid_interval_and_non_json_data():
    with pytest.raises(ValueError, match="sync_interval"):
        SyncCoordinator(sync_interval=0)

    coordinator = SyncCoordinator()
    with pytest.raises(TypeError, match="dictionary"):
        coordinator.register_component("dashboard", [])

    coordinator.register_component("dashboard")
    with pytest.raises(ValueError):
        coordinator.sync_component("dashboard", {"value": float("nan")})
