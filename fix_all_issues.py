from docx import Document

proposal_path = '/Users/zhiyu/Documents/qwen-agent/9umxLsh1Uu/default/本科毕业设计（论文）开题报告-WordPK.docx'
taskbook_path = '/Users/zhiyu/Documents/word-pk/本科毕业设计任务书-高志羽.docx'

# 统一标准参考文献（15条，无多余空格）
standard_refs = [
    '[1]张娜婷.基于JavaScript技术的Web界面交互设计范式构建[J].信息记录材料,2026,27(04):61-63.DOI:10.16009/j.issn.1009-5624.2026.04.020.',
    '[2]吕艳阳.多人联机对战游戏的设计与实现[J].电脑知识与技术,2017,13(12):81-83+99.DOI:10.14004/j.cnki.ckt.2017.3834.',
    '[3]毛娟.基于HTML5和JavaScript的五子棋游戏的设计与实现[J].电脑知识与技术,2024,20(31):128-130+133.DOI:10.14004/j.cnki.ckt.2024.1619.',
    '[4]缑娟娟,王婧雯,李怡静,等.基于Web的游戏化编程平台设计与开发[J].电脑知识与技术,2023,19(06):33-38.DOI:10.14004/j.cnki.ckt.2023.0313.',
    '[5]吴正阳,胡浠雅,刘义航,等.游戏化教育体制下提高教学效率——寓教于乐的新途径[J].才智,2025,(13):161-164.',
    '[6]Khoshgoftar Z, Bagheri S, Sajadi S A, et al. Enhancing spatial intelligence and visual memory: Educational gamification to improve operating room scrub nurses\' skills[J]. Perioperative Care and Operating Room Management,2025,41:100588.DOI:10.1016/J.PCORM.2025.100588.',
    '[7]Platz L, Zauner M. Financial Literacy Games—Increasing Utility Value by Instructional Design in Upper Secondary Education[J]. Education Sciences,2025,15(2):227.DOI:10.3390/EDUCSCI15020227.',
    '[8]Wijewardena M, Neely J M. Online Multi-player Resource-Sharing Games with Bandit Feedback[J]. Dynamic Games and Applications,2025:1-36.DOI:10.1007/S13235-025-00676-W.',
    '[9]索晋,王智栋.基于前后端分离系统的计算机编程算法[J].信息记录材料,2022,23(03):151-153.DOI:10.16009/j.cnki.cn13-1295/tq.2022.03.018.',
    '[10]徐智勇,戴祖旭.基于WebSocket协议的消息安全推送系统设计与实现[J].武汉工程大学学报,2024,46(03):310-316.DOI:10.19843/j.cnki.CN42-1779/TQ.202306003.',
    '[11]雷云祥,蒋其海,田杰,等.分布式架构下权限控制系统的设计与优化[J].吉首大学学报(自然科学版),2022,43(06):26-31.DOI:10.13438/j.cnki.jdzk.2022.06.006.',
    '[12]孙倩倩,王小青,沈任.基于React和Spring Boot的智能高校资产管理系统[J].软件工程与应用,2026,15(04):511-518.DOI:10.12677/sea.2026.154047.',
    '[13]Dindar M, Ren L, Jarvenoja H. An experimental study on the effects of gamified cooperation and competition on English vocabulary learning[J]. British Journal of Educational Technology,2021,52(1):142-159.DOI:10.1111/bjet.12977.',
    '[14]Panmei B, Waluyo B. The Pedagogical Use of Gamification in English Vocabulary Training and Learning in Higher Education[J]. Education Sciences,2023,13(1):24.DOI:10.3390/educsci13010024.',
    '[15]Bucko A, Vishi K, Krasniqi B, et al. Enhancing JWT Authentication and Authorization in Web Applications Based on User Behavior History[J]. Computers,2023,12(4):78.DOI:10.3390/computers12040078.'
]

def clean_empty_paragraphs(doc):
    # 清理正文空白段落
    for p in list(doc.paragraphs):
        if not p.text.strip():
            p._p.getparent().remove(p._p)
    # 清理表格内空白段落（保留单元格必要结构，只删完全空白的多余段落）
    for table in doc.tables:
        for row in table.rows:
            seen = set()
            for cell in row.cells:
                if id(cell._tc) in seen:
                    continue
                seen.add(id(cell._tc))
                for p in list(cell.paragraphs)[1:]:
                    if not p.text.strip():
                        p._p.getparent().remove(p._p)

def fix_proposal():
    doc = Document(proposal_path)
    table = doc.tables[0]

    # 1. 修正日期错误：第4条进度（对应表格行，找到2026年02月28日的错误）
    for row in table.rows:
        for cell in row.cells:
            for p in cell.paragraphs:
                if '2026年02月28日' in p.text:
                    p.text = p.text.replace('2026年02月28日', '2027年02月28日')
                    print('已修正开题报告日期错误')

    # 2. 统一参考文献
    for row_idx, row in enumerate(table.rows):
        cell = row.cells[0]
        if '参考文献' in cell.text:
            # 保留标题和提示段落，删除原有文献段落
            paras = list(cell.paragraphs)
            keep_idx = 0
            for idx, p in enumerate(paras):
                if '参考文献' in p.text:
                    keep_idx = idx
                    break
            # 删除所有旧文献段
            for p in paras[keep_idx+1:]:
                if p.text.strip().startswith('['):
                    p._p.getparent().remove(p._p)
            # 追加标准文献
            template_p = cell.paragraphs[keep_idx]._p
            from copy import deepcopy
            for ref in standard_refs:
                new_p = deepcopy(template_p)
                ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
                rs = new_p.findall(f'{{{ns}}}r')
                for r in rs[1:]:
                    new_p.remove(r)
                ts = rs[0].findall(f'{{{ns}}}t')
                for t in ts[1:]:
                    rs[0].remove(t)
                ts[0].text = ref
                cell._tc.append(new_p)
            break

    clean_empty_paragraphs(doc)
    doc.save(proposal_path)
    print('开题报告修正完成')

def fix_taskbook():
    doc = Document(taskbook_path)
    table = doc.tables[0]
    # 统一参考文献
    for row_idx, row in enumerate(table.rows):
        cell = row.cells[0]
        if '参考文献' in cell.text:
            paras = list(cell.paragraphs)
            keep_idx = 0
            for idx, p in enumerate(paras):
                if '参考文献' in p.text:
                    keep_idx = idx
                    break
            for p in paras[keep_idx+1:]:
                if p.text.strip().startswith('['):
                    p._p.getparent().remove(p._p)
            template_p = cell.paragraphs[keep_idx]._p
            from copy import deepcopy
            for ref in standard_refs:
                new_p = deepcopy(template_p)
                ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
                rs = new_p.findall(f'{{{ns}}}r')
                for r in rs[1:]:
                    new_p.remove(r)
                ts = rs[0].findall(f'{{{ns}}}t')
                for t in ts[1:]:
                    rs[0].remove(t)
                ts[0].text = ref
                cell._tc.append(new_p)
            break

    clean_empty_paragraphs(doc)
    doc.save(taskbook_path)
    print('任务书修正完成')

fix_proposal()
fix_taskbook()
