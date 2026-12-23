// Sinh testcases/ShopQA_TestCases.xlsx từ testcases/data/*.json
// Chạy: cd testcases/tools && npm install && npm run build
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { GUIDE, ROADMAP, LEAD_EXERCISES, ACCOUNTS } from './static-sheets.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const dataDir = process.env.TC_DATA_DIR || path.join(root, 'testcases', 'data');
const outFile = process.env.TC_OUT || path.join(root, 'testcases', 'ShopQA_TestCases.xlsx');
const specFile = path.join(root, 'docs', 'SPEC.md');

const CREATED_AT = process.env.TC_CREATED_AT || '19/12/2026';
const CREATED_BY = process.env.TC_CREATED_BY || '';

// ---------------- Bộ cột chuẩn của team (32 cột) + 2 cột mở rộng cho dự án luyện tập ----------------
const COLUMNS = [
  ['Mã TC', 16], ['Tiêu đề', 46], ['Module / Chức năng', 22], ['Mã requirement', 18], ['Mã scenario', 12], ['Nền tảng', 11],
  ['Điều kiện tiên quyết', 42], ['Các bước thực hiện', 60], ['Dữ liệu test', 34], ['Kết quả mong đợi', 60],
  ['Độ ưu tiên', 11], ['Loại test', 12], ['Loại kịch bản', 12], ['Kỹ thuật thiết kế', 18],
  ['Trạng thái tự động hóa', 16], ['Tầng test', 9], ['Công cụ / Framework', 14], ['Mã / Đường dẫn script', 18], ['Bộ test', 17],
  ['Lý do không tự động hóa', 30], ['Kết quả lần chạy auto gần nhất', 16], ['Người viết script', 14],
  ['Kết quả thực tế', 30], ['Trạng thái', 12], ['Mã bug', 12], ['Môi trường / Build', 16], ['Người thực hiện', 14], ['Ngày chạy', 12],
  ['Người tạo', 12], ['Ngày tạo', 12], ['Người review', 12], ['Ghi chú', 34],
  ['Cấp độ (luyện tập)', 12], ['Kiến thức / kỹ năng luyện', 30],
];
// Hai cột chỉ có ở sheet "Thử thách nâng cao": case thuộc loại gì, nhóm QA nào thường làm
const CHALLENGE_COLUMNS = [['Loại case', 24], ['Nhóm QA phụ trách', 22]];
const CHALLENGE_MODULE = 'ADV';

const ALLOWED = {
  priority: ['Cao', 'Trung bình', 'Thấp'],
  testType: ['Chức năng', 'Bảo mật', 'Hiệu năng', 'Tương thích', 'Khả dụng'],
  scenarioType: ['Positive', 'Negative', 'Edge case'],
  technique: ['Phân vùng tương đương', 'Giá trị biên', 'Bảng quyết định', 'Chuyển trạng thái', 'Use case', 'Pairwise', 'Đoán lỗi', 'Kinh nghiệm'],
  automation: ['Manual', 'Cần tự động hóa', 'Đã tự động hóa', 'Không thể tự động hóa'],
  layer: ['', 'Unit', 'API', 'UI', 'E2E'],
  level: ['Junior', 'Mid', 'Senior', 'Lead'],
};
const STATUS_VALUES = ['Chưa test', 'Đạt', 'Không đạt', 'Bị chặn', 'Bỏ qua'];
const FORBIDDEN = ['hoạt động bình thường', 'hiển thị đúng', 'như mong đợi', 'không có lỗi'];

// Thứ tự module và nhóm sheet
const GROUPS = [
  { sheet: '1. Xác thực & Tài khoản', modules: ['AUTH', 'ACC', 'MFA'] },
  { sheet: '2. Sản phẩm & Giỏ hàng', modules: ['CAT', 'CART', 'CPN', 'PRC'] },
  { sheet: '3. Đơn hàng & Thanh toán', modules: ['ORD', 'PAY', 'RET', 'RETP', 'FLS', 'SHP', 'APV', 'REV', 'NTF'] },
  { sheet: '4. Quản trị', modules: ['ADM'] },
  { sheet: '5. Phân quyền & Bảo mật', modules: ['RBAC', 'SEC'] },
  { sheet: '6. Dữ liệu & Test API', modules: ['DATA', 'TST'] },
  { sheet: '7. UI Playground', modules: ['PG'] },
  { sheet: '8. Phi chức năng & E2E', modules: ['NFR', 'E2E'] },
  // App mobile: mỗi tính năng một sheet
  { sheet: '9. Mobile - Tài khoản', modules: ['MOB'] },
  { sheet: '10. Mobile - Sản phẩm', modules: ['MOBP'] },
  { sheet: '11. Mobile - Giỏ hàng', modules: ['MOBC'] },
  { sheet: '12. Mobile - Đặt hàng', modules: ['MOBO'] },
  { sheet: '13. Mobile - Đơn hàng', modules: ['MOBD'] },
  { sheet: '14. Mobile - Thanh toán thẻ', modules: ['MOBT'] },
  { sheet: '15. Mobile - Mở app từ link', modules: ['MOBL'] },
  { sheet: '16. Mobile - Đăng nhập Google', modules: ['MOBG'] },
  { sheet: '17. Mobile - Flash sale', modules: ['MOBF'] },
  // Đề mở nhiều chủ đề, lời giải ở docs/ADVANCED_ANSWERS.md
  { sheet: '18. Thử thách nâng cao', modules: [CHALLENGE_MODULE] },
  { sheet: '19. Mobile - Trả hàng', modules: ['MOBR'] },
  { sheet: '20. Mobile - Realtime', modules: ['MOBW'] },
  { sheet: '21. WebSocket', modules: ['WS'] },
];
const MODULE_NAMES = {
  AUTH: 'Đăng ký, đăng nhập, phiên', ACC: 'Tài khoản & địa chỉ', MFA: 'Xác thực nâng cao (2FA, Google, phiên)', CAT: 'Danh mục & sản phẩm', CART: 'Giỏ hàng', CPN: 'Mã giảm giá',
  PRC: 'Tính tiền', ORD: 'Đặt hàng & đơn hàng', PAY: 'Thanh toán & webhook', RET: 'Trả hàng & hoàn tiền', RETP: 'Ảnh kèm yêu cầu trả hàng', FLS: 'Flash sale & tồn kho giới hạn', SHP: 'Phí ship, VAT, giao nhiều địa chỉ', APV: 'API v2 & tương thích ngược', REV: 'Đánh giá', NTF: 'Thông báo & realtime', WS: 'WebSocket',
  ADM: 'Trang quản trị', RBAC: 'Phân quyền', SEC: 'Bảo mật', DATA: 'Toàn vẹn dữ liệu', TST: 'API hỗ trợ test',
  PG: 'UI Playground', NFR: 'Phi chức năng', E2E: 'Luồng đầu-cuối', MOB: 'App mobile', MOBP: 'App mobile – Sản phẩm', MOBC: 'App mobile – Giỏ hàng', MOBO: 'App mobile – Đặt hàng', MOBD: 'App mobile – Đơn hàng', MOBT: 'App mobile – Thanh toán thẻ', MOBL: 'App mobile – Mở app từ link', MOBG: 'App mobile – Đăng nhập Google', MOBF: 'App mobile – Flash sale', MOBR: 'App mobile – Trả hàng', MOBW: 'App mobile – Realtime', ADV: 'Thử thách nâng cao (đề mở)',
};
const moduleOf = (id) => id.split('-')[1];

// ---------------- Đọc dữ liệu ----------------
const files = fs.readdirSync(dataDir).filter((f) => f.endsWith('.json') && !f.startsWith('issues-'));
const cases = files.flatMap((f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')));
const issues = fs
  .readdirSync(dataDir)
  .filter((f) => f.startsWith('issues-') && f.endsWith('.json'))
  .flatMap((f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')));

// ---------------- Kiểm tra dữ liệu ----------------
const warnings = [];
const seen = new Set();
for (const tc of cases) {
  if (seen.has(tc.id)) warnings.push(`${tc.id}: trùng mã`);
  seen.add(tc.id);
  if (!/^TC-[A-Z0-9]+-\d{3}$/.test(tc.id)) warnings.push(`${tc.id}: mã sai định dạng`);
  for (const [k, vals] of Object.entries(ALLOWED)) if (!vals.includes(tc[k] ?? '')) warnings.push(`${tc.id}: ${k}="${tc[k]}" không thuộc bộ giá trị`);
  if (tc.automation === 'Cần tự động hóa' && !tc.layer) warnings.push(`${tc.id}: thiếu Tầng test`);
  if (tc.automation !== 'Cần tự động hóa' && tc.layer) warnings.push(`${tc.id}: có Tầng test nhưng không Cần tự động hóa`);
  if (['Manual', 'Không thể tự động hóa'].includes(tc.automation) && !tc.noAutoReason) warnings.push(`${tc.id}: thiếu Lý do không tự động hóa`);
  if (moduleOf(tc.id) === CHALLENGE_MODULE && (!tc.category || !tc.role)) warnings.push(`${tc.id}: thiếu Loại case hoặc Nhóm QA phụ trách`);
  if (!tc.steps?.length) warnings.push(`${tc.id}: không có bước`);
  for (const e of tc.expected ?? []) if (e.step < 1 || e.step > tc.steps.length) warnings.push(`${tc.id}: kết quả tham chiếu bước ${e.step} không tồn tại`);
  const text = [tc.title, ...tc.steps, ...(tc.expected ?? []).map((e) => e.text), tc.notes].join(' ').toLowerCase();
  for (const f of FORBIDDEN) if (text.includes(f)) warnings.push(`${tc.id}: có cụm từ cấm "${f}"`);
  if (/\bB[0-6]\d\b|lỗi cố ý/.test([tc.title, ...tc.steps, ...(tc.expected ?? []).map((e) => e.text), tc.notes].join(' '))) warnings.push(`${tc.id}: nhắc tới mã lỗi cố ý`);
}

const levelRank = Object.fromEntries(ALLOWED.level.map((l, i) => [l, i]));
const allModules = GROUPS.flatMap((g) => g.modules);
cases.sort((a, b) => allModules.indexOf(moduleOf(a.id)) - allModules.indexOf(moduleOf(b.id)) || a.id.localeCompare(b.id));
for (const m of allModules) {
  const list = cases.filter((c) => moduleOf(c.id) === m);
  for (let i = 1; i < list.length; i++) if (levelRank[list[i].level] < levelRank[list[i - 1].level]) warnings.push(`${list[i].id}: cấp độ thấp hơn case trước (${list[i - 1].id}) – chưa xếp từ dễ tới khó`);
}
const unknownModules = [...new Set(cases.map((c) => moduleOf(c.id)))].filter((m) => !allModules.includes(m));
if (unknownModules.length) warnings.push(`Module không có trong GROUPS: ${unknownModules.join(', ')}`);

// ---------------- Requirement trong SPEC ----------------
const spec = fs.readFileSync(specFile, 'utf8');
const reqs = [];
const clean = (s) => s.replace(/\*\*|`/g, '').replace(/\s+/g, ' ').trim();
for (const line of spec.split('\n')) {
  const m = line.match(/^\s*-\s*\*\*(REQ-[A-Z]+-\d+)(.*?)\*\*\s*(.*)$/);
  if (m) {
    const head = clean(m[2]).replace(/^[–:-]\s*/, '').replace(/:$/, '');
    const desc = clean([head, m[3]].filter(Boolean).join(': '));
    reqs.push({ id: m[1], desc: desc.length > 220 ? `${desc.slice(0, 217)}...` : desc });
  }
}
if (!reqs.find((r) => r.id === 'REQ-RBAC-01')) reqs.push({ id: 'REQ-RBAC-01', desc: 'Ma trận quyền theo vai trò customer / staff / admin (SPEC mục 12.1)' });
const reqOrder = (id) => allModules.indexOf(id.split('-')[1]);
reqs.sort((a, b) => (reqOrder(a.id) === -1 ? 99 : reqOrder(a.id)) - (reqOrder(b.id) === -1 ? 99 : reqOrder(b.id)) || a.id.localeCompare(b.id, 'en', { numeric: true }));

const reqRefs = (tc) => (tc.req || '').match(/REQ-[A-Z]+-\d+/g) ?? [];
for (const tc of cases) for (const r of reqRefs(tc)) if (!reqs.find((x) => x.id === r)) warnings.push(`${tc.id}: tham chiếu ${r} không có trong SPEC`);

// ---------------- Định dạng ô ----------------
const toRow = (tc) => [
  tc.id,
  tc.title,
  tc.module,
  tc.req,
  tc.scenario ?? '',
  tc.platform,
  (tc.preconditions ?? []).map((p) => `- ${p}`).join('\n'),
  tc.steps.map((s, i) => `${i + 1}. ${s}`).join('\n'),
  tc.data ?? '',
  (tc.expected ?? []).map((e) => `Bước ${e.step}: ${e.text}`).join('\n'),
  tc.priority,
  tc.testType,
  tc.scenarioType,
  tc.technique,
  tc.automation,
  tc.layer ?? '',
  '',
  '',
  tc.suite ?? '',
  tc.noAutoReason ?? '',
  '',
  '',
  '',
  'Chưa test',
  '',
  '',
  '',
  '',
  CREATED_BY,
  CREATED_AT,
  '',
  tc.notes ?? '',
  tc.level,
  tc.skills ?? '',
];

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3864' } };
const EXT_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF7030A0' } };
const BORDER = { top: { style: 'thin', color: { argb: 'FFD0D7E5' } }, left: { style: 'thin', color: { argb: 'FFD0D7E5' } }, bottom: { style: 'thin', color: { argb: 'FFD0D7E5' } }, right: { style: 'thin', color: { argb: 'FFD0D7E5' } } };
const LEVEL_FILL = { Junior: 'FFE2F0D9', Mid: 'FFDDEBF7', Senior: 'FFF3E5F5', Lead: 'FFFCE4D6' };
const listFormula = (vals) => [`"${vals.join(',')}"`];

function styleHeader(row, extFrom = 99) {
  row.height = 34;
  row.eachCell((c, i) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = i >= extFrom ? EXT_FILL : HEADER_FILL;
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = BORDER;
  });
}

function simpleSheet(wb, name, headers, rows, widths) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = headers.map((h, i) => ({ header: h, width: widths[i] ?? 20 }));
  styleHeader(ws.getRow(1));
  rows.forEach((r) => {
    const row = ws.addRow(r);
    row.eachCell({ includeEmpty: true }, (c) => {
      c.alignment = { vertical: 'top', wrapText: true };
      c.border = BORDER;
    });
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  return ws;
}

// ---------------- Workbook ----------------
const wb = new ExcelJS.Workbook();
wb.creator = 'ShopQA';
wb.created = new Date();

// Sheet Hướng dẫn
{
  const ws = wb.addWorksheet('Hướng dẫn');
  ws.columns = [{ width: 28 }, { width: 110 }];
  ws.addRow(['Bộ test case ShopQA – website bán hàng luyện kiểm thử']).font = { bold: true, size: 16, color: { argb: 'FF1F3864' } };
  ws.mergeCells('A1:B1');
  ws.addRow([]);
  for (const [k, v] of GUIDE) {
    const row = ws.addRow([k, v]);
    if (!v) {
      row.getCell(1).font = { bold: true, size: 13, color: { argb: 'FF1F3864' } };
      ws.mergeCells(`A${row.number}:B${row.number}`);
    } else {
      row.getCell(1).font = { bold: true };
      row.eachCell((c) => (c.alignment = { vertical: 'top', wrapText: true }));
    }
  }
  ws.addRow([]);
  const t = ws.addRow(['Tài khoản mẫu', '']);
  t.getCell(1).font = { bold: true, size: 13, color: { argb: 'FF1F3864' } };
  for (const [email, info] of ACCOUNTS) {
    const r = ws.addRow([email, info]);
    r.eachCell((c) => (c.alignment = { vertical: 'top', wrapText: true }));
  }
}

// Sheet Tổng quan
{
  const ws = wb.addWorksheet('Tổng quan');
  ws.columns = [{ width: 30 }, { width: 12 }, { width: 10 }, { width: 10 }, { width: 10 }, { width: 10 }, { width: 10 }, { width: 14 }, { width: 10 }, { width: 10 }];
  ws.addRow(['Tổng quan bộ test case']).font = { bold: true, size: 15, color: { argb: 'FF1F3864' } };
  ws.addRow([`Tổng số: ${cases.length} test case · Ngày tạo: ${CREATED_AT}`]);
  ws.addRow([]);
  const head = ws.addRow(['Module', 'Mã', 'Junior', 'Mid', 'Senior', 'Lead', 'Tổng', 'Cần tự động hóa', 'Smoke', 'Bảo mật']);
  styleHeader(head);
  const count = (list, f) => list.filter(f).length;
  for (const m of allModules) {
    const list = cases.filter((c) => moduleOf(c.id) === m);
    const r = ws.addRow([MODULE_NAMES[m], m, ...ALLOWED.level.map((l) => count(list, (c) => c.level === l)), list.length, count(list, (c) => c.automation === 'Cần tự động hóa'), count(list, (c) => (c.suite || '').includes('Smoke')), count(list, (c) => c.testType === 'Bảo mật')]);
    r.eachCell((c) => (c.border = BORDER));
  }
  const tot = ws.addRow(['Tổng', '', ...ALLOWED.level.map((l) => count(cases, (c) => c.level === l)), cases.length, count(cases, (c) => c.automation === 'Cần tự động hóa'), count(cases, (c) => (c.suite || '').includes('Smoke')), count(cases, (c) => c.testType === 'Bảo mật')]);
  tot.font = { bold: true };
  tot.eachCell((c) => (c.border = BORDER));
  ws.addRow([]);
  const dims = [
    ['Loại kịch bản', 'scenarioType'],
    ['Loại test', 'testType'],
    ['Kỹ thuật thiết kế', 'technique'],
    ['Trạng thái tự động hóa', 'automation'],
    ['Tầng test (case cần tự động hóa)', 'layer'],
    ['Nền tảng', 'platform'],
    ['Độ ưu tiên', 'priority'],
    ['Loại case (sheet Thử thách nâng cao)', 'category'],
  ];
  for (const [label, key] of dims) {
    const h = ws.addRow([label, 'Số case']);
    styleHeader(h);
    const tally = {};
    for (const c of cases) if (c[key]) tally[c[key]] = (tally[c[key]] ?? 0) + 1;
    for (const [k, v] of Object.entries(tally).sort((a, b) => b[1] - a[1])) ws.addRow([k, v]).eachCell((c) => (c.border = BORDER));
    ws.addRow([]);
  }
}

// Các sheet test case
const allValidations = [
  [11, ALLOWED.priority],
  [12, ALLOWED.testType],
  [13, ALLOWED.scenarioType],
  [14, ALLOWED.technique],
  [15, ALLOWED.automation],
  [16, ['Unit', 'API', 'UI', 'E2E']],
  [24, STATUS_VALUES],
  [33, ALLOWED.level],
];
for (const g of GROUPS) {
  const list = cases.filter((c) => g.modules.includes(moduleOf(c.id)));
  if (!list.length) continue;
  const ws = wb.addWorksheet(g.sheet, { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
  const challenge = g.modules.includes(CHALLENGE_MODULE);
  const columns = challenge ? [...COLUMNS, ...CHALLENGE_COLUMNS] : COLUMNS;
  ws.columns = columns.map(([h, w]) => ({ header: h, width: w }));
  styleHeader(ws.getRow(1), 33);
  for (const tc of list) {
    const row = ws.addRow(challenge ? [...toRow(tc), tc.category, tc.role] : toRow(tc));
    row.eachCell({ includeEmpty: true }, (c, col) => {
      c.alignment = { vertical: 'top', wrapText: true };
      c.border = BORDER;
      if (col === 33) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LEVEL_FILL[tc.level] } };
    });
    row.getCell(1).font = { bold: true };
    for (const [col, vals] of allValidations) row.getCell(col).dataValidation = { type: 'list', allowBlank: true, formulae: listFormula(vals) };
  }
  const last = list.length + 1;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: last, column: columns.length } };
  ws.addConditionalFormatting({
    ref: `X2:X${last}`,
    rules: [
      { type: 'containsText', operator: 'containsText', text: 'Không đạt', style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFF8CBAD' } } } },
      { type: 'containsText', operator: 'containsText', text: 'Đạt', style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFC6EFCE' } } } },
      { type: 'containsText', operator: 'containsText', text: 'Bị chặn', style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFEB9C' } } } },
    ],
  });
}

// RTM
{
  const rows = [];
  for (const r of reqs) {
    const tcs = cases.filter((c) => reqRefs(c).includes(r.id)).map((c) => c.id);
    rows.push([r.id, r.desc, MODULE_NAMES[r.id.split('-')[1]] ?? r.id.split('-')[1], tcs.length, tcs.join(', '), tcs.length ? 'Đã phủ' : 'Chưa phủ']);
  }
  const ws = simpleSheet(wb, 'RTM', ['Mã requirement', 'Mô tả (trích SPEC)', 'Module', 'Số TC', 'Mã TC', 'Độ phủ'], rows, [16, 70, 22, 8, 60, 11]);
  ws.addConditionalFormatting({ ref: `F2:F${rows.length + 1}`, rules: [{ type: 'containsText', operator: 'containsText', text: 'Chưa phủ', style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFF8CBAD' } } } }] });
  const other = cases.filter((c) => !reqRefs(c).length);
  if (other.length) {
    ws.addRow([]);
    ws.addRow(['Case tham chiếu mục SPEC không có mã REQ', other.map((c) => `${c.id} (${c.req})`).join(', ')]).eachCell((c) => (c.alignment = { wrapText: true, vertical: 'top' }));
  }
}

simpleSheet(wb, 'Lộ trình học', ['Giai đoạn', 'Cấp độ', 'Thời lượng gợi ý', 'Mục tiêu', 'Việc cần làm trong ShopQA', 'Tự đánh giá đạt khi'], ROADMAP, [16, 10, 12, 40, 80, 45]);
simpleSheet(wb, 'Bài tập Lead', ['Mã', 'Chủ đề', 'Đề bài', 'Đầu ra cần nộp', 'Gợi ý dữ liệu / công cụ trong ShopQA'], LEAD_EXERCISES, [8, 24, 70, 40, 50]);
simpleSheet(
  wb,
  'Vấn đề phát hiện',
  ['Mã', 'Vấn đề', 'Trích dẫn hoặc vị trí', 'Đề xuất cho PO'],
  issues.map((i) => [i.id, i.issue, i.where, i.suggestion]),
  [14, 70, 30, 60]
);

await wb.xlsx.writeFile(outFile);

// ---------------- Báo cáo ----------------
const uncovered = reqs.filter((r) => !cases.some((c) => reqRefs(c).includes(r.id))).map((r) => r.id);
console.log(`Đã ghi ${path.relative(root, outFile)}: ${cases.length} test case, ${reqs.length} requirement, ${issues.length} vấn đề.`);
console.log(`Requirement chưa phủ (${uncovered.length}): ${uncovered.join(', ') || 'không có'}`);
// Cập nhật cột "Case phát hiện" trong docs/BUGS_ANSWER_KEY.md theo trường catchesBugs
const keyFile = path.join(root, 'docs', 'BUGS_ANSWER_KEY.md');
if (process.argv.includes('--answer-key') && fs.existsSync(keyFile)) {
  const byBug = {};
  for (const c of cases) for (const b of c.catchesBugs ?? []) (byBug[b] ??= []).push(c.id);
  const MAX = 6;
  const lines = fs.readFileSync(keyFile, 'utf8').split('\n').map((line) => {
    const m = line.match(/^\| (B\d\d) \|/);
    if (!m || line.split('|').length < 11) return line; // chỉ bảng đáp án chính (9 cột)
    const ids = byBug[m[1]] ?? [];
    const cell = ids.length ? ids.slice(0, MAX).join(', ') + (ids.length > MAX ? ` và ${ids.length - MAX} case khác` : '') : '(chưa có case)';
    return line.replace(/\|[^|]*\|\s*$/, `| ${cell} |`);
  });
  fs.writeFileSync(keyFile, lines.join('\n'));
  console.log(`Đã cập nhật cột "Case phát hiện" trong ${path.relative(root, keyFile)}`);
}
if (process.argv.includes('--bugs')) {
  const map = {};
  for (const c of cases) for (const b of c.catchesBugs ?? []) (map[b] ??= []).push(c.id);
  const ids = Array.from({ length: 64 }, (_, i) => `B${String(i + 1).padStart(2, '0')}`);
  for (const b of ids) console.log(`${b}: ${(map[b] ?? []).join(', ') || '— CHƯA CÓ CASE'}`);
}
if (warnings.length) {
  console.log(`\nCảnh báo (${warnings.length}):`);
  warnings.forEach((w) => console.log(`  - ${w}`));
  process.exitCode = 1;
}
