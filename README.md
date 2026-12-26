### Zalith Launcher 官网源码 / Zalith Launcher Official Website Source Code

这是 Zalith Launcher 官网的源码仓库。  
_This is the source code of Zalith Launcher's official website._

如果您有意愿参与开发，欢迎提出建议、反馈问题或贡献代码！  
_If you are willing to participate in development, you're welcome to submit suggestions, questions or contribute!_

## 技术栈 / Tech Stack

- Vite + React 19 + TypeScript
- Tailwind CSS 4
- React Router / react-i18next（多语言）/ framer-motion（动画）

## 本地开发 / Development

```bash
pnpm install
pnpm dev        # 启动开发服务器
pnpm build      # 构建产物（含构建信息与博客数据生成）
pnpm lint       # ESLint 检查
pnpm preview    # 预览构建产物
```

## 目录结构 / Structure

- `src/pages` — 页面组件
- `src/components` — 通用组件（含下载页 `Download.tsx`）
- `src/lib/nbs` — NBS 解析、Web Audio 合成、WAV/MIDI 转换、音频转 NBS 扒谱与播放调度（工具页 `/tools`）
- `src/hooks/useLatestRelease.ts` — 版本与各镜像下载源数据获取
- `src/i18n` — 多语言文案
- `content/blog` — 博客 Markdown 源文件（由 `scripts/build-blog.ts` 构建）
- `public/nbs` — 内置示例曲目（.nbs）
- `scripts` — 构建辅助脚本（`generate-demo-nbs.ts` 用于生成内置示例曲目）

## 实验性功能 / Experimental Features

`/tools` 下的 NBS 播放器、NBS 转换器与音频转 NBS 为实验性功能，不代表稳定，欢迎提交 PR 或反馈问题。  
_The NBS player, NBS converter and audio-to-NBS tool under `/tools` are experimental features, not guaranteed to be stable. PRs and feedback are welcome._

## 下载源说明 / Download Sources

下载页聚合多个下载渠道，所有镜像源均经项目方确认授权后收录（见 #59、#60）：

| 下载源 | 提供者 | 支持项目 | 授权情况 |
|--------|--------|----------|----------|
| GitHub 官方 | ZalithLauncher 项目方 | ZL1 / ZL2 | 官方渠道 |
| 枫源镜像 | [FrostLynx](https://frostlynx.work)（主站 [fyhub.cn](https://fyhub.cn)） | 仅 ZL2 | 已授权（#60） |
| 创想镜像 | [239LAN](https://github.com/239LAN)（主站 [mirror.cxsjmc.cn](https://mirror.cxsjmc.cn)） | 仅 ZL2 | 已授权（#59） |

默认下载源为枫源镜像，其余渠道可在下载页下拉框中切换。网页端下载链接统一跳转镜像主站验证页，由主站完成验证与节点调度，前端不直接调用程序下载 API。
