import type { DatabaseSync } from 'node:sqlite';
import ExcelJS from 'exceljs';
import type { AnalyticsSummary } from '@savali/shared';

interface ExportOrderRow {
  id: string;
  order_number: string;
  table_code: string;
  table_label: string;
  status: string;
  subtotal: number;
  tax_amount: number;
  total_amount: number;
  notes: string;
  created_at: string;
  served_at: string | null;
}

interface ExportOrderItemRow {
  order_number: string;
  table_code: string;
  item_name_mr: string;
  item_name_en: string;
  category_name_en: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  notes: string;
  created_at: string;
}

interface ExportPaymentRow {
  id: string;
  bill_number: string;
  table_code: string;
  method: string;
  status: string;
  amount: number;
  received_amount: number | null;
  change_returned: number;
  utr_reference: string;
  confirmed_by: string | null;
  confirmed_at: string | null;
}

interface ExportMenuRow {
  id: string;
  category_mr: string;
  category_en: string;
  name_mr: string;
  name_en: string;
  price: number;
  is_available: number;
  needs_price_review: number;
  is_veg: number;
}

interface ExportTableRow {
  table_code: string;
  table_number: number;
  label: string;
  capacity: number;
  is_active: number;
  qr_version: number | null;
  total_orders: number;
}

function buildDateFilterClause(
  column: string,
  from?: string,
  to?: string,
): { clause: string; params: string[] } {
  const parts: string[] = [];
  const params: string[] = [];

  if (from) {
    parts.push(`${column} >= ?`);
    params.push(from.length === 10 ? `${from}T00:00:00.000Z` : from);
  }
  if (to) {
    parts.push(`${column} <= ?`);
    params.push(to.length === 10 ? `${to}T23:59:59.999Z` : to);
  }

  return {
    clause: parts.length > 0 ? parts.join(' AND ') : '1=1',
    params,
  };
}

function styleHeaderRow(sheet: ExcelJS.Worksheet): void {
  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFEFE6D5' },
    };
  });
}

export async function generateExcelWorkbookBuffer(
  db: DatabaseSync,
  analytics: AnalyticsSummary,
  from?: string,
  to?: string,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Hotel Savali Pure Veg Family Restaurant';
  workbook.created = new Date();

  const orderFilter = buildDateFilterClause('o.created_at', from, to);
  const paymentFilter = buildDateFilterClause('p.created_at', from, to);

  // 1. Orders
  const ordersSheet = workbook.addWorksheet('Orders');
  ordersSheet.columns = [
    { header: 'Order Number', key: 'orderNumber', width: 20 },
    { header: 'Table', key: 'table', width: 14 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Subtotal', key: 'subtotal', width: 12 },
    { header: 'Tax', key: 'tax', width: 12 },
    { header: 'Total', key: 'total', width: 12 },
    { header: 'Notes', key: 'notes', width: 28 },
    { header: 'Created At', key: 'createdAt', width: 24 },
    { header: 'Served At', key: 'servedAt', width: 24 },
  ];
  const orderRows = db
    .prepare(
      `SELECT o.id, o.order_number, t.table_code, t.label AS table_label, o.status,
              o.subtotal, o.tax_amount, o.total_amount, o.notes, o.created_at, o.served_at
       FROM orders o
       JOIN tables t ON t.id = o.table_id
       WHERE ${orderFilter.clause}
       ORDER BY o.created_at DESC`,
    )
    .all(...orderFilter.params) as unknown as ExportOrderRow[];

  for (const r of orderRows) {
    ordersSheet.addRow({
      orderNumber: r.order_number,
      table: `${r.table_code} (${r.table_label})`,
      status: r.status,
      subtotal: r.subtotal,
      tax: r.tax_amount,
      total: r.total_amount,
      notes: r.notes,
      createdAt: r.created_at,
      servedAt: r.served_at ?? '',
    });
  }
  styleHeaderRow(ordersSheet);

  // 2. Order Items
  const orderItemsSheet = workbook.addWorksheet('Order Items');
  orderItemsSheet.columns = [
    { header: 'Order Number', key: 'orderNumber', width: 20 },
    { header: 'Table', key: 'table', width: 12 },
    { header: 'Item (MR)', key: 'itemMr', width: 26 },
    { header: 'Item (EN)', key: 'itemEn', width: 26 },
    { header: 'Category', key: 'category', width: 20 },
    { header: 'Unit Price', key: 'unitPrice', width: 12 },
    { header: 'Qty', key: 'qty', width: 8 },
    { header: 'Line Total', key: 'lineTotal', width: 12 },
    { header: 'Notes', key: 'notes', width: 24 },
    { header: 'Created At', key: 'createdAt', width: 24 },
  ];
  const itemRows = db
    .prepare(
      `SELECT o.order_number, t.table_code, oi.item_name_mr, oi.item_name_en,
              oi.category_name_en, oi.unit_price, oi.quantity, oi.line_total, oi.notes, oi.created_at
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN tables t ON t.id = o.table_id
       WHERE ${orderFilter.clause}
       ORDER BY oi.created_at DESC`,
    )
    .all(...orderFilter.params) as unknown as ExportOrderItemRow[];

  for (const r of itemRows) {
    orderItemsSheet.addRow({
      orderNumber: r.order_number,
      table: r.table_code,
      itemMr: r.item_name_mr,
      itemEn: r.item_name_en,
      category: r.category_name_en,
      unitPrice: r.unit_price,
      qty: r.quantity,
      lineTotal: r.line_total,
      notes: r.notes,
      createdAt: r.created_at,
    });
  }
  styleHeaderRow(orderItemsSheet);

  // 3. Revenue
  const revenueSheet = workbook.addWorksheet('Revenue');
  revenueSheet.columns = [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Orders Count', key: 'ordersCount', width: 14 },
    { header: 'Subtotal', key: 'subtotal', width: 14 },
    { header: 'Tax', key: 'tax', width: 12 },
    { header: 'Discounts', key: 'discounts', width: 12 },
    { header: 'Net Revenue', key: 'netRevenue', width: 14 },
    { header: 'Confirmed Paid', key: 'confirmedPaid', width: 16 },
  ];
  const billDateFilter = buildDateFilterClause('created_at', from, to);
  const dailyOrderRows = db
    .prepare(
      `SELECT substr(o.created_at, 1, 10) AS day,
              COUNT(*) AS orders_count,
              COALESCE(SUM(o.subtotal), 0) AS subtotal,
              COALESCE(SUM(o.tax_amount), 0) AS tax,
              COALESCE(SUM(o.total_amount), 0) AS gross
       FROM orders o
       WHERE o.status NOT IN ('rejected', 'cancelled') AND ${orderFilter.clause}
       GROUP BY day
       ORDER BY day DESC`,
    )
    .all(...orderFilter.params) as Array<{
    day: string;
    orders_count: number;
    subtotal: number;
    tax: number;
    gross: number;
  }>;

  const dailyDiscountRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day, COALESCE(SUM(discount_amount), 0) AS discounts
       FROM bills
       WHERE ${billDateFilter.clause}
       GROUP BY day`,
    )
    .all(...billDateFilter.params) as Array<{ day: string; discounts: number }>;
  const discountsByDay = new Map(dailyDiscountRows.map((d) => [d.day, d.discounts]));

  const dailyPaidRows = db
    .prepare(
      `SELECT substr(p.created_at, 1, 10) AS day, COALESCE(SUM(p.amount), 0) AS paid
       FROM payments p
       WHERE p.status IN ('paid', 'cash_confirmed') AND ${paymentFilter.clause}
       GROUP BY day`,
    )
    .all(...paymentFilter.params) as Array<{ day: string; paid: number }>;
  const paidByDay = new Map(dailyPaidRows.map((p) => [p.day, p.paid]));

  for (const r of dailyOrderRows) {
    const disc = discountsByDay.get(r.day) ?? 0;
    revenueSheet.addRow({
      date: r.day,
      ordersCount: r.orders_count,
      subtotal: r.subtotal,
      tax: r.tax,
      discounts: disc,
      netRevenue: Math.max(0, Math.round((r.gross - disc) * 100) / 100),
      confirmedPaid: paidByDay.get(r.day) ?? 0,
    });
  }
  styleHeaderRow(revenueSheet);

  // 4. Payments
  const paymentsSheet = workbook.addWorksheet('Payments');
  paymentsSheet.columns = [
    { header: 'Payment ID', key: 'id', width: 38 },
    { header: 'Bill Number', key: 'billNumber', width: 20 },
    { header: 'Table', key: 'table', width: 12 },
    { header: 'Method', key: 'method', width: 10 },
    { header: 'Status', key: 'status', width: 16 },
    { header: 'Amount', key: 'amount', width: 12 },
    { header: 'Received', key: 'received', width: 12 },
    { header: 'Change Returned', key: 'changeReturned', width: 16 },
    { header: 'UTR Ref', key: 'utrRef', width: 20 },
    { header: 'Confirmed By', key: 'confirmedBy', width: 20 },
    { header: 'Confirmed At', key: 'confirmedAt', width: 24 },
  ];
  const payRows = db
    .prepare(
      `SELECT p.id, b.bill_number, t.table_code, p.method, p.status, p.amount,
              p.received_amount, p.change_returned, p.utr_reference, p.confirmed_by, p.confirmed_at
       FROM payments p
       JOIN bills b ON b.id = p.bill_id
       JOIN tables t ON t.id = p.table_id
       WHERE ${paymentFilter.clause}
       ORDER BY p.created_at DESC`,
    )
    .all(...paymentFilter.params) as unknown as ExportPaymentRow[];

  for (const r of payRows) {
    paymentsSheet.addRow({
      id: r.id,
      billNumber: r.bill_number,
      table: r.table_code,
      method: r.method,
      status: r.status,
      amount: r.amount,
      received: r.received_amount ?? '',
      changeReturned: r.change_returned ?? 0,
      utrRef: r.utr_reference,
      confirmedBy: r.confirmed_by ?? '',
      confirmedAt: r.confirmed_at ?? '',
    });
  }
  styleHeaderRow(paymentsSheet);

  // 5. Menu
  const menuSheet = workbook.addWorksheet('Menu');
  menuSheet.columns = [
    { header: 'ID', key: 'id', width: 28 },
    { header: 'Category (MR)', key: 'categoryMr', width: 22 },
    { header: 'Category (EN)', key: 'categoryEn', width: 22 },
    { header: 'Name (MR)', key: 'nameMr', width: 28 },
    { header: 'Name (EN)', key: 'nameEn', width: 28 },
    { header: 'Price', key: 'price', width: 10 },
    { header: 'Available', key: 'available', width: 12 },
    { header: 'Needs Price Review', key: 'needsPriceReview', width: 18 },
    { header: 'Veg', key: 'veg', width: 8 },
  ];
  const menuRows = db
    .prepare(
      `SELECT m.id, c.name_mr AS category_mr, c.name_en AS category_en,
              m.name_mr, m.name_en, m.price, m.is_available, m.needs_price_review, m.is_veg
       FROM menu_items m
       JOIN menu_categories c ON c.id = m.category_id
       WHERE m.is_deleted = 0 AND c.is_deleted = 0
       ORDER BY c.sort_order ASC, m.sort_order ASC`,
    )
    .all() as unknown as ExportMenuRow[];

  for (const r of menuRows) {
    menuSheet.addRow({
      id: r.id,
      categoryMr: r.category_mr,
      categoryEn: r.category_en,
      nameMr: r.name_mr,
      nameEn: r.name_en,
      price: r.price,
      available: r.is_available === 1 ? 'Yes' : 'No',
      needsPriceReview: r.needs_price_review === 1 ? 'Yes' : 'No',
      veg: r.is_veg === 1 ? 'Yes' : 'No',
    });
  }
  styleHeaderRow(menuSheet);

  // 6. Tables
  const tablesSheet = workbook.addWorksheet('Tables');
  tablesSheet.columns = [
    { header: 'Code', key: 'code', width: 12 },
    { header: 'Number', key: 'number', width: 10 },
    { header: 'Label', key: 'label', width: 14 },
    { header: 'Capacity', key: 'capacity', width: 10 },
    { header: 'Active', key: 'active', width: 10 },
    { header: 'Active QR Version', key: 'qrVersion', width: 18 },
    { header: 'Total Orders', key: 'totalOrders', width: 14 },
  ];
  const tableRows = db
    .prepare(
      `SELECT t.table_code, t.table_number, t.label, t.capacity, t.is_active,
              (SELECT q.version FROM qr_codes q WHERE q.table_id = t.id AND q.status = 'active' LIMIT 1) AS qr_version,
              (SELECT COUNT(*) FROM orders o WHERE o.table_id = t.id) AS total_orders
       FROM tables t
       ORDER BY t.table_number ASC`,
    )
    .all() as unknown as ExportTableRow[];

  for (const r of tableRows) {
    tablesSheet.addRow({
      code: r.table_code,
      number: r.table_number,
      label: r.label,
      capacity: r.capacity,
      active: r.is_active === 1 ? 'Yes' : 'No',
      qrVersion: r.qr_version ?? '',
      totalOrders: r.total_orders,
    });
  }
  styleHeaderRow(tablesSheet);

  // 7. Daily Summary
  const dailySummarySheet = workbook.addWorksheet('Daily Summary');
  dailySummarySheet.columns = [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Total Orders', key: 'totalOrders', width: 14 },
    { header: 'Completed', key: 'completed', width: 12 },
    { header: 'Rejected/Cancelled', key: 'rejectedCancelled', width: 18 },
    { header: 'Gross Sales', key: 'grossSales', width: 14 },
    { header: 'Cash Confirmed', key: 'cashConfirmed', width: 16 },
    { header: 'UPI/QR Paid', key: 'upiQrPaid', width: 14 },
  ];
  const dailySummaryRows = db
    .prepare(
      `SELECT substr(o.created_at, 1, 10) AS day,
              COUNT(*) AS total_orders,
              SUM(CASE WHEN o.status = 'served' THEN 1 ELSE 0 END) AS completed,
              SUM(CASE WHEN o.status IN ('rejected', 'cancelled') THEN 1 ELSE 0 END) AS rejected_cancelled,
              COALESCE(SUM(CASE WHEN o.status NOT IN ('rejected', 'cancelled') THEN o.total_amount ELSE 0 END), 0) AS gross_sales
       FROM orders o
       WHERE ${orderFilter.clause}
       GROUP BY day
       ORDER BY day DESC`,
    )
    .all(...orderFilter.params) as Array<{
    day: string;
    total_orders: number;
    completed: number;
    rejected_cancelled: number;
    gross_sales: number;
  }>;

  const cashByDayRows = db
    .prepare(
      `SELECT substr(p.created_at, 1, 10) AS day,
              COALESCE(SUM(CASE WHEN p.status = 'cash_confirmed' THEN p.amount ELSE 0 END), 0) AS cash_confirmed,
              COALESCE(SUM(CASE WHEN p.status = 'paid' THEN p.amount ELSE 0 END), 0) AS upi_qr_paid
       FROM payments p
       WHERE ${paymentFilter.clause}
       GROUP BY day`,
    )
    .all(...paymentFilter.params) as Array<{
    day: string;
    cash_confirmed: number;
    upi_qr_paid: number;
  }>;
  const cashMap = new Map(cashByDayRows.map((c) => [c.day, c]));

  for (const r of dailySummaryRows) {
    const pay = cashMap.get(r.day);
    dailySummarySheet.addRow({
      date: r.day,
      totalOrders: r.total_orders,
      completed: r.completed,
      rejectedCancelled: r.rejected_cancelled,
      grossSales: r.gross_sales,
      cashConfirmed: pay?.cash_confirmed ?? 0,
      upiQrPaid: pay?.upi_qr_paid ?? 0,
    });
  }
  styleHeaderRow(dailySummarySheet);

  // 8. Analytics
  const analyticsSheet = workbook.addWorksheet('Analytics');
  analyticsSheet.columns = [
    { header: 'Metric', key: 'metric', width: 24 },
    { header: 'Key', key: 'key', width: 32 },
    { header: 'Value', key: 'value', width: 24 },
  ];
  analyticsSheet.addRow({
    metric: 'Summary',
    key: 'Today Revenue',
    value: analytics.todayRevenue,
  });
  analyticsSheet.addRow({
    metric: 'Summary',
    key: 'Order Count',
    value: analytics.orderCount,
  });
  analyticsSheet.addRow({
    metric: 'Summary',
    key: 'Average Order Value (AOV)',
    value: analytics.averageOrderValue,
  });

  for (const item of analytics.popularItems) {
    analyticsSheet.addRow({
      metric: 'Popular Item',
      key: `${item.nameEn} (${item.nameMr})`,
      value: `Qty: ${item.quantity}, Revenue: ${item.revenue}`,
    });
  }
  for (const cat of analytics.popularCategories) {
    analyticsSheet.addRow({
      metric: 'Popular Category',
      key: `${cat.categoryNameEn} (${cat.categoryNameMr})`,
      value: `Qty: ${cat.quantity}, Revenue: ${cat.revenue}`,
    });
  }
  for (const hour of analytics.peakHours) {
    analyticsSheet.addRow({
      metric: 'Peak Hour',
      key: hour.label,
      value: `Orders: ${hour.orders}, Revenue: ${hour.revenue}`,
    });
  }
  styleHeaderRow(analyticsSheet);

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
