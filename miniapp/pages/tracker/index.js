const { request } = require("../../utils/api");
const stages = ["saved", "applied", "interview", "offer", "closed"];
const labels = ["待投递", "已投递", "面试中", "已获录用", "已结束"];

Page({
  data: { labels, loading: true, busy: false, error: "", items: [], current: null, index: 0, keyword: "" },
  onShow() { if (!this.data.current) this.load(); },
  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const { items } = await request("/api/opportunities");
      this.records = items.map(item => ({ id: item.id, stage: labels[stages.indexOf(item.stage)],
        title: item.title, company: item.company, dueDate: item.stage === "closed" ? "" : item.dueDate,
        nextAction: item.nextAction }));
      this.filter();
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ loading: false }); }
  },
  filter(event) {
    const keyword = event ? event.detail.value : this.data.keyword;
    const q = keyword.trim().toLowerCase();
    this.setData({ keyword, items: (this.records || []).filter(v =>
      [v.title, v.company, v.nextAction, v.stage].join(" ").toLowerCase().includes(q)) });
  },
  async open(event) {
    if (this.data.busy) return;
    const id = event.currentTarget.dataset.id;
    this.setData({ busy: true, error: "" });
    try {
      const item = id ? (await request("/api/opportunities?id=" + encodeURIComponent(id))).item :
        { title: "", company: "", stage: "saved", nextAction: "", notes: "", dueDate: null, description: "", city: "", url: "", salary: "" };
      this.setData({ current: item, index: stages.indexOf(item.stage) });
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ busy: false }); }
  },
  edit(event) { this.setData({ ["current." + event.currentTarget.dataset.key]: event.detail.value }); },
  stage(event) { this.setData({ index: Number(event.detail.value), "current.stage": stages[event.detail.value] }); },
  clearDate() { this.setData({ "current.dueDate": null }); },
  close() { if (!this.data.busy) this.setData({ current: null, error: "" }); },
  async save() {
    const current = this.data.current;
    if (this.data.busy || !current) return;
    this.setData({ busy: true, error: "" });
    try {
      await request("/api/opportunities", { method: current.id ? "PATCH" : "POST", data: current });
      this.setData({ current: null, keyword: "" });
      await this.load();
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ busy: false }); }
  },
});
