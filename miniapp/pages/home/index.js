const { request } = require("../../utils/api");
Page({
  data: { loading: true, error: "", state: null },
  onShow() { this.load(); },
  load() {
    this.setData({ loading: true, error: "" });
    request("/api/state?view=home").then((state) => this.setData({ state, loading: false })).catch((error) => this.setData({ error: error.message, loading: false }));
  },
  openTracker() { wx.navigateTo({ url: "/pages/tracker/index" }); },
  openMatches() { wx.navigateTo({ url: "/pages/matches/index" }); },
  openResume() { wx.navigateTo({ url: "/pages/resume/index" }); },
  openPreferences() { wx.navigateTo({ url: "/pages/preferences/index" }); },
  openApplications() { wx.navigateTo({ url: "/pages/applications/index" }); },
});
