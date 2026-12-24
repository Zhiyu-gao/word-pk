from docx import Document

path = '/Users/zhiyu/Library/Containers/com.tencent.xinWeChat/Data/Documents/xwechat_files/wxid_8ivfa7b98fbm52_fbad/temp/RWTemp/2026-12/6f5fae48f0475fffe8d02988a7787d0d/本科毕业设计（论文）学生手册2023修订 - 任务书.docx'
doc = Document(path)
print('文件正常可读取，表格数量:', len(doc.tables))
table = doc.tables[0]
print('表格行数:', len(table.rows))
# 打印前几行确认内容
for i in range(5):
    print(f'行{i}文本:', table.rows[i].cells[0].text[:30])
