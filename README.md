<div align="center">

# 🏺 瓷影元叙 · 景德镇陶瓷光影交互数字媒介

**Three.js / WebGL 点云展陈 × MediaPipe 实时手势交互 × Node.js 同源代理 AI 导览**

![Three.js](https://img.shields.io/badge/3D-Three.js_/_WebGL2-000000?style=flat-square&logo=threedotjs&logoColor=white)
![MediaPipe](https://img.shields.io/badge/CV-MediaPipe_Hands-4285F4?style=flat-square)
![Node.js](https://img.shields.io/badge/Backend-Node.js_18+-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![LLM](https://img.shields.io/badge/AI-DashScope_/_qwen--plus-6F42C1?style=flat-square)
![Award](https://img.shields.io/badge/Award-CMIT_全国一等奖-FFA657?style=flat-square)

</div>

> 把千年瓷都景德镇的陶瓷文化做成**可浏览、可动手拉坯烧制、可用手势控制点云、也能随时提问 AI 导览员「青瓷灵狐」**的数字媒介展厅。本项目获 **全国大学生数字媒体科技作品及创意竞赛（CMIT）“民族文化 创新表达”赛项全国一等奖、江西赛区一等奖**。

---

## 🖼️ 展示效果

| 景德镇陶瓷文化网页与器物展陈 | 陶瓷光影与交互体验 |
| --- | --- |
| ![景德镇陶瓷文化网页与器物展陈](assets/ceramic-1.jpg) | ![陶瓷光影和交互页面](assets/ceramic-2.jpg) |

![景德镇陶瓷文化长卷](assets/ceramic-3.jpg)

---

## 🛠️ 技术架构与 AI 导览链路

```mermaid
flowchart LR
    U[浏览器端展厅] -->|静态资源 /splash /assets| W[website-server.mjs]
    U -->|POST /api/chat 同源请求| W
    W -->|本地代理转发| A[agent-server.mjs]
    A -->|读取本机环境变量/密钥| Q[阿里云 DashScope / qwen-plus]
    U -.->|摄像头可选| M[MediaPipe Hands 关键点]
    M -.->|舒掌/握拳 → 聚散进度| P[GLB / PLY 三维点云引擎]
```

| 技术 | 职责与工程亮点 |
| --- | --- |
| `Three.js` / `WebGL2` | 装载器型 GLB/PLY，提取并重采样表面点云，实时驱动粒子位置与色彩聚散变形 |
| `MediaPipe Hands` | 获取单手关键点，将舒掌/握拳映射为点云进度；**无摄像头或离线时无缝降级为鼠标与空格控制** |
| `Canvas 2D` / 原生 JS | 实现文化长卷叙事、拉坯与烧制交互及胶卷记忆模块 |
| `Node.js 18+` | `website-server.mjs` 托管静态展厅并做 `/api/chat` 同源转发；`agent-server.mjs` 独立封装 DashScope 调用 |
| `DashScope / qwen-plus` | 前端零密钥暴露，服务端具备请求体大小限制、等待态、防重复提交与错误提示 |

---

## 👤 我负责的工作

- **网页端设计与主要开发**：完成文化叙事导航、展品浏览与拉坯/烧制交互体验。
- **三维点云交互核心**：实现 GLB 器型表面采样、重采样与粒子聚散过渡动画。
- **手势识别与容错降级**：接入 MediaPipe Hands 单手关键点映射，并确保无摄像头/无网环境下仍可交互。
- **AI 导览与团队联调**：实现前后端同源转发与安全密钥隔离，与队友联调 AR、VR 与 AIGC 视频模块。

---

## 📁 目录结构（已清理双重嵌套目录）

```text
website/
├── website-server.mjs        # 网站静态服务与同源 /api/chat 代理转发
├── agent-server.mjs          # DashScope / qwen-plus 对话服务
├── start-website.bat / .ps1  # 仅启动静态展示站（自动探测可用端口）
├── start-agent.bat / .ps1    # 单独启动智能体服务
├── start-all.bat / .ps1      # 一键同时启动网站与 AI 导览
└── public/                   # 展厅站点根目录（原 website/景德镇陶瓷/景德镇陶瓷/ 已扁平化规范）
    ├── index.html            # 陶瓷主题主展厅
    ├── splash/               # 首页视觉开屏入口
    ├── assets/interactive/   # 拉坯、点云手势与雾影交互
    ├── assets/particle-landmarks/ # PLY 点云器物与 Three.js
    ├── assets/qr-magic-tree/ # AR 识别与 GLB 模型
    ├── assets/reel/          # 景德记忆胶卷
    ├── assets/bigscreen/     # 巨幕视频与展示模型
    └── assets/agent/         # 「青瓷灵狐」导览员头像
```

---

## 🚀 本地运行指南（Node.js 18+）

### 仅体验展示站

进入 `website/` 目录运行 `start-website.bat`，脚本会自动避开 Windows 保留端口并打开浏览器。

### 同时启用 AI 导览

1. 在 `website/` 目录创建仅本机使用的 `agent-key.txt`（填入 DashScope API Key）与 `agent-workspace.txt`（填入应用空间 ID），**切勿提交到 Git**。
2. 运行 `start-all.bat`，系统会自动启动前后端同源服务。

---

## 📝 迭代历程

| 时间 | 关键变更 |
| --- | --- |
| `2026-12-22` | 发布脱敏后的网页源码、互动模块与展示素材，补充运行说明与 3 张展厅预览图 |
| `2026-12-23` | **目录重构**：将双重嵌套的中文目录 `website/景德镇陶瓷/景德镇陶瓷/` 扁平化重命名为 `website/public/`，同步更新 `website-server.mjs`、`agent-server.mjs`、`start-website.ps1`、`start-all.ps1`；升级面试官可读 README 与架构图 |

## 🏆 获奖与说明

- 全国大学生数字媒体科技作品及创意竞赛（CMIT）“民族文化 创新表达”赛项 **全国一等奖、江西赛区一等奖**。
- 部分在线 AR / VR 与 MediaPipe 模型依赖网络环境，离线模式下会自动降级为本地交互。
