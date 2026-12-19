# DSH PDF 划词翻译

从 DSH NEXT 文件浏览器照常打开 PDF，在默认预览中选中文字即可自动翻译。译文出现在预览区顶部，取消选中时自动收起；连续跨文档划词以最新选区为准。不再提供独立 PDF 阅读器或侧栏入口。

- 「插件 → PDF 翻译」详情页可开关自动翻译。默认开启，已有偏好保持不变。
- 只向小牛翻译发送选中文本，不上传 PDF 文件。Windows 上请先在 Translate 软件中保存自己的小牛翻译 API Key。不切换其他引擎。
- 预览默认译为简体中文。PDF 需要文本层，扫描件暂不支持。
- 安装：通过 DSH 插件管理器导入对应版本的 .tgz，或链接本地目录，然后重新打开 DSH。
- 测试：npm ci --ignore-scripts；npm run check；npm test。Windows 配有 Edge 时可运行 npm run test:browser；测试不请求线上翻译。
