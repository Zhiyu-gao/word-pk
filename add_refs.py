from docx import Document
from copy import deepcopy

doc_path = '/Users/zhiyu/Documents/qwen-agent/9umxLsh1Uu/default/本科毕业设计（论文）开题报告-WordPK.docx'
doc = Document(doc_path)
table = doc.tables[0]

# 定位参考文献所在的合并单元格（第20行，第1列起为合并内容区）
ref_cell = table.rows[20].cells[1]
print(f'参考文献单元格初始段落数: {len(ref_cell.paragraphs)}')

# 取一条现有参考文献段落作为格式模板（第1段，对应原文献[1]）
template_para = ref_cell.paragraphs[1]
template_p_xml = template_para._p

# 待新增的7条参考文献（编号9-15）
new_refs = [
    '[9]索晋,王智栋.基于前后端分离系统的计算机编程算法[J].信息记录材料,2022,23(03):151-153.DOI:10.16009/j.cnki.cn13-1295/tq.2022.03.018.',
    '[10]徐智勇,戴祖旭.基于WebSocket协议的消息安全推送系统设计与实现[J].武汉工程大学学报,2024,46(03):310-316.DOI:10.19843/j.cnki.CN42-1779/TQ.202306003.',
    '[11]雷云祥,蒋其海,田杰,等.分布式架构下权限控制系统的设计与优化[J].吉首大学学报(自然科学版),2022,43(06):26-31.DOI:10.13438/j.cnki.jdzk.2022.06.006.',
    '[12]孙倩倩,王小青,沈任.基于React和Spring Boot的智能高校资产管理系统[J].软件工程与应用,2026,15(04):511-518.DOI:10.12677/sea.2026.154047.',
    '[13]Dindar M. An experimental study on the effects of gamified cooperation and competition on English vocabulary learning[J]. British Journal of Educational Technology, 2021, 52(1):174-196.DOI:10.1111/bjet.12977.',
    '[14]Panmei B, Waluyo B. The Pedagogical Use of Gamification in English Vocabulary Training and Learning in Higher Education[J]. Education Sciences, 2023, 13(1):24.DOI:10.3390/educsci13010024.',
    '[15]Bucko A, Vishi K, Krasniqi B, et al. Enhancing JWT Authentication and Authorization in Web Applications Based on User Behavior History[J]. Computers, 2023, 12(4):78.DOI:10.3390/computers12040078.'
]

# 逐条复制模板段落并替换文本，保证格式完全一致
for ref_text in new_refs:
    new_p = deepcopy(template_p_xml)
    # 清空模板里所有run的文本，保留第一个run，删除其余run
    runs = new_p.findall('.//{http://schemas.openxmlformats.org/wordprocessingml/2006/main}r')
    for r in runs[1:]:
        new_p.remove(r)
    # 设置第一个run的文本
    first_r = runs[0]
    t_elems = first_r.findall('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t')
    for t in t_elems[1:]:
        first_r.remove(t)
    t_elems[0].text = ref_text
    # 追加到单元格末尾
    ref_cell._tc.append(new_p)

print(f'新增后参考文献单元格段落数: {len(ref_cell.paragraphs)}')
doc.save(doc_path)
print('文档保存完成')
