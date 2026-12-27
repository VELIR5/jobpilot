# JobPilot 0.2 产品调研与取舍

本次按求职者的实际任务比较公开可查的代码仓库、产品官网和帮助中心。商业产品列的是其公开披露的功能，未检查内部实现、付费账户或实际转化率。搜索结果不可能覆盖未公开的产品和所有地区版本。下列项目均为研究参考，未复制其代码、品牌、数据或界面资产。

## 可查阅源码的项目

| 产品 | 可借鉴的做法 | JobPilot 的选择 |
| --- | --- | --- |
| [Job-Ops](https://github.com/DaKheera47/job-ops) | 收集、筛选和申请分开处理 | 后台更新，用户匹配时不发送简历给采集器 |
| [Reactive Resume](https://github.com/reactive-resume/reactive-resume) | 用户可自托管并控制资料 | 原始文件私有存储，提供结构化导出和账户注销 |
| [Resume Matcher](https://github.com/srbhr/Resume-Matcher) | 逐岗位对照主简历 | 保留原件，列出关键词缺口、原文和面试问题 |
| [JobSpy](https://github.com/speedyapply/JobSpy) | 多来源规范化 | 支持授权的公开岗位源，不集成登录绕过和自动海投 |
| [Jobber](https://github.com/jobber-app/jobber) | 按阶段组织申请 | 五个阶段、筛选和历史记录 |
| [JobTracker](https://github.com/Tecnologer/jobtracker) | 职位、薪资、链接、阶段历史和导出 | 看板和真实发信状态分开，提供 JSON 导出 |
| [Job Application Tracker](https://github.com/waddington/job-application-tracker) | 面试轮次、跟进日程、录用比较 | 先做日期、笔记、日历导出，未实现多维录用比较 |
| [CareerDesk](https://github.com/xinhuangcs/CareerDesk) | 用职位原文准备面试 | 根据简历摘要和职位原文生成可核对的练习清单 |
| [career-ops-cn](https://github.com/pa1nrui1/career-ops-cn) | 先确认求职画像，再处理职位 | 先核对简历与偏好，逐项核对投递清单 |
| [ai-job-search-cn](https://github.com/sunyet-01/ai-job-search-cn) | 可直接粘贴职位描述 | 无需岗位库即可使用浏览器内的关键词对照和个人看板 |

## 国内外商业及托管服务

| 产品 | 公开功能 | 设计决策 |
| --- | --- | --- |
| [Teal](https://www.tealhq.com/tools/job-tracker) | 书签、职位笔记、跟进计划 | 基础追踪免费，添加职位不要求先交简历 |
| [Huntr](https://help.huntr.co/en/articles/10714568-plan-types-and-pricing) | 基础和专业工具分层 | 仅将增强的岗位准备工具列为可选收费项 |
| [Simplify](https://help.simplify.jobs/articles/5623502-whats-included-in-simplify-features-and-pricing) | 申请材料调整、自动填写 | 优先提供可复核的邮件预览，未实现浏览器自动填表 |
| [Jobright](https://jobright.ai/ai-job-match) | 综合技能、偏好和背景排序 | 评分展示依据，未知条件单列 |
| [Jobscan](https://www.jobscan.co/resume-scanner) | 缺失关键词和简历对照 | 提供浏览器内免费工具，不宣称通过 ATS 或录用概率 |
| [LinkedIn Job Tracker](https://www.linkedin.com/help/linkedin/answer/a8684146) | 收藏、跟踪进度 | 支持从匹配和投递两处加入同一份看板 |
| [BOSS 直聘简历](https://cv.zhipin.com/discover-tool/) | 目标岗位和短板诊断 | 按简历摘要逐项准备例证，避免编造能力 |
| [熊猫简历](https://www.pandaresume.cn/job-tracker) | 集中管理链接、备注和待办 | 手动录入、自定义跟进事项、日期及阶段 |
| [职得干](https://www.zjob.com/) | 推荐理由和隐私控制 | 保留来源、未知项和用户确认 |
| [求职方舟 AI](https://www.qiuzhifangzhou.com/doc/manual/job.html) | 岗位筛选、来源跳转 | 仅启用授权渠道，缺少邮箱时保留手动入口 |
| [DrawOffer 职绘](https://www.drawoffer.com/) | 职位相关的模拟面试与复盘 | 基于已有资料整理问题，复盘内容保存在私人笔记 |
| [爱得沃求职鸭](https://eduvoy.ai/candidate/) | 档案和跟进记录结合 | 小程序支持确认简历、编辑看板，网页负责付款和发信 |

## 商业假设与后续判断

首批用户假设为需要同时跟进多个机会的中文个人求职者。先验证用户是否愿意保存第一份职位、设置下一步并在一周内回来。首次体验无需账户，不收集演示区文本。采用明确价格、单次购买 30 天、到期不扣款的方式，先观察用户是否愿意为逐项准备清单付费。实际定价、市场和销售开关由运营方决定。

运营可按匿名汇总的有效付费账户数、未确认订单、岗位源健康和发信异常安排排查。尚无真实付费转化、留存或录用改善数据。上线后再以有依据的转化和访谈结果评估简历多版本、联系人管理、岗位订阅与录用比较。未经同意不要记录简历正文、邮件内容或个人操作轨迹作为分析数据。
