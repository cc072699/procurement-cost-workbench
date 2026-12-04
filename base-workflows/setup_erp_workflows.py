import json
import os
import shutil
import subprocess
import time
from pathlib import Path

ROOT = Path(r"C:\Users\陈超华\Documents\ChatGPT\采购分析表单")
OUT = ROOT / "build" / "erp-autosync-20261125"
NODE = os.environ.get("CODEX_NODE") or shutil.which("node") or "D:/APP/Node.js/node.exe"
CLI = "D:/Tools/npm/node_modules/@larksuite/cli/scripts/run.js"
BASE = "NdD9bgR5RagNars9q7hcB3pRnkb"

# ERP备料原始记录 field IDs
F_RAW = {
    "demand_id": "fldgbrtAFY",
    "order_src": "fldb5MWvCD",
    "product": "fldnWhSFXZ",
    "merchandiser": "fldo8GmBEU",
    "delivery_date": "fldhRFFXuH",
    "main_aux": "fldf5tXsxw",
    "color": "fldUsXgQX1",
    "spec": "fldvxeNBXx",
    "unit": "fld6qTh6u6",
    "remark": "fldAjyXKB5",
    "prep_link": "fldyVYRyMz",
    "purchase_link": "fld9uRrVwl",
    # helper formulas
    "order_std": "fldhUgzRig",
    "mat_std": "fldKh6qald",
    "category_std": "fldTEvc98C",
    "unit_hint": "fldN4zkBmL",
    "bought_flag": "fldRzSS4HT",
    "internal_no": "fld1KYwnzv",
    "alloc_id": "fldL5Bligp",
    "spec_std": "fldbixbPBw",
    "prep_key": "fldMT52jBT",
    "alloc_reason": "fldtp1lpIN",
}
F_PREP_ORDER_LINK = "fldYVfIKTd"


def run(args, payload=None):
    cmd = [NODE, CLI, *args, "--profile", "huili-customer", "--as", "user", "--format", "json"]
    tmp = None
    if payload is not None:
        tmp = OUT / "_tmp_wf.json"
        tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
        cmd += ["--json", "@" + str(tmp)]
    env = os.environ.copy()
    env["LARKSUITE_CLI_NO_UPDATE_NOTIFIER"] = "1"
    env["LARKSUITE_CLI_NO_SKILLS_NOTIFIER"] = "1"
    cp = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, text=True, encoding="utf-8", timeout=120)
    if tmp and tmp.exists():
        tmp.unlink()
    out = cp.stdout or cp.stderr
    try:
        res = json.loads(out[out.index("{"):])
    except Exception as exc:
        raise RuntimeError(f"Non-JSON output: {out[:500]} {cp.stderr[:500]}") from exc
    if cp.returncode or res.get("ok") is not True:
        raise RuntimeError(json.dumps(res, ensure_ascii=False))
    return res["data"]


def ref(val, table_name=None):
    item = {"value_type": "ref", "value": val}
    if table_name:
        item["extra_info"] = {"table_name": table_name}
    return [item]


def prep_add_step(step_id, title, category_name, order_ref_item=None):
    fvs = [
        {"field_name": "备料组ID", "value": ref(f"$.source.{F_RAW['prep_key']}")},
        {"field_name": "物料名称", "value": ref(f"$.source.{F_RAW['mat_std']}")},
        {"field_name": "颜色", "value": ref(f"$.source.{F_RAW['color']}")},
        {"field_name": "采购规格", "value": ref(f"$.source.{F_RAW['spec_std']}")},
        {"field_name": "标准单位", "value": ref(f"$.source.{F_RAW['unit']}")},
        {"field_name": "费用类别", "value": [{"value_type": "option", "value": {"name": category_name}}]},
        {"field_name": "原主辅标签", "value": ref(f"$.source.{F_RAW['main_aux']}")},
        {"field_name": "规格明细", "value": ref(f"$.source.{F_RAW['spec']}")},
        {"field_name": "单位提示", "value": ref(f"$.source.{F_RAW['unit_hint']}")},
        {"field_name": "原始明细", "value": ref("$.source.record", "ERP备料原始记录")},
    ]
    if order_ref_item is not None:
        fvs.append({"field_name": "所属订单", "value": [order_ref_item]})
    return {
        "id": step_id,
        "type": "AddRecordAction",
        "title": title,
        "next": None,
        "data": {
            "table_name": "备料清单",
            "field_values": fvs,
        },
    }


def category_switch_steps(prefix, order_ref_item=None):
    sw_id = f"{prefix}_cat"
    id_main = f"{prefix}_main"
    id_aux = f"{prefix}_aux"
    id_other = f"{prefix}_other"
    def cond(val):
        return {
            "conjunction": "or",
            "conditions": [{
                "conjunction": "and",
                "conditions": [{
                    "left_value": {"value_type": "ref", "value": f"$.source.{F_RAW['category_std']}"},
                    "operator": "is",
                    "right_value": [{"value_type": "text", "value": val}],
                }],
            }],
        }
    sw = {
        "id": sw_id,
        "type": "SwitchBranch",
        "title": "按费用类别建备料",
        "next": None,
        "children": {
            "links": [
                {"kind": "case", "to": id_main, "label": "branch_1", "desc": "主料"},
                {"kind": "case", "to": id_aux, "label": "branch_2", "desc": "辅料"},
                {"kind": "case", "to": id_other, "label": "branch_3", "desc": "待分类"},
            ]
        },
        "data": {
            "mode": "exclusive",
            "no_match_action": "fail",
            "child_branch_list": [
                {"name": "主料", "condition": cond("主料")},
                {"name": "辅料", "condition": cond("辅料")},
                {"name": "待分类", "condition": cond("待分类")},
            ],
        },
    }
    return [
        sw,
        prep_add_step(id_main, "新建主料备料组", "主料", order_ref_item),
        prep_add_step(id_aux, "新建辅料备料组", "辅料", order_ref_item),
        prep_add_step(id_other, "新建待分类备料组", "待分类", order_ref_item),
    ]


def build_wf1():
    ts = str(int(time.time()))
    steps = [
        {
            "id": "source",
            "type": "AddRecordTrigger",
            "title": "新增有订单的ERP备料行",
            "next": "find_order",
            "data": {
                "table_name": "ERP备料原始记录",
                "watched_field_name": "需求ID",
                "trigger_control_list": [
                    "pasteUpdate",
                    "automationBatchUpdate",
                    "syncUpdate",
                    "appendImport",
                    "openAPIBatchUpdate",
                ],
                "condition_list": [{
                    "conjunction": "and",
                    "conditions": [
                        {"field_name": "ERP订单号标准值", "operator": "isNotEmpty", "value": []},
                        {"field_name": "所属备料组", "operator": "isEmpty", "value": []},
                    ],
                }],
            },
        },
        {
            "id": "find_order",
            "type": "FindRecordAction",
            "title": "按ERP订单号查找订单总览",
            "next": "check_order",
            "data": {
                "table_name": "订单总览",
                "field_names": ["ERP订单号", "款式名称"],
                "should_proceed_when_no_results": True,
                "filter_info": {
                    "conjunction": "and",
                    "conditions": [{
                        "field_name": "ERP订单号",
                        "operator": "is",
                        "value": ref(f"$.source.{F_RAW['order_std']}"),
                    }],
                },
            },
        },
        {
            "id": "check_order",
            "type": "IfElseBranch",
            "title": "判断订单是否已存在",
            "next": None,
            "children": {
                "links": [
                    {"kind": "if_true", "to": "add_order", "label": "new_order", "desc": "订单不存在"},
                    {"kind": "if_false", "to": "find_prep", "label": "existing_order", "desc": "订单已存在"},
                ]
            },
            "data": {
                "condition": {
                    "conjunction": "or",
                    "conditions": [{
                        "conjunction": "and",
                        "conditions": [{
                            "left_value": {"value_type": "ref", "value": "$.find_order.recordNum"},
                            "operator": "is",
                            "right_value": [{"value_type": "number", "value": 0}],
                        }],
                    }],
                }
            },
        },
        {
            "id": "add_order",
            "type": "AddRecordAction",
            "title": "新建订单总览",
            "next": "new_ord_prep_cat",
            "data": {
                "table_name": "订单总览",
                "field_values": [
                    {"field_name": "ERP订单号", "value": ref(f"$.source.{F_RAW['order_std']}")},
                    {"field_name": "款式名称", "value": ref(f"$.source.{F_RAW['product']}")},
                    {"field_name": "跟单员", "value": ref(f"$.source.{F_RAW['merchandiser']}")},
                    {"field_name": "货期", "value": ref(f"$.source.{F_RAW['delivery_date']}")},
                ],
            },
        },
        *category_switch_steps(
            "new_ord_prep",
            order_ref_item={"value_type": "ref", "value": "$.add_order.record", "extra_info": {"table_name": "订单总览"}},
        ),
        {
            "id": "find_prep",
            "type": "FindRecordAction",
            "title": "按备料组键查找备料清单",
            "next": "check_prep",
            "data": {
                "table_name": "备料清单",
                "field_names": ["备料组ID", "物料名称"],
                "should_proceed_when_no_results": True,
                "filter_info": {
                    "conjunction": "and",
                    "conditions": [{
                        "field_name": "备料组ID",
                        "operator": "is",
                        "value": ref(f"$.source.{F_RAW['prep_key']}"),
                    }],
                },
            },
        },
        {
            "id": "check_prep",
            "type": "IfElseBranch",
            "title": "判断备料组是否已存在",
            "next": None,
            "children": {
                "links": [
                    {"kind": "if_true", "to": "link_prep", "label": "existing_prep", "desc": "备料组已存在"},
                    {"kind": "if_false", "to": "ex_ord_prep_cat", "label": "new_prep", "desc": "新建备料组"},
                ]
            },
            "data": {
                "condition": {
                    "conjunction": "or",
                    "conditions": [{
                        "conjunction": "and",
                        "conditions": [{
                            "left_value": {"value_type": "ref", "value": "$.find_prep.recordNum"},
                            "operator": "isGreater",
                            "right_value": [{"value_type": "number", "value": 0}],
                        }],
                    }],
                }
            },
        },
        {
            "id": "link_prep",
            "type": "SetRecordAction",
            "title": "关联到已有备料组",
            "next": None,
            "data": {
                "table_name": "ERP备料原始记录",
                "max_set_record_num": 1,
                "ref_info": {"step_id": "source"},
                "filter_info": None,
                "field_values": [{
                    "field_name": "所属备料组",
                    "value": [{"value_type": "ref", "value": "$.find_prep.firstfieldsRecord", "extra_info": {"table_name": "备料清单"}}],
                }],
            },
        },
        *category_switch_steps(
            "ex_ord_prep",
            order_ref_item={"value_type": "ref", "value": "$.find_order.firstfieldsRecord", "extra_info": {"table_name": "订单总览"}},
        ),
    ]
    return {
        "client_token": f"erp_wf1_{ts}",
        "title": "ERP备料自动建单与归组（有订单）",
        "steps": steps,
    }


def build_wf2():
    ts = str(int(time.time()))
    steps = [
        {
            "id": "source",
            "type": "AddRecordTrigger",
            "title": "新增无订单的ERP备料行",
            "next": "no_ord_prep_cat",
            "data": {
                "table_name": "ERP备料原始记录",
                "watched_field_name": "需求ID",
                "trigger_control_list": [
                    "pasteUpdate",
                    "automationBatchUpdate",
                    "syncUpdate",
                    "appendImport",
                    "openAPIBatchUpdate",
                ],
                "condition_list": [{
                    "conjunction": "and",
                    "conditions": [
                        {"field_name": "ERP订单号标准值", "operator": "isEmpty", "value": []},
                        {"field_name": "所属备料组", "operator": "isEmpty", "value": []},
                    ],
                }],
            },
        },
        *category_switch_steps("no_ord_prep", order_ref_item=None),
    ]
    return {
        "client_token": f"erp_wf2_{ts}",
        "title": "ERP备料自动归组（无订单）",
        "steps": steps,
    }


def build_wf3():
    ts = str(int(time.time()))
    steps = [
        {
            "id": "source",
            "type": "ChangeRecordTrigger",
            "title": "ERP备料归组后已购触发",
            "next": "add_purchase",
            "data": {
                "table_name": "ERP备料原始记录",
                "trigger_control_list": [
                    "pasteUpdate",
                    "automationBatchUpdate",
                    "syncUpdate",
                    "appendImport",
                ],
                "condition_list": [{
                    "conjunction": "and",
                    "conditions": [
                        {"field_name": "所属备料组", "operator": "isNotEmpty", "value": []},
                        {"field_name": "ERP已购状态", "operator": "is", "value": [{"value_type": "text", "value": "已购"}]},
                        {"field_name": "关联采购记录", "operator": "isEmpty", "value": []},
                    ],
                }],
            },
        },
        {
            "id": "add_purchase",
            "type": "AddRecordAction",
            "title": "生成ERP采购记录",
            "next": "add_alloc",
            "data": {
                "table_name": "采购记录",
                "field_values": [
                    {"field_name": "内部记录号", "value": ref(f"$.source.{F_RAW['internal_no']}")},
                    {"field_name": "原始记录", "value": ref("$.source.record", "ERP备料原始记录")},
                    {"field_name": "源需求ID", "value": ref(f"$.source.{F_RAW['demand_id']}")},
                    {"field_name": "备注", "value": ref(f"$.source.{F_RAW['remark']}")},
                ],
            },
        },
        {
            "id": "add_alloc",
            "type": "AddRecordAction",
            "title": "生成ERP费用归集",
            "next": None,
            "data": {
                "table_name": "费用归集",
                "field_values": [
                    {"field_name": "归集ID", "value": ref(f"$.source.{F_RAW['alloc_id']}")},
                    {"field_name": "金额方式", "value": [{"value_type": "option", "value": {"id": "opt9fQPFe4", "name": "单订单全额"}}]},
                    {"field_name": "对应备料", "value": ref(f"$.source.{F_RAW['prep_link']}", "ERP备料原始记录")},
                    {"field_name": "关联采购", "value": ref("$.add_purchase.record", "采购记录")},
                    {"field_name": "分摊已确认", "value": [{"value_type": "boolean", "value": True}]},
                    {"field_name": "分摊依据", "value": ref(f"$.source.{F_RAW['alloc_reason']}")},
                ],
            },
        },
    ]
    return {
        "client_token": f"erp_wf3_{ts}",
        "title": "ERP已购自动生成采购与归集",
        "steps": steps,
    }


def main():
    existing = {w["title"]: w["workflow_id"] for w in run(["base", "+workflow-list", "--base-token", BASE])["items"]}
    created = {}
    for name, builder in [("wf1", build_wf1), ("wf2", build_wf2), ("wf3", build_wf3)]:
        body = builder()
        (OUT / f"{name}.json").write_text(json.dumps(body, ensure_ascii=False, indent=2), encoding="utf-8")
        if body["title"] in existing:
            wid = existing[body["title"]]
            print(f"Already exists: {body['title']} -> {wid}")
        else:
            res = run(["base", "+workflow-create", "--base-token", BASE], body)
            wid = res["workflow_id"]
            print(f"Created: {body['title']} -> {wid}")
            run(["base", "+workflow-enable", "--base-token", BASE, "--workflow-id", wid])
            print(f"Enabled: {wid}")
        created[name] = {"title": body["title"], "workflow_id": wid}
    (OUT / "erp-workflows.json").write_text(json.dumps(created, ensure_ascii=False, indent=2), encoding="utf-8")
    print("ALL DONE:", json.dumps(created, ensure_ascii=False))


if __name__ == "__main__":
    main()
