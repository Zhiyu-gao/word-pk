from docx import Document
from docx.shared import RGBColor

path = '/Users/zhiyu/Documents/word-pk/本科毕业设计任务书-高志羽.docx'
doc = Document(path)

print('=== 查找非黑色/红色字体 ===')
# 检查正文段落
for p_idx, para in enumerate(doc.paragraphs):
    for r_idx, run in enumerate(para.runs):
        color = run.font.color
        if color and color.rgb:
            rgb = color.rgb
            if rgb != RGBColor(0,0,0):
                print(f'正文段落{p_idx} run{r_idx}: 颜色{rgb} 文本:{run.text[:30]}')

# 检查表格
for t_idx, table in enumerate(doc.tables):
    for row_idx, row in enumerate(table.rows):
        seen_tc = set()
        for cell_idx, cell in enumerate(row.cells):
            if id(cell._tc) in seen_tc:
                continue
            seen_tc.add(id(cell._tc))
            for p_idx, para in enumerate(cell.paragraphs):
                for r_idx, run in enumerate(para.runs):
                    color = run.font.color
                    if color and color.rgb:
                        rgb = color.rgb
                        if rgb != RGBColor(0,0,0):
                            print(f'表格行{row_idx}单元格{cell_idx}段落{p_idx} run{r_idx}: 颜色{rgb} 文本:{run.text[:40]}')
