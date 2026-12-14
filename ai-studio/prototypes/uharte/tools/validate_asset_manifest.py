#!/usr/bin/env python3
"""Dependency-free structural validation for the UHARTE asset manifest."""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "assets" / "manifest.json"
ALLOWED_CATEGORIES = {
    "characters", "creatures", "environment", "props",
    "materials", "source", "exports",
}
ALLOWED_STATUS = {
    "planned", "source_available", "procedural_runtime",
    "generated", "validated", "integrated",
}
SAFE_ID = re.compile(r"^[a-z0-9][a-z0-9-]*$")


def safe_relative(value, field):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field}: must be a non-empty relative path")
    path = Path(value)
    if path.is_absolute() or ".." in path.parts or "\\" in value:
        raise ValueError(f"{field}: unsafe path {value!r}")
    return path


def main():
    data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    assert data.get("schemaVersion") == 1, "unsupported schemaVersion"
    assert data.get("project") == "UHARTE", "wrong project identity"
    assert data.get("protagonist") == "Sorgin", "Sorgin must remain protagonist"
    safe_relative(data.get("assetRoot"), "assetRoot")

    assets = data.get("assets")
    assert isinstance(assets, list) and assets, "assets must be a non-empty array"
    seen = set()
    for asset in assets:
        asset_id = asset.get("id", "")
        assert SAFE_ID.fullmatch(asset_id), f"invalid asset id: {asset_id!r}"
        assert asset_id not in seen, f"duplicate asset id: {asset_id}"
        seen.add(asset_id)
        assert asset.get("category") in ALLOWED_CATEGORIES, f"{asset_id}: invalid category"
        assert asset.get("status") in ALLOWED_STATUS, f"{asset_id}: invalid status"
        for field in ("runtimePath", "sourcePath"):
            safe_relative(asset.get(field), f"{asset_id}.{field}")
        for field in ("provenance", "license"):
            assert isinstance(asset.get(field), str) and asset[field].strip(), (
                f"{asset_id}: missing {field}"
            )
        if asset["status"] in {"generated", "validated", "integrated"}:
            runtime_path = ROOT / safe_relative(asset["runtimePath"], "runtimePath")
            assert runtime_path.is_file(), f"{asset_id}: declared runtime file is missing"

    backlog = data.get("productionBacklog", [])
    backlog_ids = [item.get("id") for item in backlog]
    assert len(backlog_ids) == len(set(backlog_ids)), "duplicate backlog id"
    for item in backlog:
        assert item.get("category") in ALLOWED_CATEGORIES, "invalid backlog category"
        assert item.get("status") == "pending", "new backlog entries need explicit review"

    policy = data.get("generationPolicy", {})
    assert policy.get("requiresExplicitPerRunSpendApproval") is True
    assert policy.get("currentAuthorization") == "none"
    print(
        f"UHARTE manifest OK: {len(assets)} assets, "
        f"{len(backlog)} backlog items; paid generation remains disabled."
    )


if __name__ == "__main__":
    try:
        main()
    except (AssertionError, KeyError, TypeError, ValueError, json.JSONDecodeError) as exc:
        print(f"UHARTE manifest validation failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
