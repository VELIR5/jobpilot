const { request } = require("../../utils/api");
const stages = ["saved", "applied", "interview", "offer", "closed"];
const labels = ["待投递", "已投递", "面试中", "已获录用", "已结束"];

Page({
  data: { labels, loading: true, busy: false, error: "", items: [], page: 1, pages: 1, total: 0, current: null, index: 0, keyword: "" },
  onShow() { if (!this.data.current) this.load(); },
  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const { items } = await request("/api/opportunities?view=summary");
      this.records = items.map(item => ({ id: item.id, stage: labels[stages.indexOf(item.stage)],
        title: item.title, company: item.company, city: item.city, dueDate: item.stage === "closed" ? "" : item.dueDate,
        nextAction: item.nextAction }));
      this.filter();
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ loading: false }); }
  },
  filter(event) {
    const keyword = event ? event.detail.value : this.data.keyword;
    const q = keyword.trim().toLowerCase();
    this.filtered = (this.records || []).filter(v =>
      [v.title, v.company, v.city, v.nextAction, v.stage].join(" ").toLowerCase().includes(q));
    this.showPage(event ? 1 : this.data.page, keyword);
  },
  showPage(page, keyword = this.data.keyword) {
    const size = 30;
    const total = this.filtered.length;
    const pages = Math.max(1, Math.ceil(total / size));
    page = Math.min(pages, Math.max(1, page));
    this.setData({ keyword, page, pages, total, items: this.filtered.slice((page - 1) * size, page * size) });
  },
  next() { this.showPage(this.data.page + 1); },
  previous() { this.showPage(this.data.page - 1); },
  async open(event) {
    if (this.data.busy) return;
    const id = event.currentTarget.dataset.id;
    this.setData({ busy: true, error: "" });
    try {
      const item = id ? (await request("/api/opportunities?id=" + encodeURIComponent(id))).item :
        { title: "", company: "", stage: "saved", nextAction: "", notes: "", dueDate: null, description: "", city: "", url: "", salary: "" };
      this.original = JSON.stringify(item);
      this.setData({ current: item, index: stages.indexOf(item.stage) });
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ busy: false }); }
  },
  edit(event) { this.setData({ ["current." + event.currentTarget.dataset.key]: event.detail.value }); },
  stage(event) { this.setData({ index: Number(event.detail.value), "current.stage": stages[event.detail.value] }); },
  clearDate() { this.setData({ "current.dueDate": null }); },
  close() {
    if (this.data.busy) return;
    const close = () => this.setData({ current: null, error: "" });
    if (JSON.stringify(this.data.current) === this.original) return close();
    wx.showModal({ title: "放弃未保存的修改？", content: "返回看板将丢失本次编辑。",
      confirmText: "放弃修改", success: ({ confirm }) => { if (confirm) close(); } });
  },
  async save() {
    const current = this.data.current;
    if (this.data.busy || !current) return;
    this.setData({ busy: true, error: "" });
    try {
      await request("/api/opportunities", { method: current.id ? "PATCH" : "POST", data: current });
      this.setData({ current: null, keyword: "", page: 1 });
      await this.load();
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ busy: false }); }
  },
});
