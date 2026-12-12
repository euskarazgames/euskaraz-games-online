#!/usr/bin/env python3
"""Validate UHARTE's asset manifest without requiring Blender or third-party packages."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def fail(message: str) -> None:
    raise ValueError(message)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", default="ai-studio/prototypes/uharte/assets/asset-manifest.json")
    args = parser.parse_args()
    manifest_path = Path(args.manifest).resolve()
    if not manifest_path.is_file():
        fail(f"Manifest not found: {manifest_path}")

    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    if data.get("schemaVersion") != 1:
        fail("schemaVersion must be 1")
    if data.get("game") != "UHARTE":
        fail('game must be "UHARTE"')

    prototype_root = manifest_path.parent.parent
    asset_root_value = data.get("assetRoot")
    if not isinstance(asset_root_value, str) or not asset_root_value.strip():
        fail("assetRoot must be a non-empty relative path")
    asset_root = (prototype_root / asset_root_value).resolve()
    if asset_root != prototype_root and prototype_root not in asset_root.parents:
        fail("assetRoot escapes the UHARTE prototype directory")
    if not asset_root.is_dir():
        fail(f"assetRoot directory does not exist: {asset_root}")

    character = data.get("character")
    if not isinstance(character, dict):
        fail("character section must be an object")
    model = character.get("model")
    if not isinstance(model, str) or not model.strip():
        fail("character.model must be a non-empty relative path")
    model_path = (asset_root / model).resolve()
    if model_path != asset_root and asset_root not in model_path.parents:
        fail("character.model escapes assetRoot")
    optional = character.get("optional", False)
    if not isinstance(optional, bool):
        fail("character.optional must be boolean")
    if model_path.exists():
        if not model_path.is_file() or model_path.stat().st_size == 0:
            fail(f"Character model exists but is not a non-empty file: {model_path}")
        print(f"PASS character model: {model_path.relative_to(prototype_root)} ({model_path.stat().st_size} bytes)")
    elif optional:
        print(f"WARN optional character model absent; runtime fallback must remain enabled: {model_path}")
    else:
        fail(f"Required character model is missing: {model_path}")

    animations = character.get("animations", [])
    if not isinstance(animations, list) or not all(isinstance(x, str) and x for x in animations):
        fail("character.animations must be an array of non-empty strings")
    if len(animations) != len(set(animations)):
        fail("character.animations contains duplicate names")

    environment = data.get("environment", {})
    planned = environment.get("plannedAssets", [])
    if not isinstance(planned, list):
        fail("environment.plannedAssets must be an array")
    seen = set()
    allowed_status = {"procedural", "planned", "source-ready", "validated", "integrated", "blocked"}
    for index, item in enumerate(planned):
        if not isinstance(item, dict):
            fail(f"plannedAssets[{index}] must be an object")
        asset_id = item.get("id")
        if not isinstance(asset_id, str) or not asset_id:
            fail(f"plannedAssets[{index}].id must be a non-empty string")
        if asset_id in seen:
            fail(f"Duplicate planned asset id: {asset_id}")
        seen.add(asset_id)
        if item.get("status") not in allowed_status:
            fail(f"Unsupported status for {asset_id}: {item.get('status')!r}")
        if not isinstance(item.get("type"), str) or not item["type"]:
            fail(f"plannedAssets[{index}].type must be a non-empty string")

    provenance = data.get("provenance")
    if not isinstance(provenance, dict):
        fail("provenance section must be an object")
    for key in ("workflow", "note"):
        if not isinstance(provenance.get(key), str) or not provenance[key].strip():
            fail(f"provenance.{key} must be a non-empty string")

    print(f"PASS UHARTE asset manifest: {len(planned)} planned environment assets; {len(animations)} character animation labels")
    print("NOTE This check validates metadata and paths only; it does not validate GLB geometry, rigging, licenses, browser loading or device performance.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (ValueError, json.JSONDecodeError) as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        raise SystemExit(1)
