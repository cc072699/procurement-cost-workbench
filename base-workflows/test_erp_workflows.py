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

TABLES = {
    "raw": "tblnJKvYjBMp6qDk",
    "orders": "tbl1gQtOSenv7QiT",
    "prep": "tblYfCSCQwbAONDm",
    "purchase": "tblavYfkeoGxQ4aH",
    "alloc": "tblKtq0yQ3KOXbBb",
    "header": "tblp6uvnRW4mjw8w",
}


def run(args, payload=None):
    cmd = [NODE, CLI, *args, "--profile", "huili-customer", "--as", "user", "--format", "json"]
    tmp = None
    if payload is not None:
        tmp = OUT / "_tmp_test.json"
        tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        cmd += ["--json", "@" + str(tmp)]
    env = os.environ.copy()
    env["LARKSUITE_CLI_NO_UPDATE_NOTIFIER"] = "1"
    env["LARKSUITE_CLI_NO_SKILLS_NOTIFIER"] = "1"
    cp = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, text=True, encoding="utf-8", timeout=120)
    if tmp and tmp.exists():
        tmp.unlink()
    out = cp.stdout or cp.stderr
    res = json.loads(out[out.index("{"):])
    if cp.returncode or res.get("ok") is not True:
        raise RuntimeError(json.dumps(res, ensure_ascii=False))
    return res["data"]


def counts():
    ts = run(["base", "+table-list", "--base-token", BASE])["tables"]
    return {t["name"]: t["records_count"] for t in ts}


def get_rows(table_key, fields):
    args = ["base", "+record-list", "--base-token", BASE, "--table-id", TABLES[table_key]]
    for f in fields:
        args += ["--field-id", f]
    data = run(args)
    out = []
    fnames = data.get("fields") or []
    for rid, vals in zip(data.get("record_id_list") or [], data.get("data") or []):
        row = {"record_id": rid}
        for fn, v in zip(fnames, vals):
            row[fn] = v
        out.append(row)
    return out


def cleanup_all():
    for k in ("alloc", "purchase", "header", "raw", "prep", "orders"):
        while True:
            data = run(["base", "+record-list", "--base-token", BASE, "--table-id", TABLES[k], "--limit", "200"])
            ids = data.get("record_id_list") or []
            if not ids:
                break
            run(["base", "+record-delete", "--base-token", BASE, "--table-id", TABLES[k], "--yes"], {"record_id_list": ids})
            if not data.get("has_more"):
                break
    time.sleep(2)
    c = counts()
    print("After cleanup counts:", json.dumps(c, ensure_ascii=False), flush=True)
    for name in ("ERP备料原始记录", "备料清单", "订单总览", "采购记录", "费用归集", "采购单据"):
        assert c[name] == 0, f"Not clean: {c}"


def wait_for(predicate, timeout=25, label=""):
    deadline = time.time() + timeout
    last = None
    while time.time() < deadline:
        last = counts()
        if predicate(last):
            return last
        time.sleep(2)
    raise AssertionError(f"Timeout waiting for {label}, last counts={last}")


def main():
    results = {}
    cleanup_all()
    try:
        # 1. Insert 1st unpurchased accessory row
        r1 = run(
            ["base", "+record-batch-create", "--base-token", BASE, "--table-id", TABLES["raw"]],
            {"create_records": [{
                "需求ID": "TEST-ERP-001",
                "源.订单": "T90001",
                "产品名称": "测试卫衣",
                "跟单员": "测试跟单",
                "主、辅": "辅料",
                "物料": "定制四眼扣",
                "物料颜色": "黑色",
                "规格/型号": "S码",
                "标准单位": "PCS",
                "需求量(含损耗)": 100,
                "状态": "未购",
            }]},
        )
        r1_id = r1["record_id_list"][0]
        c1 = wait_for(lambda c: c["订单总览"] == 1 and c["备料清单"] == 1, label="Test 1 order+prep")
        time.sleep(2)
        c1 = counts()
        assert c1["采购记录"] == 0 and c1["费用归集"] == 0, c1
        results["test1_new_order_unpurchased"] = c1
        print("PASS Test 1:", c1, flush=True)

        # 2. Insert 2nd unpurchased accessory row (same order, same group, different size M码)
        run(
            ["base", "+record-batch-create", "--base-token", BASE, "--table-id", TABLES["raw"]],
            {"create_records": [{
                "需求ID": "TEST-ERP-002",
                "源.订单": "T90001",
                "产品名称": "测试卫衣",
                "跟单员": "测试跟单",
                "主、辅": "辅料",
                "物料": "定制四眼扣",
                "物料颜色": "黑色",
                "规格/型号": "M码",
                "标准单位": "PCS",
                "需求量(含损耗)": 150,
                "状态": "未购",
            }]},
        )
        deadline = time.time() + 25
        prep_rows = []
        while time.time() < deadline:
            prep_rows = get_rows("prep", ["备料组ID", "物料名称", "费用类别", "采购规格", "参考需求量", "原始明细数"])
            if prep_rows and str(prep_rows[0]["原始明细数"]) == "2":
                break
            time.sleep(2)
        c2 = counts()
        print("Test 2 prep:", prep_rows, "counts:", c2, flush=True)
        assert c2["订单总览"] == 1 and c2["备料清单"] == 1, c2
        assert str(prep_rows[0]["原始明细数"]) == "2" and float(prep_rows[0]["参考需求量"]) == 250.0, prep_rows
        results["test2_merge_same_prep_group"] = {"counts": c2, "prep": prep_rows[0]}
        print("PASS Test 2", flush=True)

        # 3. Insert 3rd row: main fabric ALREADY purchased
        run(
            ["base", "+record-batch-create", "--base-token", BASE, "--table-id", TABLES["raw"]],
            {"create_records": [{
                "需求ID": "TEST-ERP-003",
                "源.订单": "T90001",
                "产品名称": "测试卫衣",
                "跟单员": "测试跟单",
                "主、辅": "面料",
                "物料": "6204：测试面料",
                "物料颜色": "藏青",
                "规格/型号": "460g",
                "标准单位": "M",
                "需求量(含损耗)": 50,
                "状态": "已购",
                "供应商": "测试织造",
                "采购数": 55,
                "单价": 20,
                "采购金额": 1100,
            }]},
        )
        c3 = wait_for(lambda c: c["备料清单"] == 2 and c["采购记录"] == 1 and c["费用归集"] == 1, label="Test 3 bought main fabric")
        deadline = time.time() + 25
        ord_rows = []
        while time.time() < deadline:
            ord_rows = get_rows("orders", ["ERP订单号", "主料花费", "辅料花费", "已归集采购花费", "需求量_米M", "采购量_米M", "需求量_件PCS"])
            if ord_rows and float(ord_rows[0]["已归集采购花费"] or 0) == 1100.0:
                break
            time.sleep(2)
        print("Test 3 orders:", ord_rows, flush=True)
        assert float(ord_rows[0]["主料花费"]) == 1100.0 and float(ord_rows[0]["已归集采购花费"]) == 1100.0, ord_rows
        assert float(ord_rows[0]["采购量_米M"]) == 55.0 and float(ord_rows[0]["需求量_米M"]) == 50.0, ord_rows
        results["test3_new_bought_main"] = {"counts": c3, "order": ord_rows[0]}
        print("PASS Test 3", flush=True)

        # 4. Real-time update: change TEST-ERP-001 from 未购 -> 已购
        run(
            ["base", "+record-batch-update", "--base-token", BASE, "--table-id", TABLES["raw"]],
            {"update_records": [{
                "record_id": r1_id,
                "fields": {
                    "状态": "已购",
                    "供应商": "测试纽扣厂",
                    "采购数": 100,
                    "单价": 0.5,
                    "采购金额": 50,
                },
            }]},
        )
        c4 = wait_for(lambda c: c["采购记录"] == 2 and c["费用归集"] == 2, label="Test 4 update unpurchased->bought")
        deadline = time.time() + 25
        ord_rows4 = []
        while time.time() < deadline:
            ord_rows4 = get_rows("orders", ["ERP订单号", "主料花费", "辅料花费", "已归集采购花费", "采购量_件PCS"])
            if ord_rows4 and float(ord_rows4[0]["已归集采购花费"] or 0) == 1150.0:
                break
            time.sleep(2)
        print("Test 4 orders:", ord_rows4, flush=True)
        assert float(ord_rows4[0]["主料花费"]) == 1100.0 and float(ord_rows4[0]["辅料花费"]) == 50.0 and float(ord_rows4[0]["已归集采购花费"]) == 1150.0, ord_rows4
        assert float(ord_rows4[0]["采购量_件PCS"]) == 100.0, ord_rows4
        results["test4_realtime_status_to_bought"] = {"counts": c4, "order": ord_rows4[0]}
        print("PASS Test 4", flush=True)

        # 5. Row without 源.订单, already 已购
        run(
            ["base", "+record-batch-create", "--base-token", BASE, "--table-id", TABLES["raw"]],
            {"create_records": [{
                "需求ID": "TEST-ERP-004",
                "主、辅": "面料",
                "物料": "散单面料",
                "标准单位": "M",
                "状态": "已购",
                "采购数": 10,
                "单价": 30,
                "采购金额": 300,
            }]},
        )
        c5 = wait_for(lambda c: c["备料清单"] == 3 and c["采购记录"] == 3 and c["费用归集"] == 3, label="Test 5 no-order bought")
        time.sleep(3)
        ord_rows5 = get_rows("orders", ["ERP订单号", "已归集采购花费"])
        alloc_rows5 = get_rows("alloc", ["归集ID", "基础校验", "联动校验", "有效金额"])
        print("Test 5 orders:", ord_rows5, "allocs:", alloc_rows5, flush=True)
        assert len(ord_rows5) == 1 and float(ord_rows5[0]["已归集采购花费"]) == 1150.0, ord_rows5
        no_ord_alloc = [a for a in alloc_rows5 if a["归集ID"] == "A-TEST-ERP-004"][0]
        assert no_ord_alloc["基础校验"] == "待确认订单" and float(no_ord_alloc["有效金额"]) == 0.0, no_ord_alloc
        results["test5_no_order_bought"] = {"counts": c5, "alloc": no_ord_alloc}
        print("PASS Test 5", flush=True)

        results["passed"] = True
        (OUT / "workflow-test-verification.json").write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    finally:
        cleanup_all()


if __name__ == "__main__":
    main()
