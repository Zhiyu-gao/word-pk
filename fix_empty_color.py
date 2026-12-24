from docx import Document
from docx.shared import RGBColor

path = '/Users/zhiyu/Documents/word-pk/本科毕业设计任务书-高志羽.docx'
doc = Document(path)
black = RGBColor(0,0,0)
table = doc.tables[0]

for row_idx in range(len(table.rows)):
    row = table.rows[row_idx]
    seen = set()
    for cell in row.cells:
        if id(cell._tc) in seen:
            continue
        seen.add(id(cell._tc))
        for p_idx, para in enumerate(cell.paragraphs):
            for run in para.runs:
                if run.font.color and run.font.color.rgb == RGBColor(255,0,0):
                    # 保留模板原生提示（参考文献行16第4段）
                    if row_idx == 16 and p_idx == 4 and run.text.strip():
                        continue
                    run.font.color.rgb = black

doc.save(path)
print('空run颜色修正完成')
