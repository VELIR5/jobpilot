# Google 登录与 Gmail 授权

1. 在自己的 Google Cloud 项目配置同意屏幕及授权域名。需要用 Gmail 投递时再启用 Gmail API。为网页创建 OAuth 客户端。
2. 将回调地址设为部署站点的 HTTPS 源加 `/api/oauth/google/callback`。仅本机开发可使用 `http://localhost:3000/api/oauth/google/callback`。
3. 在服务端配置 `JOBPILOT_PUBLIC_URL`、`GOOGLE_OAUTH_CLIENT_ID`、`GOOGLE_OAUTH_CLIENT_SECRET` 和固定的 `JOBPILOT_SESSION_SECRET`。配置值不得提交到仓库。
4. 网页登录需要勾选同意。OAuth 默认请求 openid 和 email。仅启用邮件投递时额外请求 gmail.send。回调检查 state、Google 身份签名、受众、邮箱验证及 Gmail 或托管域标识。第三方邮箱可改用邮箱验证码。
5. 需要正式面向外部用户提供服务时，按 [Google OAuth 政策](https://developers.google.com/identity/protocols/oauth2/policies) 完成应用发布与必要审核。测试用户配置不能等同于公开上线。

移除本地授权会删除本地刷新令牌。用户也可从 Google 账户的第三方应用权限中撤销访问。重新授权须核对账户。部署前查阅 [上线指南](LAUNCH.md)。
