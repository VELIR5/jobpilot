const { request } = require("../../utils/api");
Page({
  data: { loading: true, error: "", job: null, saving: false, message: "" },
  onLoad(options) { this.id = options.id; this.load(); },
  async load() {
    try {
      const state = await request("/api/state?matchLimit=30");
      const result = (state.run?.results || []).find(item => item.id === this.id);
      if (!result) throw new Error("岗位不存在或已刷新");
      const job = result.job;
      this.setData({ job, verified: job.source.verified && job.applicationType === "verified_email" && !!job.applicationEmail,
        reasons: JSON.parse(result.reasonsJson), mismatch: JSON.parse(result.mismatchJson), loading: false, error: "" });
    } catch (error) { this.setData({ error: error.message, loading: false }); }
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
