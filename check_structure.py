from docx import Document
path = '/Users/zhiyu/Documents/word-pk/本科毕业设计任务书-高志羽.docx'
doc = Document(path)
table = doc.tables[0]
check_rows = [12,13,14,15,16,17,18,19]
for i in check_rows:
    first_text = table.rows[i].cells[0].text[:40].replace('\n',' ')
    print(f'行{i}: {first_text}')
