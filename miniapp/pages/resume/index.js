const { request, expireSession } = require("../../utils/api");
const labels = {
  name: "姓名", email: "邮箱", phone: "手机", city: "所在城市", school: "学校", education: "学历",
  major: "专业", graduationYear: "毕业年份", skills: "技能（逗号分隔）", summary: "经历摘要",
};
Page({
  data: { busy: false, error: "", success: "", resumeId: "", fields: [], fileName: "" },
  async onLoad() {
    this.setData({ busy: true });
    try {
      const { resume, services } = await request("/api/state?view=resume");
      this.setData({ catalog: !!services?.catalog });
      if (resume && !resume.confirmed) this.review(resume);
      else if (resume) this.setData({ success: "当前简历已确认", fileName: resume.fileName });
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ busy: false }); }
  },
  review(resume) {
    const parsed = JSON.parse(resume.versions[0].parsedJson);
    const fields = Object.keys(labels).map(key => ({
      key, label: labels[key], value: Array.isArray(parsed[key]) ? parsed[key].join("，") : String(parsed[key] || ""),
    }));
    this.setData({ fields, resumeId: resume.id, versionId: resume.versions[0].id, fileName: resume.fileName || "", error: "", success: "" });
  },
  edit(event) {
    this.setData({ ["fields[" + event.currentTarget.dataset.index + "].value"]: event.detail.value });
  },
  async confirm() {
    if (this.data.busy || !this.data.resumeId) return;
    const parsed = {};
    this.data.fields.forEach(field => { parsed[field.key] = field.value.trim(); });
    parsed.skills = parsed.skills.split(/[，,]/).map(s => s.trim()).filter(Boolean);
    if (parsed.graduationYear && !/^\d{4}$/.test(parsed.graduationYear)) return this.setData({ error: "请用四位数字填写毕业年份" });
    if (parsed.graduationYear) parsed.graduationYear = Number(parsed.graduationYear);
    else delete parsed.graduationYear;
    this.setData({ busy: true, error: "" });
    try {
      await request("/api/resume/confirm", { method: "POST", data: { resumeId: this.data.resumeId, versionId: this.data.versionId, parsed } });
      this.setData({ fields: [], resumeId: "", success: "简历已确认。" });
    } catch (error) { this.setData({ error: error.message }); }
    finally { this.setData({ busy: false }); }
  },
  preferences() { wx.navigateTo({ url: this.data.catalog ? "/pages/preferences/index" : "/pages/tracker/index" }); },
  chooseResume() {
    if (this.data.busy) return;
    this.setData({ busy: true, error: "", success: "" });
    wx.chooseMessageFile({
      count: 1, type: "file", extension: ["pdf", "docx", "txt"],
      success: ({ tempFiles }) => {
        const file = tempFiles && tempFiles[0];
        if (!file || file.size > 5 * 1024 * 1024) return this.setData({ busy: false, error: "请选择 5MB 以内的简历" });
        const { apiBaseUrl, sessionToken } = getApp().globalData;
        wx.uploadFile({
          url: apiBaseUrl + "/api/resume", filePath: file.path, name: "file", fileName: file.name,
          formData: { originalName: file.name },
          header: { Authorization: "Bearer " + sessionToken },
          success: (response) => {
            if (sessionToken !== getApp().globalData.sessionToken) return;
            if (response.statusCode === 401) return expireSession(sessionToken);
            try {
              const payload = JSON.parse(response.data);
              if (response.statusCode !== 200) return this.setData({ error: payload.error || "简历上传失败" });
              this.review({ ...payload, fileName: file.name });
            } catch { this.setData({ error: "解析结果不可用，请重新打开本页" }); }
          },
          fail: () => this.setData({ error: "上传失败，请检查网络" }),
          complete: () => this.setData({ busy: false }),
        });
      },
      fail: () => this.setData({ busy: false }),
    });
  },
});
