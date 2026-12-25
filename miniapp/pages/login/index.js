const { request } = require("../../utils/api");

function enter(token) {
  getApp().globalData.sessionToken = token;
  wx.setStorageSync("jobpilot_session", token);
  wx.reLaunch({ url: "/pages/home/index" });
}

Page({
  data: { code: "", bindingToken: "", busy: false, error: "" },
  onCodeInput(event) { this.setData({ code: event.detail.value }); },
  onLoad() { this.exchangeCode(); },
  exchangeCode() {
    if (this.data.busy) return;
    this.setData({ busy: true, error: "", bindingToken: "" });
    wx.login({
      success: ({ code }) => request("/api/miniapp/session", { method: "POST", data: { code } })
        .then((data) => {
          if (data.ok && data.token) return enter(data.token);
          this.setData({ bindingToken: data.bindingToken, busy: false });
        }).catch((error) => this.setData({ error: error.message, busy: false })),
      fail: () => this.setData({ busy: false, error: "微信登录失败，请重试" }),
    });
  },
  async bindAccount() {
    const { busy, bindingToken, code } = this.data;
    if (busy || !bindingToken) return;
    this.setData({ busy: true, error: "" });
    try {
      const data = await request("/api/miniapp/session", { method: "PUT", data: { bindingToken, code: code.trim() } });
      enter(data.token);
    } catch (error) {
      this.setData({ busy: false, error: error.message, bindingToken: error.status === 401 ? "" : bindingToken });
    }
  },
});
