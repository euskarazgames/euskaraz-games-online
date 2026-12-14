#!/usr/bin/env python3
"""Validate the binary container and essential glTF structures of a generated GLB."""
import json
import struct
import sys
from pathlib import Path


def main(filename):
    path = Path(filename)
    raw = path.read_bytes()
    if len(raw) < 20:
        raise ValueError("GLB is too small")
    magic, version, declared_length = struct.unpack_from("<4sII", raw, 0)
    if magic != b"glTF" or version != 2:
        raise ValueError("not a glTF 2.0 binary")
    if declared_length != len(raw):
        raise ValueError(f"header length {declared_length} != actual {len(raw)}")

    chunk_length, chunk_type = struct.unpack_from("<I4s", raw, 12)
    if chunk_type != b"JSON" or 20 + chunk_length > len(raw):
        raise ValueError("missing or invalid JSON chunk")
    gltf = json.loads(raw[20:20 + chunk_length].decode("utf-8").rstrip(" \\t\\r\\n\\0"))

    meshes = gltf.get("meshes", [])
    nodes = gltf.get("nodes", [])
    skins = gltf.get("skins", [])
    animations = gltf.get("animations", [])
    if not meshes:
        raise ValueError("export contains no meshes")
    if not nodes:
        raise ValueError("export contains no nodes")
    if not skins:
        raise ValueError("export contains no skin/armature")
    if not animations:
        raise ValueError("export contains no animation clips")

    triangle_count = 0
    for mesh in meshes:
        for primitive in mesh.get("primitives", []):
            accessor_index = primitive.get("indices")
            if accessor_index is not None:
                triangle_count += gltf["accessors"][accessor_index]["count"] // 3
            else:
                position_index = primitive.get("attributes", {}).get("POSITION")
                if position_index is not None:
                    triangle_count += gltf["accessors"][position_index]["count"] // 3
    if triangle_count > 50000:
        raise ValueError(f"triangle budget exceeded: {triangle_count} > 50000")

    names = [clip.get("name", "") for clip in animations]
    print(
        f"GLB OK: {path.stat().st_size} bytes, {len(meshes)} meshes, "
        f"{len(nodes)} nodes, {len(skins)} skins, {len(animations)} clips, "
        f"~{triangle_count} triangles; clips={names}"
    )


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("usage: validate_glb.py path/to/model.glb")
    try:
        main(sys.argv[1])
    except (ValueError, KeyError, IndexError, json.JSONDecodeError, struct.error) as exc:
        print(f"GLB validation failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
