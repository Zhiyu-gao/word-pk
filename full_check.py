from docx import Document
from docx.shared import RGBColor

proposal_path = '/Users/zhiyu/Documents/qwen-agent/9umxLsh1Uu/default/本科毕业设计（论文）开题报告-WordPK.docx'
taskbook_path = '/Users/zhiyu/Documents/word-pk/本科毕业设计任务书-高志羽.docx'

def check_doc(path, name):
    print(f'\n{"="*30}\n【{name}】检查报告\n{"="*30}')
    doc = Document(path)
    print(f'正文段落数: {len(doc.paragraphs)}，表格数: {len(doc.tables)}')

    # 颜色检查
    red_texts = []
    for p in doc.paragraphs:
        for r in p.runs:
            if r.font.color and r.font.color.rgb == RGBColor(255,0,0) and r.text.strip():
                red_texts.append(('正文', r.text[:50]))
    for t_idx, table in enumerate(doc.tables):
        for row_idx, row in enumerate(table.rows):
            seen = set()
            for cell in row.cells:
                if id(cell._tc) in seen:
                    continue
                seen.add(id(cell._tc))
                for p_idx, p in enumerate(cell.paragraphs):
                    for r in p.runs:
                        if r.font.color and r.font.color.rgb == RGBColor(255,0,0) and r.text.strip():
                            red_texts.append((f'表格行{row_idx}段{p_idx}', r.text[:50]))
    print(f'\n1. 红色文字条目数: {len(red_texts)}')
    for pos, text in red_texts:
        print(f'  - {pos}: {text}')

    # 表格结构
    if doc.tables:
        table = doc.tables[0]
        print(f'\n2. 主表格行数: {len(table.rows)}')
        # 检查空段落
        empty_para_count = 0
        for row in table.rows:
            seen = set()
            for cell in row.cells:
                if id(cell._tc) in seen:
                    continue
                seen.add(id(cell._tc))
                for p in cell.paragraphs:
                    if not p.text.strip():
                        empty_para_count +=1
        print(f'   表格内空白段落总数: {empty_para_count}')

        # 提取基础信息
        print('\n3. 基础信息:')
        for i in range(min(3, len(table.rows))):
            row = table.rows[i]
            texts = []
            seen = set()
            for cell in row.cells:
                if id(cell._tc) in seen:
                    continue
                seen.add(id(cell._tc))
                t = cell.text.strip().replace('\n','')
                if t:
                    texts.append(t)
            print(f'   行{i}: {" | ".join(texts)}')

        # 找参考文献
        ref_count = 0
        ref_start_row = -1
        for row_idx, row in enumerate(table.rows):
            cell = row.cells[0]
            text = cell.text
            if '参考文献' in text:
                ref_start_row = row_idx
                # 统计编号条目
                for p in cell.paragraphs:
                    p_text = p.text.strip()
                    if p_text.startswith('[') and ']' in p_text:
                        ref_count +=1
                break
        print(f'\n4. 参考文献起始行: {ref_start_row}，带编号文献数: {ref_count}')

        # 找进度
        schedule_rows = []
        for row_idx, row in enumerate(table.rows):
            first_cell = row.cells[0].text.strip()
            if first_cell.isdigit() and len(row.cells)>=5:
                stage_name = row.cells[1].text.strip()
                date = row.cells[5].text.strip() if len(row.cells)>5 else ''
                if stage_name:
                    schedule_rows.append((first_cell, stage_name[:30], date))
        print(f'\n5. 进度条目数: {len(schedule_rows)}')
        for num, stage, date in schedule_rows:
            print(f'   {num}. {stage} | {date}')

    return doc

proposal_doc = check_doc(proposal_path, '开题报告')
task_doc = check_doc(taskbook_path, '任务书')

# 一致性对比
print(f'\n{"="*30}\n【两份文件一致性对比】\n{"="*30}')
p_table = proposal_doc.tables[0]
t_table = task_doc.tables[0]

p_title = p_table.rows[0].cells[2].text.strip()
t_title = t_table.rows[0].cells[2].text.strip()
print(f'题目一致: {p_title == t_title}')
if p_title != t_title:
    print(f'开题题目: {p_title}\n任务书题目: {t_title}')

# 参考文献对比
p_refs = []
t_refs = []
for row in p_table.rows:
    cell = row.cells[0]
    if '参考文献' in cell.text:
        for p in cell.paragraphs:
            t = p.text.strip()
            if t.startswith('[') and ']' in t:
                p_refs.append(t)
        break
for row in t_table.rows:
    cell = row.cells[0]
    if '参考文献' in cell.text:
        for p in cell.paragraphs:
            t = p.text.strip()
            if t.startswith('[') and ']' in t:
                t_refs.append(t)
        break
print(f'开题文献数: {len(p_refs)}，任务书文献数: {len(t_refs)}，文献列表完全一致: {p_refs == t_refs}')
if p_refs != t_refs:
    for i in range(min(len(p_refs), len(t_refs))):
        if p_refs[i] != t_refs[i]:
            print(f'第{i+1}条不一致:\n开题: {p_refs[i]}\n任务书: {t_refs[i]}')
