"""Normal & Ember Ashley bone maps, morph tables, material builders, and sword attachment."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

from .glb import (
    SCALE,
    GlbBuilder,
    assemble_character_glb,
    load_dx_normal_to_gl,
    load_emissive_premul,
    load_flame_rgba,
    load_mra_to_orm,
    load_resized_rgba,
    should_skip_coat_buttons,
)
from .pmx import parse_pmx

KEEP_BONES: dict[int, str] = {
    0: "root",
    12: "hips",
    13: "lowerBody",
    14: "spine",
    15: "spine1",
    16: "chest",
    17: "neck",
    18: "head",
    20: "leftEye",
    22: "rightEye",
    25: "leftShoulder",
    29: "leftUpperArm",
    34: "leftLowerArm",
    40: "leftHand",
    58: "rightShoulder",
    62: "rightUpperArm",
    67: "rightLowerArm",
    73: "rightHand",
    49: "leftThigh",
    51: "leftKnee",
    54: "leftAnkle",
    82: "rightThigh",
    84: "rightKnee",
    87: "rightAnkle",
    # Left fingers
    105: "leftIndex1",
    106: "leftIndex2",
    107: "leftIndex3",
    109: "leftMiddle1",
    110: "leftMiddle2",
    111: "leftMiddle3",
    113: "leftPinky1",
    114: "leftPinky2",
    115: "leftPinky3",
    117: "leftRing1",
    118: "leftRing2",
    119: "leftRing3",
    121: "leftThumb0",
    122: "leftThumb1",
    123: "leftThumb2",
    # Right fingers
    125: "rightIndex1",
    126: "rightIndex2",
    127: "rightIndex3",
    129: "rightMiddle1",
    130: "rightMiddle2",
    131: "rightMiddle3",
    133: "rightPinky1",
    134: "rightPinky2",
    135: "rightPinky3",
    137: "rightRing1",
    138: "rightRing2",
    139: "rightRing3",
    141: "rightThumb0",
    142: "rightThumb1",
    143: "rightThumb2",
    # Dynamic hair & ribbon spring bones
    1260: "spring_hair_bang_c",
    1272: "spring_hair_bang_r1",
    1273: "spring_hair_bang_l1",
    1279: "spring_hair_bang_r2",
    1262: "spring_hair_top_1",
    1275: "spring_hair_top_2",
    1249: "spring_hair_side_r1",
    1253: "spring_hair_side_r2",
    1261: "spring_hair_side_l1",
    1274: "spring_hair_side_l2",
    1282: "spring_hair_side_l3",
    1283: "spring_hair_side_l4",
    1285: "spring_hair_side_r3",
    1286: "spring_hair_side_r4",
    1247: "spring_hair_back_1",
    1248: "spring_hair_back_2",
    1327: "spring_hair_twin_l1",
    1329: "spring_hair_twin_l2",
    1328: "spring_hair_twin_r1",
    1330: "spring_hair_twin_r2",
    244: "spring_bow_l1",
    246: "spring_bow_l2",
    245: "spring_bow_r1",
    247: "spring_bow_r2",
    256: "spring_ribbon_l1",
    258: "spring_ribbon_l2",
    257: "spring_ribbon_r1",
    259: "spring_ribbon_r2",
}

SKIP_MATERIALS = {25, 26, 27, 30, 31, 32, 33, 34}
FACE_MATERIALS = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 35}

BAKE_MORPHS: dict[int, float] = {74: 0.15, 75: 0.15, 1: 0.12, 2: 0.12}
BLINK_MORPHS: dict[int, float] = {31: 1.0, 32: 1.0}
SMILE_MORPHS: dict[int, float] = {74: 1.0, 75: 1.0, 46: 0.25, 47: 0.25}

KEEP_BONES_EMBER: dict[int, str] = {
    0: "root",
    3: "hips",
    10: "lowerBody",
    11: "spine",
    12: "spine1",
    13: "chest",
    35: "neck",
    36: "head",
    38: "leftEye",
    46: "rightEye",
    57: "leftShoulder",
    59: "leftUpperArm",
    64: "leftLowerArm",
    69: "leftHand",
    92: "rightShoulder",
    94: "rightUpperArm",
    99: "rightLowerArm",
    104: "rightHand",
    # Weighted MMD D-bones (127..134 are zero-vertex IK control bones).
    136: "leftThigh",
    138: "leftKnee",
    144: "leftAnkle",
    147: "rightThigh",
    149: "rightKnee",
    155: "rightAnkle",
    # Left fingers
    71: "leftThumb0",
    72: "leftThumb1",
    73: "leftThumb2",
    74: "leftIndex1",
    75: "leftIndex2",
    76: "leftIndex3",
    77: "leftMiddle1",
    78: "leftMiddle2",
    79: "leftMiddle3",
    80: "leftRing1",
    81: "leftRing2",
    82: "leftRing3",
    83: "leftPinky1",
    84: "leftPinky2",
    85: "leftPinky3",
    # Right fingers
    106: "rightThumb0",
    107: "rightThumb1",
    108: "rightThumb2",
    109: "rightIndex1",
    110: "rightIndex2",
    111: "rightIndex3",
    112: "rightMiddle1",
    113: "rightMiddle2",
    114: "rightMiddle3",
    115: "rightRing1",
    116: "rightRing2",
    117: "rightRing3",
    118: "rightPinky1",
    119: "rightPinky2",
    120: "rightPinky3",
    # Earrings & hair spring bones
    162: "spring_earring_l1",
    163: "spring_earring_l2",
    164: "spring_earring_r1",
    165: "spring_earring_r2",
    272: "spring_hair_bang_c1",
    273: "spring_hair_bang_c2",
    321: "spring_hair_bang_l1",
    322: "spring_hair_bang_l2",
    329: "spring_hair_bang_l3",
    330: "spring_hair_bang_l4",
    342: "spring_hair_bang_r1",
    355: "spring_hair_bang_c3",
    333: "spring_hair_top_1",
    334: "spring_hair_top_2",
    275: "spring_hair_back_1",
    276: "spring_hair_back_2",
    277: "spring_hair_back_3",
    281: "spring_hair_side_l1",
    282: "spring_hair_side_l2",
    331: "spring_hair_side_l3",
    332: "spring_hair_side_l4",
    265: "spring_hair_side_l5",
    266: "spring_hair_side_l6",
    263: "spring_hair_side_r1",
    264: "spring_hair_side_r2",
    257: "spring_hair_side_r3",
    258: "spring_hair_side_r4",
    268: "spring_hair_side_r5",
    269: "spring_hair_side_r6",
    # 12 representative 2-segment skirt chains (24 joints) for dynamic draping around thighs
    213: "spring_skirt_fl1",
    214: "spring_skirt_fl2",
    215: "spring_skirt_flo1",
    216: "spring_skirt_flo2",
    205: "spring_skirt_sl1",
    206: "spring_skirt_sl2",
    198: "spring_skirt_bl1",
    199: "spring_skirt_bl2",
    228: "spring_skirt_blo1",
    229: "spring_skirt_blo2",
    208: "spring_skirt_bc1",
    209: "spring_skirt_bc2",
    247: "spring_skirt_br1",
    248: "spring_skirt_br2",
    233: "spring_skirt_srb1",
    234: "spring_skirt_srb2",
    241: "spring_skirt_sro1",
    242: "spring_skirt_sro2",
    226: "spring_skirt_srf1",
    227: "spring_skirt_srf2",
    219: "spring_skirt_fro1",
    220: "spring_skirt_fro2",
    203: "spring_skirt_fr1",
    204: "spring_skirt_fr2",
}

_EMBER_SKIRT_CHAINS: tuple[tuple[int, int], ...] = (
    (213, 214),
    (215, 216),
    (205, 206),
    (198, 199),
    (228, 229),
    (208, 209),
    (247, 248),
    (233, 234),
    (241, 242),
    (226, 227),
    (219, 220),
    (203, 204),
)

SKIP_MATERIALS_EMBER = {11, 12, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 36}
# M0 (body skin) has zero facial morph hits; keep it on AshleyBody to avoid morph bloat.
FACE_MATERIALS_EMBER = {1, 2, 3, 4, 5, 32, 33, 34, 35, 37}

BAKE_MORPHS_EMBER: dict[int, float] = {53: 0.16, 54: 0.16, 20: 0.18, 21: 0.18, 93: 0.14}
BLINK_MORPHS_EMBER: dict[int, float] = {32: 1.0, 33: 1.0}
SMILE_MORPHS_EMBER: dict[int, float] = {93: 0.85, 94: 0.85, 44: 0.40, 45: 0.40}
FIERCE_MORPHS_EMBER: dict[int, float] = {
    17: 0.75,
    18: 0.75,
    53: 0.75,
    54: 0.75,
    75: 0.72,
    65: 0.38,
    104: 0.45,
}
SMIRK_MORPHS_EMBER: dict[int, float] = {20: 0.55, 21: 0.55, 41: 0.50, 42: 0.50, 75: 0.48, 93: 0.85}


def _build_normal_materials(gb: GlbBuilder, ashley_dir: Path) -> dict[int, int]:
    tex_dir = ashley_dir / "tex"
    extra_dir = ashley_dir / "其他"

    t_face = gb.add_texture_png(load_resized_rgba(tex_dir / "颜.png", 1024, False), "face_base")
    t_skin = gb.add_texture_png(load_resized_rgba(tex_dir / "体.png", 512, False), "skin_base")
    t_iris = gb.add_texture_png(load_resized_rgba(tex_dir / "目.png", 1024, True), "iris_base")
    t_eyeshadow = gb.add_texture_png(load_resized_rgba(tex_dir / "目影.png", 256, True), "eyeshadow_base")
    t_eyelight = gb.add_texture_png(load_resized_rgba(tex_dir / "目光.png", 512, True), "eyelight_base")
    t_hair = gb.add_texture_png(load_resized_rgba(tex_dir / "发.png", 1024, False), "hair_base")
    t_hair_n = gb.add_texture_png(load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Hair01_A_N.png", 512), "hair_normal")
    t_hat = gb.add_texture_png(load_resized_rgba(tex_dir / "帽.png", 1024, False), "hat_base")
    t_hat_orm = gb.add_texture_png(load_mra_to_orm(extra_dir / "T_AshleyWorld_Hat01_A_MRA.png", 512), "hat_orm")
    t_hat_n = gb.add_texture_png(load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Hat01_A_N.png", 512), "hat_normal")
    t_coat_a = gb.add_texture_png(load_resized_rgba(tex_dir / "衣.png", 1024, False), "coat_a_base")
    t_coat_a_orm = gb.add_texture_png(load_mra_to_orm(extra_dir / "T_AshleyWorld_Body01_A_MRA.png", 512), "coat_a_orm")
    t_coat_a_n = gb.add_texture_png(load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Body01_A_N.png", 512), "coat_a_normal")
    t_coat_b = gb.add_texture_png(load_resized_rgba(tex_dir / "衣2.png", 1024, True), "coat_b_base")
    t_coat_b_orm = gb.add_texture_png(load_mra_to_orm(extra_dir / "T_AshleyWorld_Body01_B_MRA.png", 512), "coat_b_orm")
    t_coat_b_n = gb.add_texture_png(load_dx_normal_to_gl(extra_dir / "T_AshleyWorld_Body01_B_N.png", 512), "coat_b_normal")

    m_face = gb.add_material({"name": "mat_face", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.88}})
    m_skin = gb.add_material({"name": "mat_skin", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_skin}, "metallicFactor": 0.0, "roughnessFactor": 0.88}})
    m_brows = gb.add_material({"name": "mat_brows", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.85}})
    m_sclera = gb.add_material({"name": "mat_sclera", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.55}})
    m_iris = gb.add_material({"name": "mat_iris", "alphaMode": "MASK", "alphaCutoff": 0.5, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_iris}, "metallicFactor": 0.0, "roughnessFactor": 0.25}})
    m_eyeshadow = gb.add_material({"name": "mat_eyeshadow", "alphaMode": "BLEND", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_eyeshadow}, "baseColorFactor": [1.0, 1.0, 1.0, 0.55], "metallicFactor": 0.0, "roughnessFactor": 0.65}})
    m_eyelight = gb.add_material({"name": "mat_eyelight", "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_eyelight}, "metallicFactor": 0.0, "roughnessFactor": 0.1}})
    m_mouth = gb.add_material({"name": "mat_mouth", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.55}})
    m_hair = gb.add_material({"name": "mat_hair", "doubleSided": True, "normalTexture": {"index": t_hair_n, "scale": 0.5}, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_hair}, "metallicFactor": 0.05, "roughnessFactor": 0.48}})
    m_hat = gb.add_material({"name": "mat_hat", "doubleSided": True, "normalTexture": {"index": t_hat_n, "scale": 0.7}, "occlusionTexture": {"index": t_hat_orm, "strength": 0.8}, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_hat}, "metallicRoughnessTexture": {"index": t_hat_orm}, "metallicFactor": 1.0, "roughnessFactor": 1.0}})
    m_coat_a = gb.add_material({"name": "mat_coat_a", "doubleSided": True, "normalTexture": {"index": t_coat_a_n, "scale": 0.75}, "occlusionTexture": {"index": t_coat_a_orm, "strength": 0.8}, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_coat_a}, "metallicRoughnessTexture": {"index": t_coat_a_orm}, "metallicFactor": 1.0, "roughnessFactor": 1.0}})
    m_coat_b = gb.add_material({"name": "mat_coat_b", "doubleSided": True, "normalTexture": {"index": t_coat_b_n, "scale": 0.75}, "occlusionTexture": {"index": t_coat_b_orm, "strength": 0.8}, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_coat_b}, "metallicRoughnessTexture": {"index": t_coat_b_orm}, "metallicFactor": 1.0, "roughnessFactor": 1.0}})
    m_coat_b_alpha = gb.add_material({"name": "mat_coat_b_alpha", "alphaMode": "MASK", "alphaCutoff": 0.45, "doubleSided": True, "normalTexture": {"index": t_coat_b_n, "scale": 0.75}, "occlusionTexture": {"index": t_coat_b_orm, "strength": 0.8}, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_coat_b}, "metallicRoughnessTexture": {"index": t_coat_b_orm}, "metallicFactor": 1.0, "roughnessFactor": 1.0}})

    return {
        0: m_face, 1: m_skin, 2: m_skin, 3: m_brows, 4: m_sclera, 5: m_iris,
        6: m_eyeshadow, 7: m_eyelight, 8: m_mouth, 9: m_mouth, 10: m_mouth,
        11: m_hair, 12: m_hair, 13: m_hat, 14: m_coat_a, 15: m_coat_b,
        16: m_coat_b, 17: m_coat_b, 18: m_coat_b, 19: m_coat_b, 20: m_coat_b,
        21: m_coat_b, 22: m_coat_b_alpha, 23: m_coat_b_alpha, 24: m_coat_b,
        26: m_coat_b, 27: m_coat_b, 28: m_coat_b, 29: m_coat_b, 35: m_eyeshadow,
    }


def _build_ember_materials(gb: GlbBuilder, ashley_dir: Path) -> dict[int, int]:
    tex_dir = ashley_dir / "tex"

    t_skin = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_skin01_a.png", 1024, False), "ember_skin_base")
    t_skin_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_skin01_fire.png", 1024), "ember_skin_emis")
    t_face = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_face01_a.png", 1024, False), "ember_face_base")
    t_iris = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_pupil01.png", 512, True), "ember_iris_base")
    t_eyelight = gb.add_texture_png(load_resized_rgba(tex_dir / "ashleydefault_pupil01_a_mc.png", 512, True), "ember_eyelight")
    t_eyeshadow = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_eyetrans01_a_d.png", 256, True), "ember_eyeshadow")
    t_skirt = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_body01_a_cbt2.png", 1024, True), "ember_skirt_base")
    t_skirt_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_body01_a_firre.png", 1024), "ember_skirt_emis")
    t_dress = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_body01_b_d_cbt2.png", 1024, True), "ember_dress_base")
    t_dress_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_body01_b_fire.png", 1024), "ember_dress_emis")
    t_nails = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_body01_b.png", 1024, False), "ember_nails_base")
    t_heels_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_body01_b_al.png", 1024), "ember_heels_emis")
    t_feathers = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_body01_c_cbt2.png", 1024, True), "ember_feathers_base")
    t_crown = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_hat01_a.png", 1024, False), "ember_crown_base")
    t_crown_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_hat01_a_al.png", 1024), "ember_crown_emis")
    t_hair = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_hair01_cbt2_t.png", 1024, False), "ember_hair_base")
    t_flame = gb.add_texture_png(load_flame_rgba(tex_dir / "fireall.png", 512), "ember_hair_flame")

    m_skin = gb.add_material({"name": "mat_skin_ember", "emissiveTexture": {"index": t_skin_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_skin}, "metallicFactor": 0.0, "roughnessFactor": 0.86}})
    m_face = gb.add_material({"name": "mat_face", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.88}})
    m_mouth = gb.add_material({"name": "mat_mouth", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.55}})
    m_brows = gb.add_material({"name": "mat_brows", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.85}})
    m_sclera = gb.add_material({"name": "mat_sclera", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_face}, "metallicFactor": 0.0, "roughnessFactor": 0.55}})
    m_iris = gb.add_material({"name": "mat_iris_ember", "alphaMode": "MASK", "alphaCutoff": 0.5, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_iris}, "metallicFactor": 0.0, "roughnessFactor": 0.25}})
    m_eyelight = gb.add_material({"name": "mat_eyelight", "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_eyelight}, "metallicFactor": 0.0, "roughnessFactor": 0.1}})
    m_iris_glow = gb.add_material({"name": "mat_iris_glow", "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_iris}, "metallicFactor": 0.0, "roughnessFactor": 0.1}})
    m_eyeshadow = gb.add_material({"name": "mat_eyeshadow", "alphaMode": "BLEND", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_eyeshadow}, "baseColorFactor": [1.0, 1.0, 1.0, 0.55], "metallicFactor": 0.0, "roughnessFactor": 0.65}})
    m_skirt = gb.add_material({"name": "mat_skirt_ember", "alphaMode": "MASK", "alphaCutoff": 0.4, "doubleSided": True, "emissiveTexture": {"index": t_skirt_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_skirt}, "metallicFactor": 0.1, "roughnessFactor": 0.68}})
    m_dress = gb.add_material({"name": "mat_dress_ember", "alphaMode": "MASK", "alphaCutoff": 0.4, "doubleSided": True, "emissiveTexture": {"index": t_dress_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_dress}, "metallicFactor": 0.15, "roughnessFactor": 0.62}})
    m_nails = gb.add_material({"name": "mat_nails", "pbrMetallicRoughness": {"baseColorTexture": {"index": t_nails}, "metallicFactor": 0.1, "roughnessFactor": 0.5}})
    m_heels = gb.add_material({"name": "mat_heels_ember", "doubleSided": True, "emissiveTexture": {"index": t_heels_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_nails}, "metallicFactor": 0.35, "roughnessFactor": 0.42}})
    m_feathers = gb.add_material({"name": "mat_feathers_ember", "alphaMode": "MASK", "alphaCutoff": 0.35, "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_feathers}, "metallicFactor": 0.35, "roughnessFactor": 0.45}})
    m_crown = gb.add_material({"name": "mat_crown_ember", "doubleSided": True, "emissiveTexture": {"index": t_crown_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_crown}, "metallicFactor": 0.45, "roughnessFactor": 0.42}})
    m_hair = gb.add_material({"name": "mat_hair_ember", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_hair}, "metallicFactor": 0.05, "roughnessFactor": 0.48}})
    m_flame = gb.add_material({"name": "mat_hair_flame", "alphaMode": "BLEND", "doubleSided": True, "pbrMetallicRoughness": {"baseColorTexture": {"index": t_flame}, "metallicFactor": 0.0, "roughnessFactor": 0.1}})

    return {
        0: m_skin, 1: m_face, 2: m_mouth, 3: m_mouth, 4: m_brows, 5: m_sclera,
        6: m_skirt, 7: m_skirt, 8: m_dress, 9: m_dress, 10: m_nails, 13: m_feathers,
        14: m_heels, 15: m_crown, 32: m_iris, 33: m_eyelight, 34: m_iris_glow,
        35: m_eyeshadow, 37: m_eyeshadow, 38: m_hair, 39: m_hair, 40: m_flame, 41: m_flame,
    }


def _attach_ember_sword(
    ashley_dir: Path,
    gb: GlbBuilder,
    meshes: list[dict[str, Any]],
    nodes: list[dict[str, Any]],
    joint_name_to_node: dict[str, int],
    children_map: dict[int, list[int]],
) -> str:
    sword_path = ashley_dir / "熔铁大剑.pmx"
    if not sword_path.exists():
        return "sword=False"

    tex_dir = ashley_dir / "tex"
    spmx = parse_pmx(sword_path)
    spos = spmx["positions"].copy()
    snorm = spmx["normals"].copy()
    suv = spmx["uvs"].copy()
    spos[:, 2] *= -1.0
    spos *= SCALE
    snorm[:, 2] *= -1.0
    sn_len = np.linalg.norm(snorm, axis=1, keepdims=True)
    sn_len[sn_len < 1e-8] = 1.0
    snorm /= sn_len

    m0 = spmx["materials"][0]
    raw_sidx = spmx["indices"][m0["start"] : m0["start"] + m0["count"]]
    stri = raw_sidx.reshape(-1, 3)[:, [0, 2, 1]].reshape(-1)
    sused, sremapped = np.unique(stri, return_inverse=True)

    t_sword = gb.add_texture_png(load_resized_rgba(tex_dir / "t_ashleydefault_sword01_a.png", 1024, False), "ember_sword_base")
    t_sword_e = gb.add_texture_png(load_emissive_premul(tex_dir / "t_ashleydefault_sword01_a_al.png", 1024), "ember_sword_emis")
    m_sword = gb.add_material({"name": "mat_sword_ember", "doubleSided": True, "emissiveTexture": {"index": t_sword_e}, "emissiveFactor": [1.0, 1.0, 1.0], "pbrMetallicRoughness": {"baseColorTexture": {"index": t_sword}, "metallicFactor": 0.65, "roughnessFactor": 0.32}})

    sword_mesh_idx = len(meshes)
    meshes.append(
        {
            "name": "EmberSword",
            "primitives": [
                {
                    "attributes": {
                        "POSITION": gb.add_accessor(spos[sused].astype(np.float32), 5126, "VEC3", target=34962, with_minmax=True),
                        "NORMAL": gb.add_accessor(snorm[sused].astype(np.float32), 5126, "VEC3", target=34962),
                        "TEXCOORD_0": gb.add_accessor(suv[sused].astype(np.float32), 5126, "VEC2", target=34962),
                    },
                    "indices": gb.add_accessor(sremapped.astype(np.uint32), 5125, "SCALAR", target=34963),
                    "material": m_sword,
                }
            ],
        }
    )
    sword_node_idx = len(nodes)
    nodes.append(
        {
            "name": "emberSword",
            "mesh": sword_mesh_idx,
            "translation": [-0.045, -0.035, 0.012],
        }
    )
    children_map.setdefault(joint_name_to_node["rightHand"], []).append(sword_node_idx)
    return "sword=True"


def build_glb(
    ashley_dir: Path,
    out_glb: Path,
    vrma_path: Path | None,
    *,
    vrma_clips: list[tuple[str, Path]] | None = None,
) -> None:
    pmx = parse_pmx(ashley_dir / "ashley.pmx")
    skip_mats = set(SKIP_MATERIALS)
    if should_skip_coat_buttons(pmx):
        skip_mats.add(29)
    assemble_character_glb(
        pmx,
        out_glb,
        vrma_path,
        vrma_clips=vrma_clips,
        keep_bones=KEEP_BONES,
        face_materials=FACE_MATERIALS,
        skip_mats=skip_mats,
        bake_morphs=BAKE_MORPHS,
        morph_table=[("blink", BLINK_MORPHS), ("smile", SMILE_MORPHS)],
        pmx_mat_map_fn=lambda gb: _build_normal_materials(gb, ashley_dir),
        scene_name="AshleyScene",
        root_name="Ashley",
        skin_name="AshleySkin",
        left_upper_arm_idx=29,
        left_lower_arm_idx=34,
    )


def _make_ember_skirt_remapper(pmx: dict[str, Any]):
    import math

    bones = pmx["bones"]
    # Compute hip center in PMX glTF-scaled coordinates (before normalization).
    hips_pos = bones[3]["pos"]
    hx, hz = hips_pos[0] * SCALE, -hips_pos[2] * SCALE

    chain_anchors: list[tuple[float, int, int]] = []
    for upper_id, lower_id in _EMBER_SKIRT_CHAINS:
        bp = bones[upper_id]["pos"]
        az = math.atan2(bp[0] * SCALE - hx, -bp[2] * SCALE - hz)
        chain_anchors.append((az, upper_id, lower_id))

    # Measure normalized y threshold using raw model bounds
    ys = pmx["positions"][:, 1] * SCALE
    min_y, max_y = float(ys.min()), float(ys.max())
    norm_s = 1.86 / max(max_y - min_y, 1e-4)

    remapped_count = 0

    def remap_fn(_bi: int, bone: dict[str, Any]) -> int | None:
        nonlocal remapped_count
        name = bone["name"]
        if "裙" not in name:
            return None
        bp = bone["pos"]
        az = math.atan2(bp[0] * SCALE - hx, -bp[2] * SCALE - hz)
        norm_y = (bp[1] * SCALE - min_y) * norm_s
        best = min(
            chain_anchors,
            key=lambda item: abs(math.atan2(math.sin(az - item[0]), math.cos(az - item[0]))),
        )
        remapped_count += 1
        return best[1] if norm_y >= 1.06 else best[2]

    return remap_fn, lambda: remapped_count


def build_glb_ember(
    ashley_dir: Path,
    out_glb: Path,
    vrma_path: Path | None,
    *,
    vrma_clips: list[tuple[str, Path]] | None = None,
) -> None:
    pmx = parse_pmx(ashley_dir / "厄什莉.pmx")
    skirt_remap_fn, get_remapped_count = _make_ember_skirt_remapper(pmx)
    assemble_character_glb(
        pmx,
        out_glb,
        vrma_path,
        vrma_clips=vrma_clips,
        keep_bones=KEEP_BONES_EMBER,
        face_materials=FACE_MATERIALS_EMBER,
        skip_mats=SKIP_MATERIALS_EMBER,
        bake_morphs=BAKE_MORPHS_EMBER,
        morph_table=[
            ("blink", BLINK_MORPHS_EMBER),
            ("smile", SMILE_MORPHS_EMBER),
            ("fierce", FIERCE_MORPHS_EMBER),
            ("smirk", SMIRK_MORPHS_EMBER),
        ],
        pmx_mat_map_fn=lambda gb: _build_ember_materials(gb, ashley_dir),
        scene_name="AshleyEmberScene",
        root_name="AshleyEmber",
        skin_name="AshleyEmberSkin",
        left_upper_arm_idx=59,
        left_lower_arm_idx=64,
        extra_meta="form=ember",
        custom_remap_fn=skirt_remap_fn,
        attach_fn=lambda gb, meshes, nodes, joints, kids: _attach_ember_sword(
            ashley_dir, gb, meshes, nodes, joints, kids
        ),
    )
    print(f"[skirt] remapped {get_remapped_count()} unkept Ember skirt bones onto 12 chains")
