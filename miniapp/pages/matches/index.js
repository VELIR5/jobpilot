const { request } = require("../../utils/api");
Page({
  data: { loading: true, searching: false, saving: false, error: "", state: null },
  onShow() { this.load(); },
  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const state = await request("/api/state?view=matches&matchLimit=30");
      this.setData({ state: { run: state.run, catalog: state.catalog }, loading: false });
    } catch (error) { this.setData({ error: error.message, loading: false }); }
  },
  search(event) {
    if (this.data.searching || this.data.loading || this.data.saving) return;
    this.setData({ searching: true, error: "" });
    const path = event.currentTarget.dataset.seen ? "/api/matches?includeSeen=1" : "/api/matches";
    request(path, { method: "POST" }).then((data) => {
      this.setData({ notice: data.warning || "" });
      return this.load();
    }).catch((error) => this.setData({ searching: false, error: error.message })).finally(() => this.setData({ searching: false }));
  },
  toggle(event) {
    if (this.data.saving || this.data.searching || this.data.loading) return;
    const id = event.currentTarget.dataset.id;
    const results = this.data.state.run.results || [];
    const item = results.find((result) => result.id === id);
    if (!item) return;
    this.setData({ saving: true });
    request("/api/matches/select", { method: "POST", data: { id, selected: !item.selected, visibleIds: [id] } }).then(() => this.load()).catch((error) => this.setData({ error: error.message })).finally(() => this.setData({ saving: false }));
  },
  review() { wx.navigateTo({ url: "/pages/applications/index" }); },
  detail(event) { wx.navigateTo({ url: `/pages/matches/detail?id=${encodeURIComponent(event.currentTarget.dataset.id)}` }); },
});
