function expireSession(token) {
  const app = getApp();
  if (!token || token !== app.globalData.sessionToken) return;
  app.globalData.sessionToken = "";
  wx.removeStorageSync("jobpilot_session");
  wx.reLaunch({ url: "/pages/login/index" });
}

function request(path, options = {}) {
  const app = getApp();
  const isLogin = path === "/api/miniapp/session";
  const token = isLogin ? "" : app.globalData.sessionToken;
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${app.globalData.apiBaseUrl}${path}`,
      method: options.method || "GET",
      data: options.data,
      header: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      success: (response) => {
        if (!isLogin && token !== app.globalData.sessionToken) return reject(new Error("登录账户已变更，请刷新页面"));
        const data = response.data || {};
        if (response.statusCode >= 200 && response.statusCode < 300) return resolve(data);
        if (response.statusCode === 401 && !isLogin) expireSession(token);
        const error = new Error(data.error || "服务暂时不可用");
        error.status = response.statusCode;
        error.code = data.code;
        reject(error);
      },
      fail: () => reject(new Error("无法连接 JobPilot 服务，请检查网络后重试")),
    });
  });
}

module.exports = { request, expireSession };
