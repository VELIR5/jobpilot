const { request } = require("../../utils/api");
Page({
  data: { loading: true, error: "", job: null, saving: false, message: "" },
  onLoad(options) { this.id = options.id; this.load(); },
  async load() {
    try {
      const state = await request("/api/state?view=detail&matchLimit=30&id=" + encodeURIComponent(this.id));
      const result = (state.run?.results || []).find(item => item.id === this.id);
      if (!result) throw new Error("岗位不存在或已刷新");
      const job = result.job;
      this.setData({ job, verified: job.source.verified && job.applicationType === "verified_email" && !!job.applicationEmail,
        reasons: JSON.parse(result.reasonsJson), mismatch: JSON.parse(result.mismatchJson), loading: false, error: "" });
    } catch (error) { this.setData({ error: error.message, loading: false }); }
  },
  report() {
    const reasons = ["已过期", "信息不符", "疑似虚假或收费", "联系方式异常", "其他风险"];
    wx.showActionSheet({
      itemList: reasons,
      success: async ({ tapIndex }) => {
        try {
          await request("/api/reports", { method: "POST", data: { resultId: this.id, reason: reasons[tapIndex] } });
          this.setData({ message: "已收到举报并取消本轮勾选，运营方将复核该职位。" });
        } catch (error) { this.setData({ message: error.message }); }
      },
    });
  },
  copy() { wx.setClipboardData({ data: this.data.job.applicationUrl }); },
  async save() {
    if (this.data.saving) return;
    this.setData({ saving: true });
    try {
      await request("/api/opportunities", { method: "POST", data: { resultId: this.id } });
      this.setData({ message: "已在求职看板中保存" });
    } catch (error) { this.setData({ message: error.message }); }
    finally { this.setData({ saving: false }); }
  },
});
