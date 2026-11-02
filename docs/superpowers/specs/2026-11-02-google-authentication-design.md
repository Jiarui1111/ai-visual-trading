# Google 登录与注册

## 目标与体验

接通已有登录、注册页面中的 Google 按钮。点击后跳转 Google 选择账号，授权成功后回到办公室，自动打开资产抽屉。手机端采用同一整页跳转流程。

登录只接受已注册的 Google 身份；注册创建新用户。以 Google 的稳定 `sub` 识别身份，不根据相同邮箱自动合并账户。邮箱已注册但尚未绑定 Google 时，提示使用邮箱登录。现有邮箱验证码流程继续可用。

## 协议与边界

- 服务端 authorization code 流程，固定 Google 授权、令牌和 JWKS 地址；只请求 `openid email`。
- 10 分钟有效、一次性 state，HttpOnly / SameSite=Lax 浏览器绑定 Cookie，nonce 与 PKCE S256；数据库中的待处理授权参数加密保存，state 和浏览器绑定只存摘要。
- `jose` 验证 RS256 签名、发行方、受众、过期时间与签发时间；另校验 nonce、sub、已验证邮箱、azp。不保存 Google access/refresh/ID token。
- Google 身份、新用户、7 天站内会话在同一事务创建。保持站内会话 HttpOnly / SameSite=Strict，HTTPS 使用 Secure。
- 开始授权仅接受同源 POST；回调 GET 必须匹配本浏览器 state。每来源每小时最多 30 次开始授权，过期数据自动清理。
- Client Secret 只保存在被 Git 忽略的本机 `.env`，前端仅获得是否已配置。回调地址由 APP_ORIGIN 推导，禁止自定义外部返回地址。
- 回调只用固定结果码跳回首页，不在日志或页面输出授权码、令牌或密钥。成功与失败打印脱敏事件。

## 配置与验证

新增 GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET，二者同时配置才开启。回调地址固定为 APP_ORIGIN + `/api/account/google/callback`，需与 Google Console 完全一致。本地使用 `http://127.0.0.1:8000`。

以独立内存数据库、签名测试令牌、模拟 Google HTTP 服务测试正常注册和登录、错误签名/声明、取消授权、重放、过期、错误浏览器、重复账号和已有邮箱冲突。真实 Google 账号选择与授权由用户在浏览器完成。资金功能仍由既有单链单币配置控制。
