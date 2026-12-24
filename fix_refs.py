from docx import Document

doc_path = '/Users/zhiyu/Documents/qwen-agent/9umxLsh1Uu/default/本科毕业设计（论文）开题报告-WordPK.docx'
doc = Document(doc_path)
table = doc.tables[0]
ref_cell = table.rows[20].cells[1]

# 修正映射：原文本片段 -> 完整修正后的条目
fixes = {
    '[2]': '[2]吕艳阳.多人联机对战游戏的设计与实现[J].电脑知识与技术,2017,13(12):81-83+99.DOI:10.14004/j.cnki.ckt.2017.3834.',
    '[6]': '[6]Khoshgoftar Z, Bagheri S, Sajadi S A, et al. Enhancing spatial intelligence and visual memory: Educational gamification to improve operating room scrub nurses\' skills[J]. Perioperative Care and Operating Room Management, 2025,41:100588.DOI:10.1016/J.PCORM.2025.100588.',
    '[13]': '[13]Dindar M, Ren L, Jarvenoja H. An experimental study on the effects of gamified cooperation and competition on English vocabulary learning[J]. British Journal of Educational Technology, 2021,52(1):142-159.DOI:10.1111/bjet.12977.'
}

for para in ref_cell.paragraphs:
    for prefix, full_text in fixes.items():
        if para.text.startswith(prefix):
            # 保留格式，替换第一个run的文本，清空其余run
            runs = para.runs
            runs[0].text = full_text
            for r in runs[1:]:
                r.text = ''
            print(f'已修正 {prefix}')

doc.save(doc_path)
print('修正完成并保存')
