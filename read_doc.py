from docx import Document

doc_path = '/Users/zhiyu/Documents/qwen-agent/9umxLsh1Uu/default/本科毕业设计（论文）开题报告-WordPK.docx'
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
        row_text = []
        for c_idx, cell in enumerate(row.cells):
            cell_text = cell.text.strip().replace('\n', ' | ')
            row_text.append(f'[{c_idx}]{cell_text}')
        print(f'行{r_idx}: ' + ' '.join(row_text))
