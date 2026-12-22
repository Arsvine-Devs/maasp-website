"""VRMA humanoid animation retargeter (supports multiple named clips + 30 finger bones)."""

from __future__ import annotations

import json
import math
import struct
from pathlib import Path
from typing import Any

import numpy as np

from .pmx import quat_conj, quat_from_z, quat_mul, quat_norm
from .textures import GlbBuilder

VRMA_TO_JOINT: dict[str, str] = {
    "hips": "hips",
    "spine": "spine",
    "chest": "spine1",
    "upperChest": "chest",
    "neck": "neck",
    "head": "head",
    "leftShoulder": "leftShoulder",
    "leftUpperArm": "leftUpperArm",
    "leftLowerArm": "leftLowerArm",
    "leftHand": "leftHand",
    "rightShoulder": "rightShoulder",
    "rightUpperArm": "rightUpperArm",
    "rightLowerArm": "rightLowerArm",
    "rightHand": "rightHand",
    "leftUpperLeg": "leftThigh",
    "leftLowerLeg": "leftKnee",
    "leftFoot": "leftAnkle",
    "rightUpperLeg": "rightThigh",
    "rightLowerLeg": "rightKnee",
    "rightFoot": "rightAnkle",
    # Left fingers (15 bones)
    "leftThumbMetacarpal": "leftThumb0",
    "leftThumbProximal": "leftThumb1",
    "leftThumbDistal": "leftThumb2",
    "leftIndexProximal": "leftIndex1",
    "leftIndexIntermediate": "leftIndex2",
    "leftIndexDistal": "leftIndex3",
    "leftMiddleProximal": "leftMiddle1",
    "leftMiddleIntermediate": "leftMiddle2",
    "leftMiddleDistal": "leftMiddle3",
    "leftRingProximal": "leftRing1",
    "leftRingIntermediate": "leftRing2",
    "leftRingDistal": "leftRing3",
    "leftLittleProximal": "leftPinky1",
    "leftLittleIntermediate": "leftPinky2",
    "leftLittleDistal": "leftPinky3",
    # Right fingers (15 bones)
    "rightThumbMetacarpal": "rightThumb0",
    "rightThumbProximal": "rightThumb1",
    "rightThumbDistal": "rightThumb2",
    "rightIndexProximal": "rightIndex1",
    "rightIndexIntermediate": "rightIndex2",
    "rightIndexDistal": "rightIndex3",
    "rightMiddleProximal": "rightMiddle1",
    "rightMiddleIntermediate": "rightMiddle2",
    "rightMiddleDistal": "rightMiddle3",
    "rightRingProximal": "rightRing1",
    "rightRingIntermediate": "rightRing2",
    "rightRingDistal": "rightRing3",
    "rightLittleProximal": "rightPinky1",
    "rightLittleIntermediate": "rightPinky2",
    "rightLittleDistal": "rightPinky3",
}

_LEFT_ARM_AND_FINGER_BONES = {
    "leftUpperArm",
    "leftLowerArm",
    "leftHand",
    "leftThumbMetacarpal",
    "leftThumbProximal",
    "leftThumbDistal",
    "leftIndexProximal",
    "leftIndexIntermediate",
    "leftIndexDistal",
    "leftMiddleProximal",
    "leftMiddleIntermediate",
    "leftMiddleDistal",
    "leftRingProximal",
    "leftRingIntermediate",
    "leftRingDistal",
    "leftLittleProximal",
    "leftLittleIntermediate",
    "leftLittleDistal",
}

_RIGHT_ARM_AND_FINGER_BONES = {
    name.replace("left", "right", 1) for name in _LEFT_ARM_AND_FINGER_BONES
}

_PARENT_VRMA: dict[str, str] = {
    "leftUpperArm": "leftShoulder",
    "leftLowerArm": "leftUpperArm",
    "leftHand": "leftLowerArm",
    "leftThumbMetacarpal": "leftHand",
    "leftThumbProximal": "leftThumbMetacarpal",
    "leftThumbDistal": "leftThumbProximal",
    "leftIndexProximal": "leftHand",
    "leftIndexIntermediate": "leftIndexProximal",
    "leftIndexDistal": "leftIndexIntermediate",
    "leftMiddleProximal": "leftHand",
    "leftMiddleIntermediate": "leftMiddleProximal",
    "leftMiddleDistal": "leftMiddleIntermediate",
    "leftRingProximal": "leftHand",
    "leftRingIntermediate": "leftRingProximal",
    "leftRingDistal": "leftRingIntermediate",
    "leftLittleProximal": "leftHand",
    "leftLittleIntermediate": "leftLittleProximal",
    "leftLittleDistal": "leftLittleIntermediate",
    "rightUpperArm": "rightShoulder",
    "rightLowerArm": "rightUpperArm",
    "rightHand": "rightLowerArm",
    "rightThumbMetacarpal": "rightHand",
    "rightThumbProximal": "rightThumbMetacarpal",
    "rightThumbDistal": "rightThumbProximal",
    "rightIndexProximal": "rightHand",
    "rightIndexIntermediate": "rightIndexProximal",
    "rightIndexDistal": "rightIndexIntermediate",
    "rightMiddleProximal": "rightHand",
    "rightMiddleIntermediate": "rightMiddleProximal",
    "rightMiddleDistal": "rightMiddleIntermediate",
    "rightRingProximal": "rightHand",
    "rightRingIntermediate": "rightRingProximal",
    "rightRingDistal": "rightRingIntermediate",
    "rightLittleProximal": "rightHand",
    "rightLittleIntermediate": "rightLittleProximal",
    "rightLittleDistal": "rightLittleIntermediate",
}


def retarget_vrma_animation(
    gb: GlbBuilder,
    vrma_path: Path,
    bones: list[dict[str, Any]],
    joint_name_to_node: dict[str, int],
    joint_local_t: dict[str, np.ndarray],
    scale: float,
    left_upper_arm_idx: int = 29,
    left_lower_arm_idx: int = 34,
    clip_name: str = "IdleLoop",
) -> dict[str, Any]:
    raw = vrma_path.read_bytes()
    if raw[:4] != b"glTF":
        raise ValueError(f"Expected binary GLB/VRMA file: {vrma_path}")
    jlen = struct.unpack_from("<I", raw, 12)[0]
    g = json.loads(raw[20 : 20 + jlen])
    blob = raw[20 + jlen + 8 :]

    def read_acc(idx: int) -> np.ndarray:
        acc = g["accessors"][idx]
        bv = g["bufferViews"][acc["bufferView"]]
        off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        cnt = acc["count"]
        comps = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[acc["type"]]
        arr = np.frombuffer(blob, dtype=np.float32, count=cnt * comps, offset=off).copy()
        return arr.reshape((cnt, comps)) if comps > 1 else arr

    p_sh = bones[left_upper_arm_idx]["pos"]
    p_el = bones[left_lower_arm_idx]["pos"]
    alpha = math.atan2((p_el[1] - p_sh[1]) * scale, (p_el[0] - p_sh[0]) * scale)

    c_left = quat_from_z(alpha)
    c_right = quat_from_z(-alpha)
    c_id = np.array([0.0, 0.0, 0.0, 1.0], dtype=np.float64)

    def bind_offset(vrma_bone: str) -> np.ndarray:
        if vrma_bone in _LEFT_ARM_AND_FINGER_BONES:
            return c_left
        if vrma_bone in _RIGHT_ARM_AND_FINGER_BONES:
            return c_right
        return c_id

    hb = g["extensions"]["VRMC_vrm_animation"]["humanoid"]["humanBones"]
    node_to_hb = {v["node"]: k for k, v in hb.items()}
    anim = g["animations"][0]

    samplers_out: list[dict[str, Any]] = []
    channels_out: list[dict[str, Any]] = []
    time_acc_cache: dict[int, int] = {}

    for ch in anim["channels"]:
        target = ch["target"]
        vrma_name = node_to_hb.get(target["node"])
        if not vrma_name or vrma_name not in VRMA_TO_JOINT:
            continue
        joint_name = VRMA_TO_JOINT[vrma_name]
        node_idx = joint_name_to_node.get(joint_name)
        if node_idx is None:
            continue

        src_sampler = anim["samplers"][ch["sampler"]]
        in_idx = src_sampler["input"]
        if in_idx not in time_acc_cache:
            times = read_acc(in_idx).astype(np.float32)
            time_acc_cache[in_idx] = gb.add_accessor(times, 5126, "SCALAR", with_minmax=True)
        out_time_acc = time_acc_cache[in_idx]

        path_kind = target["path"]
        vals = read_acc(src_sampler["output"]).astype(np.float64)

        if path_kind == "rotation":
            c_b_conj = quat_conj(bind_offset(vrma_name))
            c_p = bind_offset(_PARENT_VRMA.get(vrma_name, ""))
            out_q = np.zeros_like(vals, dtype=np.float32)
            for k in range(vals.shape[0]):
                out_q[k] = quat_norm(quat_mul(quat_mul(c_p, vals[k]), c_b_conj)).astype(np.float32)
            out_acc = gb.add_accessor(out_q, 5126, "VEC4")
        elif path_kind == "translation" and vrma_name == "hips":
            # Keep hips grounded with subtle natural sway across both cm- and meter-scaled clips.
            raw_delta = vals - vals[0]
            max_abs = float(np.max(np.abs(raw_delta))) if raw_delta.size else 0.0
            gain = 0.01 if max_abs > 0.5 else 0.35
            delta = raw_delta * gain
            delta[:, 0] = np.clip(delta[:, 0], -0.035, 0.035)
            delta[:, 1] = np.clip(delta[:, 1], -0.025, 0.025)
            delta[:, 2] = np.clip(delta[:, 2], -0.035, 0.035)
            out_acc = gb.add_accessor(
                (joint_local_t[joint_name][None, :] + delta).astype(np.float32),
                5126,
                "VEC3",
            )
        else:
            continue

        s_idx = len(samplers_out)
        samplers_out.append(
            {
                "input": out_time_acc,
                "output": out_acc,
                "interpolation": src_sampler.get("interpolation", "LINEAR"),
            }
        )
        channels_out.append({"sampler": s_idx, "target": {"node": node_idx, "path": path_kind}})

    print(
        f"[vrma] embedded {clip_name} ({vrma_path.name}) "
        f"alpha={math.degrees(alpha):.2f}deg channels={len(channels_out)}"
    )
    return {"name": clip_name, "samplers": samplers_out, "channels": channels_out}
