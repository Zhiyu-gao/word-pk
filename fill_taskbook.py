from docx import Document
from copy import deepcopy

doc_path = '/Users/zhiyu/Library/Containers/com.tencent.xinWeChat/Data/Documents/xwechat_files/wxid_8ivfa7b98fbm52_fbad/temp/RWTemp/2026-12/6f5fae48f0475fffe8d02988a7787d0d/本科毕业设计（论文）学生手册2023修订 - 任务书.docx'
doc = Document(doc_path)
table = doc.tables[0]

# ========== 1. 基本信息填写 ==========
# 题目
table.rows[0].cells[2].text = '基于React和Python的实时单词竞技游戏的设计与实现'
# 学院、专业
table.rows[1].cells[2].text = '计算机与信息工程'
table.rows[1].cells[4].text = '数据科学与大数据技术'
# 班级、姓名、学号
table.rows[2].cells[2].text = '23数据A1'
table.rows[2].cells[4].text = '高志羽'
table.rows[2].cells[8].text = '20231113286'

# ========== 2. 课题主要研究内容 ==========
research_content = [
    '本课题设计并实现名为Word PK（单词大作战）的在线单词对战学习平台，采用前后端分离架构，前端基于React与TypeScript构建交互界面，后端基于Python FastAPI框架提供业务服务，借助WebSocket实现双方实时对战，具体研究内容如下：',
    '1. 词库构建与个性化词汇本管理：建立按难度分级的官方词库，结合词频数据筛选高频词与干扰释义；支持用户自建词汇本，对战出题支持官方词库、自建词库与混合三种来源模式，满足不同学习阶段的个性化需求。',
    '2. 实时双人对战机制：设计基于WebSocket的挑战—应战流程与回合制答题协议，实现限时作答、服务端统一计时与判分、超时判定和断线处理，保证对局状态在双方客户端的一致呈现。',
    '3. 用户体系与社交互动：实现注册登录、JWT鉴权与密码加密存储，构建好友申请与管理、在线聊天、留言板等社交功能，为对战提供关系链基础。',
    '4. 学习激励与成长体系：设计每日签到、积分奖励与奖品兑换机制，记录个人单词学习进度与对局战绩，结合排行榜形成“练习—对战—奖励”的正向循环，提升学习坚持度。',
    '5. 系统管理与数据一致性保障：提供管理员后台实现用户与词库管理；对答题判分、积分变更等关键操作采用事务化处理，保证并发场景下数据的原子性与一致性。'
]
content_cell = table.rows[3].cells[0]
# 清空原有占位，写入内容，保留段落格式
content_cell.text = research_content[0]
for para_text in research_content[1:]:
    p = content_cell.add_paragraph(para_text)

# ========== 3. 工作进度填写 ==========
schedule = [
    ('毕设动员，导师介绍课题，布置毕业设计（论文）任务', '2026年10月20日—2026年11月10日', ''),
    ('熟悉毕业设计任务目标和系统功能模块要求，查阅相关资料', '2026年11月11日—2026年11月30日', ''),
    ('进行需求分析，确定技术路线与目标，熟悉开发工具与平台，完成开题', '2026年12月01日—2026年12月30日', ''),
    ('开始系统设计与开发，完成主要模块的搭建与调试，以及模块初步测试', '2026年12月31日—2027年02月28日', ''),
    ('中期检查，根据要求完善系统设计与实现，开展系统联调与测试', '2027年03月01日—2027年03月25日', ''),
    ('完成论文撰写和修改，提交审阅和评阅', '2027年03月26日—2027年04月20日', ''),
    ('学生手册审查与毕业设计质量检测，提交毕业设计文档和光盘', '2027年04月21日—2027年05月05日', ''),
    ('审核材料，完成毕业论文答辩', '2027年05月06日—2027年05月15日', ''),
    ('二次答辩及毕业设计材料整理归档', '2027年05月16日—2027年05月20日', '')
]

# 现有进度模板行：行6是第1行，复制结构补全9行
template_row = table.rows[6]._tr
# 先填现有6行
for i in range(6):
    row = table.rows[6+i]
    stage_name, date, note = schedule[i]
    row.cells[1].text = stage_name
    row.cells[5].text = date
    row.cells[7].text = note

# 追加剩余3行
for i in range(6, 9):
    new_tr = deepcopy(template_row)
    table._tbl.append(new_tr)
    new_row = table.rows[-1]
    stage_name, date, note = schedule[i]
    new_row.cells[1].text = stage_name
    new_row.cells[5].text = date
    new_row.cells[7].text = note

# ========== 4. 参考文献（与开题报告一致，共15条，含6篇外文） ==========
refs = [
    '[1]张娜婷.基于JavaScript技术的Web界面交互设计范式构建[J].信息记录材料,2026,27(04):61-63.DOI:10.16009/j.issn.1009-5624.2026.04.020.',
    '[2]吕艳阳.多人联机对战游戏的设计与实现[J].电脑知识与技术,2017,13(12):81-83+99.DOI:10.14004/j.cnki.ckt.2017.3834.',
    '[3]毛娟.基于HTML5和JavaScript的五子棋游戏的设计与实现[J].电脑知识与技术,2024,20(31):128-130+133.DOI:10.14004/j.cnki.ckt.2024.1619.',
    '[4]缑娟娟,王婧雯,李怡静,等.基于Web的游戏化编程平台设计与开发[J].电脑知识与技术,2023,19(06):33-38.DOI:10.14004/j.cnki.ckt.2023.0313.',
    '[5]吴正阳,胡浠雅,刘义航,等.游戏化教育体制下提高教学效率——寓教于乐的新途径[J].才智,2025,(13):161-164.',
    '[6]Khoshgoftar Z, Bagheri S, Sajadi S A, et al. Enhancing spatial intelligence and visual memory: Educational gamification to improve operating room scrub nurses\' skills[J]. Perioperative Care and Operating Room Management, 2025,41:100588.DOI:10.1016/J.PCORM.2025.100588.',
    '[7]Platz L, Zauner M. Financial Literacy Games—Increasing Utility Value by Instructional Design in Upper Secondary Education[J]. Education Sciences, 2025,15(2):227.DOI:10.3390/EDUCSCI15020227.',
    '[8]Wijewardena M, Neely J M. Online Multi-player Resource-Sharing Games with Bandit Feedback[J]. Dynamic Games and Applications,2025:1-36.DOI:10.1007/S13235-025-00676-W.',
    '[9]索晋,王智栋.基于前后端分离系统的计算机编程算法[J].信息记录材料,2022,23(03):151-153.DOI:10.16009/j.cnki.cn13-1295/tq.2022.03.018.',
    '[10]徐智勇,戴祖旭.基于WebSocket协议的消息安全推送系统设计与实现[J].武汉工程大学学报,2024,46(03):310-316.DOI:10.19843/j.cnki.CN42-1779/TQ.202306003.',
    '[11]雷云祥,蒋其海,田杰,等.分布式架构下权限控制系统的设计与优化[J].吉首大学学报(自然科学版),2022,43(06):26-31.DOI:10.13438/j.cnki.jdzk.2022.06.006.',
    '[12]孙倩倩,王小青,沈任.基于React和Spring Boot的智能高校资产管理系统[J].软件工程与应用,2026,15(04):511-518.DOI:10.12677/sea.2026.154047.',
    '[13]Dindar M, Ren L, Jarvenoja H. An experimental study on the effects of gamified cooperation and competition on English vocabulary learning[J]. British Journal of Educational Technology,2021,52(1):142-159.DOI:10.1111/bjet.12977.',
    '[14]Panmei B, Waluyo B. The Pedagogical Use of Gamification in English Vocabulary Training and Learning in Higher Education[J]. Education Sciences,2023,13(1):24.DOI:10.3390/educsci13010024.',
    '[15]Bucko A, Vishi K, Krasniqi B, et al. Enhancing JWT Authentication and Authorization in Web Applications Based on User Behavior History[J]. Computers,2023,12(4):78.DOI:10.3390/computers12040078.'
]
ref_cell = table.rows[13].cells[0]
ref_cell.text = refs[0]
for ref in refs[1:]:
    ref_cell.add_paragraph(ref)

# ========== 5. 预期成果 ==========
expected_results = [
    '1. 交付一套可稳定运行的实时单词竞技Web平台（Word PK），完整实现双人实时对战、分级词库与自建词汇本、好友社交、签到积分激励、排行榜、管理员后台等全部规划功能，支持浏览器直接访问，无需额外安装客户端。',
    '2. 完成符合学校规范的本科毕业设计论文，完整包含需求分析、系统架构设计、数据库设计、核心功能实现、系统测试与总结等内容，逻辑清晰、格式规范。',
    '3. 系统通过功能测试、并发测试与兼容性测试，可实际用于英语词汇日常学习，也可支撑班级开展线上词汇竞赛，验证游戏化竞技机制对词汇学习坚持度与记忆效果的提升作用。'
]
result_cell = table.rows[14].cells[0]
result_cell.text = expected_results[0]
for res in expected_results[1:]:
    result_cell.add_paragraph(res)

# ========== 6. 提交材料清单 ==========
materials = [
    '1. 本科毕业设计（论文）纸质版与完整电子版文档。',
    '2. 系统全部前端、后端源代码与工程文件，以及可直接部署运行的构建产物。',
    '3. 系统部署说明文档、测试报告与用户操作手册。',
    '4. 系统运行功能截图、核心流程演示视频。',
    '5. 包含论文、源代码、文档与演示材料的电子光盘。'
]
material_cell = table.rows[15].cells[0]
material_cell.text = materials[0]
for mat in materials[1:]:
    material_cell.add_paragraph(mat)

# ========== 7. 任务执行日期 ==========
date_cell = table.rows[16].cells[0]
# 替换占位日期，保留签字位置
for para in date_cell.paragraphs:
    if '自' in para.text and '年' in para.text:
        para.text = '自 2026 年 10 月 20 日起，至 2027 年 05 月 20 日止。'

doc.save(doc_path)
print('任务书填写完成并保存')
