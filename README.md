# 瓷影元叙 · 景德镇陶瓷光影交互数字媒介

把景德镇陶瓷文化做成可以浏览、动手体验和提问的网页。作品包含陶瓷文化叙事、拉坯与烧制交互、器型粒子展陈、摄像头手势互动和 AI 导览。本项目获全国大学生数字媒体科技作品及创意竞赛（CMIT）“民族文化 创新表达”赛项全国一等奖、江西赛区一等奖。

## 技术栈

`HTML` · `CSS` · `JavaScript` · `Three.js` · `WebGL` · `WebGL2` · `MediaPipe Hands` · `Canvas 2D` · `Node.js` · `阿里云 DashScope / qwen-plus` · `GLB / PLY`

## 展示效果

![景德镇陶瓷文化网页与器物展陈](assets/ceramic-1.jpg)

![陶瓷光影和交互页面](assets/ceramic-2.jpg)

![景德镇陶瓷文化长卷](assets/ceramic-3.jpg)

## 我负责的部分

- 负责网页端设计与主要开发，完成文化内容导航、展品浏览和拉坯及烧制交互。
- 在点云体验中装载器型 GLB，提取和重采样模型表面点，再更新粒子的位置与颜色，呈现器物变形和聚散效果。
- 在摄像头权限允许并联网加载 MediaPipe Hands 时，获取最多一只手的关键点，把舒掌或握拳映射到点云进度；摄像头或手势不可用时仍可用鼠标和空格体验。
- 与队友联调 AR、VR、手势识别和 AIGC 视频等网页模块。

### AI 导览

网站服务通过 Node.js 提供静态文件，并将 `/api/chat` 请求转发到独立 Node.js 服务。服务端读取本地 DashScope API Key 与应用空间配置，调用 Qwen 兼容接口；页面不包含 API Key。对话交互包括等待状态、重复提交处理和失败提示。

## 目录

```text
website/
├── website-server.mjs       # 网站静态服务与同源对话转发
├── agent-server.mjs         # DashScope 对话服务
├── start-website.bat        # 仅启动展示站
├── start-agent.bat          # 启动对话服务
├── start-all.bat            # 同时启动网站和对话服务
└── 景德镇陶瓷/景德镇陶瓷/
    ├── index.html           # 陶瓷主题主页面
    ├── splash/               # 首页视觉入口
    ├── assets/interactive/   # 拉坯、手势与雾影交互
    ├── assets/particle-landmarks/
    └── assets/qr-magic-tree/
```

## 本地运行

环境需要 Node.js 18 或更高版本。

- 只看网页时，在 `website/` 运行 `start-website.bat`。
- 需要 AI 导览时，在同目录放置仅本机使用的 `agent-key.txt` 和 `agent-workspace.txt`，分别写入自己的 DashScope API Key 与应用空间 ID，再运行 `start-all.bat`。
- 网页打开摄像头需要用户授权和安全上下文。手势识别还需要浏览器联网加载 MediaPipe 模型。无摄像头时，可尝试鼠标和空格控制。

## 当前版本说明

本仓库包含网页源文件、互动页面和配套素材。AI 导览需要使用者自己的模型凭据。部分 AR、VR 与第三方资源使用独立在线服务，离线环境下不保证可用。

## 获奖

全国大学生数字媒体科技作品及创意竞赛（CMIT）“民族文化 创新表达”赛项全国一等奖、江西赛区一等奖。
