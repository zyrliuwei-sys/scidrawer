# SciDrawer 绘图工具与案例库

2026-12-17 · 第一批本地验收记录

## 页面清单

新增 16 个路径，更新原有的 `/templates`。下表列英文路径，中文版使用 `/zh` 前缀。工具页可直接填写描述、添加参考图，也可先用专用字段生成可编辑的提示词。

| 路径                                | 用途                                                         |
| ----------------------------------- | ------------------------------------------------------------ |
| `/tools`                            | 从五种科研绘图场景进入工具，保留通用绘图、图形摘要和海报入口 |
| `/mechanism-diagram-generator`      | 按触发因素、关键对象、关系、结果和区室组织因果图             |
| `/biological-pathway-generator`     | 表达节点、分支、反馈与终点                                   |
| `/drug-mechanism-of-action-diagram` | 分开填写干预、靶点、作用方式、下游效应和证据                 |
| `/experimental-workflow-generator`  | 根据用户提供的步骤、对照和读出组织流程                       |
| `/cell-signaling-pathway-generator` | 按受体、信号组分及细胞内外空间位置安排信号图                 |
| `/templates`                        | 全部案例、六类筛选和本地搜索，同一案例可出现在多个分类       |

### 案例详情

以下路径接在 `/templates/` 后。每页提供读图说明、可复制和修改的提示词、核对要点、背景资料和关联工具。提示词按参考画面重新编写，重绘会因输入与模型而变化。背景资料说明主题，各图均未记录专家复核，不能据此认定图中关系已经科学验证。

| 案例           | 路径末段                          | 站内原图名                                   |
| -------------- | --------------------------------- | -------------------------------------------- |
| 信号转导       | `signal-transduction-diagram`     | `signaling-cascade`                          |
| 通路抑制       | `pathway-inhibition-diagram`      | `ai-mechanism-diagram-generator`             |
| 突触传递       | `synaptic-transmission-diagram`   | `synapse-transmission`                       |
| 药物递送       | `drug-delivery-mechanism-diagram` | `rna-therapeutic-delivery`                   |
| 抗体与靶点结合 | `antibody-target-binding-diagram` | `therapeutic-response`，图表和数值为模拟示意 |
| 单细胞分析     | `single-cell-analysis-workflow`   | `single-cell-workflow`                       |
| 微流控流程     | `microfluidic-workflow-diagram`   | `microfluidic-workflow`                      |
| 器官芯片       | `organ-on-chip-diagram`           | `how-it-works-organ-chip`                    |
| 动物细胞结构   | `animal-cell-structure-diagram`   | `cellular-architecture`                      |
| CRISPR-Cas9    | `crispr-cas9-diagram`             | `crispr-repair`                              |

原图来自项目已有的公开图库。通路抑制沿用 `public/imgs/guides/` 的 WebP，抗体图来自 `public/imgs/hero/`，其余来自 `public/imgs/generated/`。新压缩的九张 WebP 存在 `public/imgs/templates/`。没有从用户任务、上传记录或私人研究中选图。

- [工具配置、图片与各条参考文献](../src/content/figure-catalog.ts)集中维护地址、分类、图片、资料来源、相邻案例和教程。
- [英文文案](../messages/en.json)和[中文文案](../messages/zh.json)使用 `fig.*` 键。[页面元数据](../src/content/figure-seo.ts)提供独立标题、描述、语言版本、分享图和面包屑。
- 首页导航、热门配图、图形摘要页和机制图教程增加相关入口。保留原工作台、模板库内原有工具及教程的 URL，无需重定向或数据库变更。

## 生成和统计

用户选择示例时仅传入公开模板代号。点击生成后，当前标签页通过会话存储移交草稿，登录后恢复。支付返回后由用户确认下一次生成。免费首图、普通通道 3 分钟排队、积分与付费优先规则沿用原服务。生成耗时另计。

[事件实现](../src/lib/figure-events.ts)复用已有统计脚本，优先使用 gtag，缺失时尝试 Plausible。工具访问、案例访问与使用、创建任务、观察到成功或失败、工作台发起结账均可按公开工具和模板代号区分。新增事件不传提示词、图片、账户或订单信息。关闭标签页后发生的结果可能漏记。结账开始不代表支付成功。本轮没有新增跨会话归因、注册完成、下载完成或实际支付成功的统计。

## 本地验收与上线后检查

| 维度         | 检查范围                                | 发现的问题                         | 已修复                                                                     | 仍需关注                                                       |
| ------------ | --------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 搜索与分享   | 本地站点地图的 69 个中英文网址          | 部分旧页无分享图，定价页无一级标题 | 设置缺省预览并保留专用图，补齐定价页标题。检查通过                         | 正式环境的数据库文章、Google Search Console 网址检查和实际收录 |
| 新页面与链接 | 34 个语言版本、66 个站内目标、10 张配图 | 原模板页语言参数缺失               | 逐页验证标题、描述、规范链接、语言链接、面包屑与示例预填。未知案例返回 404 | 发布后复核站点地图、`/llms.txt` 和 `/llms-full.txt`            |
| 草稿与权限   | 模板、摘要、登录、积分不足和结账返回    | 旧摘要和结账链接曾携带提示词       | 改用会话存储，账号相关页面增加禁止索引响应头                               | 浏览器存储限制、第三方登录及实际支付回调                       |

- `pnpm build`、`pnpm cf:build`、变更文件 Prettier 和 `git diff --check` 通过。未发布到生产。
- `node --import tsx --test tests/figure-catalog.test.ts` 通过 5 项。`pnpm test:image-billing` 通过 20 项，另 2 项 D1 专用测试在 `pnpm test:image-billing:d1` 中一并通过，共 22 项。
- Chrome 在隔离测试库验证注册和邮箱登录、示例预填、五种表单、保留手写内容和 320 / 375 像素布局。生成、排队、失败、积分不足、结账和返回用模拟接口验证，未发起真实扣费或第三方出图。
- `pnpm exec tsc --noEmit --incremental false` 仍有 8 个原有错误，涉及工作区引用图、旧提示词表单、图片轮播、EvoLink、项目与存储服务。本次修复原模板页的语言类型错误，未引入新错误。

## 选题取舍

原清单中的药物递送、CRISPR-Cas9 有对应素材。细胞凋亡、自噬、铁死亡、MAPK、PI3K-AKT、PD-1/PD-L1、PCR 和 Western blot 暂缺匹配且可核对的公开图，先用上表中其余八个主题。学科页、竞品对比、论文解析及相近的通用绘图入口暂缓。已有的通用绘图、摘要和海报工具继续集中在工具目录。

正式发布后可按周对照搜索查询、ChatGPT 引荐、工具访问、模板使用和生成成功情况。某个主题有连续需求，再补对应案例并复核科学内容。样本不足时先观察原始人数，避免根据少量点击判断付费意愿。
