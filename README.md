# 本地翻译台

一个无第三方依赖的本地翻译 Web 应用。它会优先调用你配置的 LibreTranslate 服务；没有配置时，会尝试公共翻译接口；网络不可用时使用内置短语词库兜底。

## 运行

```powershell
npm start
```

打开：

```text
http://localhost:5173
```

## 接入 LibreTranslate

在页面左侧填写服务地址，例如：

```text
https://libretranslate.com
```

如果你的服务需要密钥，再填写 API Key。
