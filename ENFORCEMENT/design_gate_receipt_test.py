import importlib.util,unittest
from pathlib import Path
P=Path(__file__).with_name("design_gate_receipt.py")
s=importlib.util.spec_from_file_location("g",P);g=importlib.util.module_from_spec(s);s.loader.exec_module(g)
GOOD={"app_id":"READY_SET","screen_id":"home","approved_reference_sha256":"a"*64,"runtime_render_sha256":"b"*64,
"comparison_pass":True,"interaction_gate_pass":True,"responsive_gate_pass":True,"asset_integrity_gate_pass":True,
"comparison_score":0.1,"threshold":0.18}
class T(unittest.TestCase):
  def test_issue(self):
    x=g.issue(GOOD);self.assertTrue(x["pass"]);self.assertEqual(64,len(x["receipt_sha256"]))
  def test_visual_fail(self):
    x=g.issue({**GOOD,"comparison_pass":False});self.assertEqual("VISUAL_COMPARISON_FAILED",x["error"])
  def test_subgate_fail(self):
    x=g.issue({**GOOD,"responsive_gate_pass":False});self.assertEqual("SUBGATE_NOT_PASS",x["error"])
class ViewportAdapter(unittest.TestCase):
  def fixture(self):
    import hashlib,json
    self.seal=lambda x: {**{k:v for k,v in x.items() if k!="receipt_sha256"},
      "receipt_sha256":hashlib.sha256(json.dumps({k:v for k,v in x.items() if k!="receipt_sha256"},sort_keys=True,ensure_ascii=False).encode()).hexdigest()}
    pair=lambda v,ref,render:{"compared_viewport":v,"approved_reference_sha256":ref*64,
      "runtime_render_sha256":render*64,"comparison_pass":True,"responsive_gate_pass":True}
    h=self.seal({"schema":"TAKY_DESIGN_GATE_HARNESS_RECEIPT_V1","mode":"EXECUTE","verdict":"PASS",
      "reference_kind":"approved","spec_sha256":"1"*64,"artifact_sha256":"2"*64,
      "quality_evidence":{"status":"COMPLETE","required_viewports":["phone","desktop"]},
      "design_gate_receipt_evidence_by_viewport":{"phone":pair("phone","a","b"),"desktop":pair("desktop","c","d")}})
    c={"app_id":"SYNTHETIC_TEST_ONLY","screen_id":"fixture","spec_sha256":"1"*64,"artifact_sha256":"2"*64,
      "approved_reference_sha256_by_viewport":{"phone":"a"*64,"desktop":"c"*64},
      "subgates_by_viewport":{v:{"interaction_gate_pass":True,"responsive_gate_pass":True,"asset_integrity_gate_pass":True} for v in ["phone","desktop"]}}
    return h,c
  def test_complete_set(self):
    h,c=self.fixture();x=g.issue_from_harness(h,c)
    self.assertTrue(x["pass"]);self.assertEqual(set(x["receipts_by_viewport"]),{"phone","desktop"})
    self.assertEqual(x["owner_approval"],"NOT_MEASURED")
  def test_wrong_reference(self):
    h,c=self.fixture();c["approved_reference_sha256_by_viewport"]["phone"]="f"*64
    self.assertEqual(g.issue_from_harness(h,c)["error"],"VIEWPORT_REFERENCE_MISMATCH")
  def test_missing_subgate(self):
    h,c=self.fixture();del c["subgates_by_viewport"]["phone"]["interaction_gate_pass"]
    self.assertFalse(g.issue_from_harness(h,c)["pass"])
  def test_spec_artifact_mismatch(self):
    for key in ["spec_sha256","artifact_sha256"]:
      h,c=self.fixture();c[key]="f"*64
      self.assertEqual(g.issue_from_harness(h,c)["error"],"CONTEXT_TARGET_MISMATCH")
  def test_previous_reference_cannot_issue(self):
    h,c=self.fixture();h=self.seal({**h,"reference_kind":"previous"})
    self.assertEqual(g.issue_from_harness(h,c)["error"],"APPROVED_REFERENCE_REQUIRED")
  def test_incomplete_set(self):
    h,c=self.fixture();del h["design_gate_receipt_evidence_by_viewport"]["phone"]
    self.assertEqual(g.issue_from_harness(self.seal(h),c)["error"],"VIEWPORT_SET_INCOMPLETE")
if __name__=="__main__":unittest.main()
