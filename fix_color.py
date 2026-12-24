from docx import Document
from docx.shared import RGBColor

path = '/Users/zhiyu/Documents/word-pk/本科毕业设计任务书-高志羽.docx'
blank_path = '/Users/zhiyu/Library/Containers/com.tencent.xinWeChat/Data/Documents/xwechat_files/wxid_8ivfa7b98fbm52_fbad/temp/RWTemp/2026-12/6f5fae48f0475fffe8d02988a7787d0d/本科毕业设计（论文）学生手册2023修订 - 任务书_备份_20261222082035.docx'

doc = Document(path)
blank_doc = Document(blank_path)
black = RGBColor(0,0,0)

# 基础信息行（0-2）所有填写内容全部改黑
for row_idx in range(3):
    row = doc.tables[0].rows[row_idx]
    seen = set()
    for cell in row.cells:
        if id(cell._tc) in seen:
            continue
        seen.add(id(cell._tc))
        for para in cell.paragraphs:
            for run in para.runs:
                # 只改我们填写的文字，标签文字如果本来是黑色不动，红色的填写内容改黑
                if run.text.strip() and run.font.color and run.font.color.rgb == RGBColor(255,0,0):
                    # 跳过模板里的标签（题目、学院这些标签文字本来不是红色，红色的都是我们填的内容）
                    run.font.color.rgb = black

# 所有后续章节（行3之后）我们新增的内容，全部强制黑色
table = doc.tables[0]
for row_idx in range(3, len(table.rows)):
    row = table.rows[row_idx]
    seen = set()
    for cell in row.cells:
        if id(cell._tc) in seen:
            continue
        seen.add(id(cell._tc))
        for p_idx, para in enumerate(cell.paragraphs):
            for run in para.runs:
                # 保留模板自带的红色提示（“不少于10篇”那段是模板原有，在参考文献行的第4段）
                if row_idx == 16 and p_idx == 4:
                    continue
                if run.font.color and run.font.color.rgb == RGBColor(255,0,0):
                    run.font.color.rgb = black

doc.save(path)
print('红色字体修正完成，所有填写内容已改为黑色')
