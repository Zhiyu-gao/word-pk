from docx import Document

doc_path = '/Users/zhiyu/Library/Containers/com.tencent.xinWeChat/Data/Documents/xwechat_files/wxid_8ivfa7b98fbm52_fbad/temp/RWTemp/2026-12/6f5fae48f0475fffe8d02988a7787d0d/本科毕业设计（论文）学生手册2023修订 - 任务书.docx'
doc = Document(doc_path)

print('=== 所有段落内容 ===')
for i, para in enumerate(doc.paragraphs):
    text = para.text.strip()
    if text:
        print(f'[{i}] 样式:{para.style.name} | {text}')

print('\n=== 表格内容 ===')
for t_idx, table in enumerate(doc.tables):
    print(f'--- 表格 {t_idx} ---')
    for r_idx, row in enumerate(table.rows):
        # 去重合并单元格
        seen = set()
        row_text = []
        for c_idx, cell in enumerate(row.cells):
            cell_id = id(cell._tc)
            if cell_id in seen:
                continue
            seen.add(cell_id)
            cell_text = cell.text.strip().replace('\n', ' | ')
            row_text.append(f'[{c_idx}]{cell_text}')
        print(f'行{r_idx}: ' + ' '.join(row_text))
