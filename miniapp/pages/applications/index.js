const { request } = require("../../utils/api");
const labels = {
  WAITING: "等待发送", PROCESSING: "处理中", SUCCESS: "邮件服务已接收",
  SIMULATION: "历史模拟记录", MANUAL_DONE: "已手动申请", FAILED: "发送失败", NEEDS_USER: "需要手动处理", CANCELLED: "已取消",
};

Page({
  data: { loading: true, confirming: false, error: "", success: "", tasks: [], chosen: [], resume: null, page: 1, hasMore: false },
  onShow() { if (!this.data.confirming) this.load(); },
  next() { if (!this.data.loading && this.data.hasMore) this.load(this.data.page + 1); },
  previous() { if (!this.data.loading && this.data.page > 1) this.load(this.data.page - 1); },
  async load(target) {
    const page = typeof target === "number" ? target : 1;
    this.setData({ loading: true, error: "", chosen: [] });
    try {
      const state = await request("/api/state?view=applications&matchLimit=30&page=" + page);
      const chosen = (state.run?.results || []).filter((item) => item.selected).map(({ confirmationId, job }) => ({
        confirmationId, company: job.company, title: job.title,
        channel: job.applicationType === "verified_email" && job.source.verified && job.applicationEmail
          ? job.applicationEmail : "需手动申请",
      }));
      const resume = state.resume?.confirmed && state.resume.currentVersionId === state.run?.resumeVersionId
        ? { name: state.resume.fileName, version: state.resume.currentVersionId } : null;
      const tasks = (state.tasks || []).map(({ id, jobTitle, company, status, errorSummary }) => ({
        id, jobTitle, company, status: labels[status] || status, errorSummary: status === "MANUAL_DONE" ? "" : errorSummary,
      }));
      this.setData({ chosen, resume, tasks, page, hasMore: !!state.hasMore, loading: false });
    } catch (error) {
      this.setData({ error: error.message, loading: false });
    }
  },
  confirm() {
    const { confirming, loading, resume, chosen } = this.data;
    if (confirming || loading || !resume || !chosen.length) return;
    this.setData({ confirming: true, error: "", success: "" });
    wx.showModal({
      title: "确认创建投递任务",
      content: "共 " + chosen.length + " 个岗位。请在网页版投递记录中继续发送邮件或手动申请。",
      success: async ({ confirm }) => {
        if (!confirm) return this.setData({ confirming: false });
        try {
          await request("/api/applications", { method: "POST", data: {
            resumeVersionId: resume.version, confirmations: chosen.map((item) => item.confirmationId),
          } });
          this.setData({ success: "任务已创建，请在网页版投递记录中继续处理。" });
          await this.load();
        } catch (error) {
          this.setData({ error: error.message, chosen: [] });
        } finally {
          this.setData({ confirming: false });
        }
      },
      fail: () => this.setData({ confirming: false, error: "未能打开确认窗口，请重试" }),
    });
  },
});
