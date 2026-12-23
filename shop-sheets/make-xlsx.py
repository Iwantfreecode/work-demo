#!/usr/bin/env python3
"""Builds shop-template.xlsx (opens in Google Sheets) from the sample data in Logic.gs.
Run: python3 make-xlsx.py    (needs node and openpyxl)"""
import datetime as dt, json, os, subprocess
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.chart import BarChart, Reference

here = os.path.dirname(os.path.abspath(__file__))
js = ("const fs=require('fs');const S=new Function(fs.readFileSync(process.argv[1],'utf8')+';return Shop')();"
      "process.stdout.write(JSON.stringify(S.sample('2026-12-23')))")
data = json.loads(subprocess.check_output(['node', '-e', js, os.path.join(here, 'Logic.gs')]))

GREEN, PALE, LINE, MARIGOLD, RED = '14443A', 'F3F6F1', 'D5DED7', 'FCEFD0', 'FBE3DC'
thin = Side(style='thin', color=LINE)
day = lambda s: dt.date.fromisoformat(s)

def font(size=11, bold=False, color='1D2B26'):
    return Font(name='Sarabun', size=size, bold=bold, color=color)

def header(ws, row, col, titles):
    for i, t in enumerate(titles):
        c = ws.cell(row, col + i, t)
        c.font = font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor=GREEN)
        c.alignment = Alignment(vertical='center')
    ws.row_dimensions[row].height = 24

def widths(ws, w):
    for k, v in w.items():
        ws.column_dimensions[k].width = v

def body(ws, ref, fmt=None):
    for row in ws[ref]:
        for c in row:
            c.font = font(); c.border = Border(bottom=thin)
            if fmt: c.number_format = fmt

wb = Workbook()
summ = wb.active; summ.title = 'สรุป'
prod = wb.create_sheet('สินค้า')
moves = wb.create_sheet('รายการ')
money = wb.create_sheet('รายรับรายจ่าย')
helpws = wb.create_sheet('วิธีใช้')

# ---- products ----
P_LAST, M_LAST, E_LAST = 200, 10000, 2000
header(prod, 1, 1, ['รหัส', 'ชื่อสินค้า', 'หมวด', 'หน่วย', 'ต้นทุน', 'ราคาขาย', 'ขั้นต่ำ', 'ยอดตั้งต้น', 'คงเหลือ', 'สถานะ', 'ควรสั่ง', 'ลำดับต้องสั่ง'])
for i, p in enumerate(data['products']):
    r = i + 2
    for c, v in enumerate([p['code'], p['name'], p['cat'], p['unit'], p['cost'], p['price'], p['min'], p['opening']], 1):
        prod.cell(r, c, v)
for r in range(2, P_LAST + 1):
    mv = f"รายการ!$E$2:$E${M_LAST}"
    by = lambda t: f'SUMIFS({mv},รายการ!$C$2:$C${M_LAST},$A{r},รายการ!$B$2:$B${M_LAST},"{t}")'
    prod[f'I{r}'] = f'=IF($A{r}="","",$H{r}+{by("รับเข้า")}-{by("ขาย")}+{by("ปรับยอด")})'
    prod[f'J{r}'] = f'=IF($A{r}="","",IF(I{r}<0,"ติดลบ",IF(I{r}=0,"หมด",IF(I{r}<=G{r},"ใกล้หมด","พอ"))))'
    prod[f'K{r}'] = f'=IF($A{r}="","",IF(I{r}<=G{r},MAX(G{r}*2-I{r},0),""))'
    prod[f'L{r}'] = f'=IF($A{r}="","",IF(I{r}<=G{r},COUNT($K$2:K{r}),""))'
body(prod, f'A2:L{len(data["products"]) + 1}')
widths(prod, {'A': 8, 'B': 28, 'C': 12, 'D': 9, 'E': 10, 'F': 11, 'G': 9, 'H': 12, 'I': 11, 'J': 11, 'K': 10, 'L': 13})
prod.freeze_panes = 'C2'
prod.conditional_formatting.add(f'A2:K{P_LAST}', FormulaRule(formula=['OR($J2="หมด",$J2="ติดลบ")'], fill=PatternFill('solid', bgColor=RED)))
prod.conditional_formatting.add(f'A2:K{P_LAST}', FormulaRule(formula=['$J2="ใกล้หมด"'], fill=PatternFill('solid', bgColor=MARIGOLD)))

# ---- movements ----
header(moves, 1, 1, ['วันที่', 'ประเภท', 'รหัส', 'ชื่อสินค้า', 'จำนวน', 'ราคา/หน่วย', 'ยอดเงิน', 'ต้นทุน/หน่วย', 'หมายเหตุ'])
names = {p['code']: p['name'] for p in data['products']}
for i, m in enumerate(data['moves']):
    r = i + 2
    vals = [day(m['date']), m['type'], m['code'], names[m['code']], m['qty'], m['price'], m['qty'] * m['price'], m['cost']]
    for c, v in enumerate(vals, 1):
        moves.cell(r, c, v)
body(moves, f'A2:I{len(data["moves"]) + 1}')
for r in range(2, len(data['moves']) + 200):
    moves[f'A{r}'].number_format = 'd mmm yyyy'
widths(moves, {'A': 13, 'B': 11, 'C': 8, 'D': 28, 'E': 9, 'F': 12, 'G': 11, 'H': 13, 'I': 24})
moves.freeze_panes = 'A2'
for rng, formula in [(f'B2:B{M_LAST}', '"ขาย,รับเข้า,ปรับยอด"'), (f'C2:C{M_LAST}', f"'สินค้า'!$A$2:$A${P_LAST}")]:
    dv = DataValidation(type='list', formula1=formula, allow_blank=True); dv.add(rng); moves.add_data_validation(dv)

# ---- money ----
header(money, 1, 1, ['วันที่', 'ประเภท', 'หมวด', 'รายละเอียด', 'จำนวนเงิน'])
for i, x in enumerate(data['money']):
    r = i + 2
    for c, v in enumerate([day(x['date']), x['type'], x['cat'], x['note'], x['amount']], 1):
        money.cell(r, c, v)
body(money, f'A2:E{len(data["money"]) + 1}')
for r in range(2, 300):
    money[f'A{r}'].number_format = 'd mmm yyyy'; money[f'E{r}'].number_format = '#,##0'
widths(money, {'A': 13, 'B': 11, 'C': 16, 'D': 30, 'E': 13})
money.freeze_panes = 'A2'
dv = DataValidation(type='list', formula1='"รายจ่าย,รายรับ"', allow_blank=True); dv.add(f'B2:B{E_LAST}'); money.add_data_validation(dv)

# ---- summary ----
widths(summ, {'A': 30, 'B': 17, 'C': 4, 'D': 30, 'E': 12, 'F': 12})
summ.sheet_view.showGridLines = False
summ['A1'] = data['shop']; summ['A1'].font = font(20, True, GREEN); summ.row_dimensions[1].height = 34
summ['A2'] = 'เดือน (พิมพ์วันที่ 1 ของเดือน)'; summ['A2'].font = font(color='5C6B64')
summ['B2'] = day('2026-12-01'); summ['B2'].number_format = 'mmmm yyyy'
summ['B2'].fill = PatternFill('solid', fgColor=MARIGOLD); summ['B2'].font = font(bold=True)

def month_sum(sheet, last, value, date, extra=''):
    return f'SUMIFS({sheet}!${value}$2:${value}${last},{sheet}!${date}$2:${date}${last},">="&$B$2,{sheet}!${date}$2:${date}${last},"<"&EDATE($B$2,1){extra})'

sales = month_sum('รายการ', M_LAST, 'G', 'A', f',รายการ!$B$2:$B${M_LAST},"ขาย"')
bought = month_sum('รายการ', M_LAST, 'G', 'A', f',รายการ!$B$2:$B${M_LAST},"รับเข้า"')
exp = month_sum('รายรับรายจ่าย', E_LAST, 'E', 'A', f',รายรับรายจ่าย!$B$2:$B${E_LAST},"รายจ่าย"')
inc = month_sum('รายรับรายจ่าย', E_LAST, 'E', 'A', f',รายรับรายจ่าย!$B$2:$B${E_LAST},"รายรับ"')
cogs = (f'SUMPRODUCT((รายการ!$B$2:$B${M_LAST}="ขาย")*(รายการ!$A$2:$A${M_LAST}>=$B$2)*(รายการ!$A$2:$A${M_LAST}<EDATE($B$2,1)),'
        f'รายการ!$E$2:$E${M_LAST},รายการ!$H$2:$H${M_LAST})')
rows = [(4, 'ยอดขาย', '=' + sales), (5, '− ต้นทุนของที่ขาย', '=' + cogs), (6, '+ รายรับอื่น', '=' + inc),
        (7, '− ค่าใช้จ่าย', '=' + exp), (8, 'กำไรสุทธิ', '=B4-B5+B6-B7'),
        (10, 'เงินเข้า (ขาย + รายรับอื่น)', '=B4+B6'), (11, 'เงินออก (ซื้อของ + ค่าใช้จ่าย)', '=' + bought + '+B7'), (12, 'เงินสดสุทธิ', '=B10-B11')]
for r, label, f in rows:
    a, b = summ.cell(r, 1, label), summ.cell(r, 2, f)
    b.number_format = '#,##0;-#,##0;0'
    big = r == 8
    for c in (a, b):
        c.font = font(16 if big else 11, big or r == 12, GREEN if big else '1D2B26'); c.border = Border(bottom=thin)
    if big:
        a.fill = b.fill = PatternFill('solid', fgColor=PALE)
        summ.row_dimensions[r].height = 30

header(summ, 3, 4, ['ต้องสั่งเพิ่ม', 'คงเหลือ', 'ควรสั่ง'])
for n in range(1, 12):
    r = 3 + n
    match = f'MATCH({n},สินค้า!$L$2:$L${P_LAST},0)'
    for col, src in [('D', 'B'), ('E', 'I'), ('F', 'K')]:
        summ[f'{col}{r}'] = f'=IFERROR(INDEX(สินค้า!${src}$2:${src}${P_LAST},{match}),"")'
        summ[f'{col}{r}'].font = font(); summ[f'{col}{r}'].border = Border(bottom=thin)

header(summ, 15, 1, ['ยอดขายรายวัน', 'บาท'])
for d in range(31):
    r = 16 + d
    summ[f'A{r}'] = f'=IF(MONTH($B$2+{d})=MONTH($B$2),DAY($B$2+{d}),"")'
    summ[f'B{r}'] = (f'=IF(A{r}="","",SUMIFS(รายการ!$G$2:$G${M_LAST},รายการ!$B$2:$B${M_LAST},"ขาย",'
                     f'รายการ!$A$2:$A${M_LAST},">="&($B$2+{d}),รายการ!$A$2:$A${M_LAST},"<"&($B$2+{d + 1})))')
    for c in (summ[f'A{r}'], summ[f'B{r}']):
        c.font = font(); c.border = Border(bottom=thin); c.alignment = Alignment(horizontal='right')
    summ[f'B{r}'].number_format = '#,##0'
chart = BarChart(); chart.type = 'col'; chart.title = 'ยอดขายรายวัน'; chart.legend = None
chart.add_data(Reference(summ, min_col=2, min_row=16, max_row=46), titles_from_data=False)
chart.set_categories(Reference(summ, min_col=1, min_row=16, max_row=46))
chart.series[0].graphicalProperties.solidFill = GREEN
chart.x_axis.delete = False; chart.y_axis.delete = False
chart.height, chart.width = 7.5, 15
summ.add_chart(chart, 'D15')

# ---- help ----
helpws.column_dimensions['A'].width = 90
for i, t in enumerate([
        'วิธีใช้ (ข้อมูลในไฟล์นี้เป็นร้านสมมติ)',
        '1. แท็บ “สินค้า” ใส่ของในร้าน ราคา ต้นทุน และจำนวนขั้นต่ำ',
        '2. แท็บ “รายการ” เลือกประเภท รหัส แล้วพิมพ์จำนวน (สคริปต์เติมวันที่ ชื่อ ราคา ให้)',
        '3. แท็บ “รายรับรายจ่าย” ใส่ค่าเช่า ค่าไฟ ค่าแรง และรายรับอื่น',
        '4. แท็บ “สรุป” ดูกำไร เงินเข้าออก และของที่ต้องสั่ง',
        'ติดตั้งครั้งเดียว: ทำตาม SETUP.md แล้วกดเมนู ร้านค้า > เปิดใช้แจ้งเตือน',
        'นับสต๊อกแล้วไม่ตรง: เพิ่มรายการประเภท “ปรับยอด” (ใส่ติดลบได้)'], 1):
    c = helpws.cell(i, 1, t); c.font = font(16 if i == 1 else 12, i == 1, GREEN if i == 1 else '1D2B26')
    c.alignment = Alignment(wrap_text=True, vertical='center'); helpws.row_dimensions[i].height = 26

for ws in wb:
    ws.sheet_properties.tabColor = GREEN
    ws.page_setup.fitToWidth = 1
out = os.path.join(here, 'shop-template.xlsx')
wb.save(out)
print(out, len(data['moves']), 'rows')
