import * as XLSX from 'xlsx';
import type { MasterItem, SystemStockImportItem } from '../types';

export const parseExcelFile = async (file: File): Promise<MasterItem[]> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];

        const jsonRows: any[] = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        if (!jsonRows || jsonRows.length === 0) {
          resolve([]);
          return;
        }

        const items: MasterItem[] = jsonRows.map((row, index) => {
          // Normalize column keys to lowercase and trim spaces for robust matching
          const lowerKeyMap: Record<string, any> = {};
          Object.keys(row).forEach((k) => {
            const cleanKey = k.trim().toLowerCase().replace(/\s+/g, '');
            lowerKeyMap[cleanKey] = row[k];
          });

          // 1. Medicine Type / ชนิดยา
          const medicineType = String(
            lowerKeyMap['medicinetype'] ||
            lowerKeyMap['medicine_type'] ||
            lowerKeyMap['ชนิดยา'] ||
            lowerKeyMap['ประเภทยา'] ||
            lowerKeyMap['type'] ||
            ''
          ).trim();

          // 2. Barcode (รองรับ: BARCODE สินค้าผู้ต้อง, BARCODE, บาร์โค้ด)
          const barcode = String(
            lowerKeyMap['barcodeสินค้าผู้ต้อง'] ||
            lowerKeyMap['barcodeสินค้าผู้ต้องฯ'] ||
            lowerKeyMap['barcodeผู้ต้อง'] ||
            lowerKeyMap['barcode'] ||
            lowerKeyMap['bar_code'] ||
            lowerKeyMap['qr'] ||
            lowerKeyMap['qrcode'] ||
            lowerKeyMap['รหัสบาร์โค้ด'] ||
            lowerKeyMap['บาร์โค้ด'] ||
            lowerKeyMap['code'] ||
            `BC-${index + 1}`
          ).trim();

          // 3. Item Code / รหัสสินค้า (Code)
          const itemCode = String(
            lowerKeyMap['code'] ||
            lowerKeyMap['itemcode'] ||
            lowerKeyMap['item_code'] ||
            lowerKeyMap['รหัส'] ||
            lowerKeyMap['รหัสยา'] ||
            lowerKeyMap['รหัสสินค้า'] ||
            barcode
          ).trim();

          // 4. Name / ชื่อยา (Name)
          const itemName = String(
            lowerKeyMap['name'] ||
            lowerKeyMap['itemname'] ||
            lowerKeyMap['item_name'] ||
            lowerKeyMap['ชื่อยา'] ||
            lowerKeyMap['ชื่อ'] ||
            lowerKeyMap['ชื่อสินค้า'] ||
            lowerKeyMap['รายการ'] ||
            'ไม่ระบุชื่อ'
          ).trim();

          // 5. Unit Name / หน่วยนับ (Unit Name)
          const unitName = String(
            lowerKeyMap['unitname'] ||
            lowerKeyMap['unit_name'] ||
            lowerKeyMap['unit'] ||
            lowerKeyMap['หน่วย'] ||
            lowerKeyMap['หน่วยนับ'] ||
            ''
          ).trim();

          // 6. Image / รูปภาพ
          const imageUrl = String(
            lowerKeyMap['รูปภาพ'] ||
            lowerKeyMap['image'] ||
            lowerKeyMap['imageurl'] ||
            lowerKeyMap['photo'] ||
            ''
          ).trim();

          // 7. Department / คลัง / แผนก
          const department = String(
            lowerKeyMap['department'] ||
            lowerKeyMap['dept'] ||
            lowerKeyMap['ward'] ||
            lowerKeyMap['แผนก'] ||
            lowerKeyMap['คลัง'] ||
            lowerKeyMap['คลังยา'] ||
            medicineType ||
            'Pharmacy / คลังยา'
          ).trim();

          // 8. Sterilization / MFG Date
          const sterilizationDate = String(
            lowerKeyMap['sterilizationdate'] ||
            lowerKeyMap['sterile_date'] ||
            lowerKeyMap['mfgdate'] ||
            lowerKeyMap['วันที่ผลิต'] ||
            lowerKeyMap['วันฆ่าเชื้อ'] ||
            ''
          ).trim();

          // 9. Expiry Date (EXP)
          const expiryDate = String(
            lowerKeyMap['expirydate'] ||
            lowerKeyMap['exp_date'] ||
            lowerKeyMap['exp'] ||
            lowerKeyMap['expire'] ||
            lowerKeyMap['วันหมดอายุ'] ||
            ''
          ).trim();

          // 10. Lot Number
          const lotNumber = String(
            lowerKeyMap['lotnumber'] ||
            lowerKeyMap['lot'] ||
            lowerKeyMap['lot_no'] ||
            lowerKeyMap['หมายเลขlot'] ||
            ''
          ).trim();

          // 11. Location / Shelf
          const location = String(
            lowerKeyMap['location'] ||
            lowerKeyMap['shelf'] ||
            lowerKeyMap['สถานที่เก็บ'] ||
            lowerKeyMap['ชั้นวาง'] ||
            ''
          ).trim();

          // Status detection
          const rawStatus = String(
            lowerKeyMap['status'] ||
            lowerKeyMap['สถานะ'] ||
            'available'
          ).toLowerCase().trim();

          let status: MasterItem['status'] = 'available';
          if (rawStatus.includes('expire') || rawStatus.includes('หมดอายุ')) {
            status = 'expired';
          } else if (rawStatus.includes('recall') || rawStatus.includes('กัก')) {
            status = 'recalled';
          }

          return {
            id: `item-${Date.now()}-${index}`,
            barcode,
            itemCode,
            itemName,
            medicineType,
            unitName,
            imageUrl,
            department,
            sterilizationDate,
            expiryDate,
            lotNumber,
            location,
            status,
            importedAt: new Date().toISOString(),
            rawExtra: row,
          };
        });

        resolve(items);
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
};

export const exportTemplateExcel = () => {
  // สร้าง Template ให้ตรงกับรูปแบบไฟล์ของคุณเป๊ะๆ
  const sampleData = [
    {
      'MEDICINE TYPE': 'ยาเม็ด',
      'รูปภาพ': '',
      'BARCODE สินค้าผู้ต้องฯ': '8852629000372',
      'Code': 'AA00000291',
      'Name': 'ABILIFY 2 mg TABLET (ARIPIPRAZOLE)',
      'Unit Name': 'TAB',
    },
    {
      'MEDICINE TYPE': 'ยาเม็ด',
      'รูปภาพ': '',
      'BARCODE สินค้าผู้ต้องฯ': '8852629000389',
      'Code': 'AA00000292',
      'Name': 'ABILIFY 5 mg TABLET (ARIPIPRAZOLE)',
      'Unit Name': 'TAB',
    },
    {
      'MEDICINE TYPE': 'ยาแคปซูล',
      'รูปภาพ': '',
      'BARCODE สินค้าผู้ต้องฯ': '8851000100201',
      'Code': 'AA00000305',
      'Name': 'AMOXICILLIN 500 mg CAPSULE',
      'Unit Name': 'CAP',
    },
    {
      'MEDICINE TYPE': 'ยาน้ำ',
      'รูปภาพ': '',
      'BARCODE สินค้าผู้ต้องฯ': '8851000200302',
      'Code': 'SY00000114',
      'Name': 'PARACETAMOL SYRUP 120 mg/5 ml (60 ml)',
      'Unit Name': 'BOT',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MedicineMaster');
  XLSX.writeFile(wb, 'Medicine_MasterData_Template.xlsx');
};

/**
 * 1. Export Master Data ปัจจุบันบน Supabase Cloud ออกเป็นไฟล์ Excel
 */
export const exportMasterDataToExcel = (items: MasterItem[]) => {
  if (!items || items.length === 0) {
    alert('ไม่มีข้อมูล Master Data สำหรับส่งออก');
    return;
  }

  const exportRows = items.map((item) => ({
    'MEDICINE TYPE': item.medicineType || '',
    'รูปภาพ': item.imageUrl || '',
    'BARCODE สินค้าผู้ต้องฯ': item.barcode || '',
    'Code': item.itemCode || '',
    'Name': item.itemName || '',
    'Unit Name': item.unitName || '',
    'จำนวนล่าสุด': item.lastScannedQty !== undefined ? item.lastScannedQty : '',
    'ผู้บันทึกล่าสุด': item.lastVerifiedBy || '',
    'หมายเหตุล่าสุด': item.lastComment || '',
    'สแกนล่าสุดเมื่อ': item.lastScannedAt ? new Date(item.lastScannedAt).toLocaleString('th-TH') : '',
  }));

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MasterData');

  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  XLSX.writeFile(wb, `MasterData_Export_${dateStr}.xlsx`);
};

/**
 * 2. Export ประวัติการสแกนตรวจสอบ (Scan History Logs) ออกเป็นไฟล์ Excel
 */
export const exportScanHistoryToExcel = (logs: any[]) => {
  if (!logs || logs.length === 0) {
    alert('ไม่มีประวัติการสแกนสำหรับส่งออก');
    return;
  }

  const exportRows = logs.map((log) => ({
    'Time Stamp (เวลาบันทึก)': log.savedAt || log.scanTimestamp || '',
    'BARCODE': log.scannedCode || '',
    'Code (รหัสยา)': log.item?.itemCode || '',
    'Name (ชื่อยา / สินค้า)': log.item?.itemName || (log.found ? '' : 'ไม่พบใน Supabase'),
    'ชนิดยา (Medicine Type)': log.item?.medicineType || '',
    'จำนวน': log.quantity !== undefined ? log.quantity : 1,
    'หน่วยนับ (Unit)': log.item?.unitName || '',
    'คอมเมนต์ / หมายเหตุ': log.comment || '',
    'ผู้บันทึก (Verified By)': log.verifiedBy || '',
    'สถานะการตรวจ': log.found ? 'MATCHED' : 'NOT FOUND',
  }));

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ScanHistory');

  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  XLSX.writeFile(wb, `Scan_Audit_Logs_${dateStr}.xlsx`);
};

/**
 * 3. อ่านไฟล์ Excel ดิบเพื่อให้ผู้ใช้ตรวจสอบ / Map คอลัมน์ Code และยอดคงเหลือจากระบบ Main ได้ทุกฟอร์แมต
 */
export const readExcelRawRows = async (
  file: File
): Promise<{ headers: string[]; rows: Record<string, any>[] }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];

        const jsonRows: Record<string, any>[] = XLSX.utils.sheet_to_json(worksheet, { defval: '' });
        if (!jsonRows || jsonRows.length === 0) {
          resolve({ headers: [], rows: [] });
          return;
        }

        const headerSet = new Set<string>();
        jsonRows.forEach((row) => {
          Object.keys(row).forEach((k) => {
            if (!k.startsWith('__EMPTY') || String(row[k]).trim() !== '') {
              headerSet.add(k);
            }
          });
        });

        resolve({
          headers: Array.from(headerSet),
          rows: jsonRows,
        });
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
};

/**
 * ตรวจจับคอลัมน์ Code และคอลัมน์ยอดคงเหลือจากไฟล์ระบบ Main อัตโนมัติ
 */
export const detectMainStockColumns = (
  headers: string[]
): { codeCol: string; qtyCol: string } => {
  const normalize = (s: string) => s.trim().toLowerCase().replace(/[\s_.-]/g, '');

  const exactCodeKeys = [
    'code',
    'itemcode',
    'medcode',
    'drugcode',
    'productcode',
    'materialcode',
    'รหัสยา',
    'รหัสสินค้า',
    'รหัสเวชภัณฑ์',
    'รหัส',
    'sku',
  ];

  const exactQtyKeys = [
    'ยอดคงเหลือในระบบหลัก',
    'ยอดคงเหลือ',
    'ยอดที่แสดง',
    'ยอดในระบบ',
    'ยอดคงคลัง',
    'จำนวนคงเหลือ',
    'คงเหลือ',
    'คงคลัง',
    'systemstockqty',
    'systemqty',
    'balanceqty',
    'balance',
    'onhand',
    'stockqty',
    'stock',
    'qty',
    'quantity',
    'จำนวน',
  ];

  let codeCol = '';
  let qtyCol = '';

  // 1. Exact match สำหรับ Code
  for (const h of headers) {
    if (exactCodeKeys.includes(normalize(h))) {
      codeCol = h;
      break;
    }
  }
  // Fallback substring match สำหรับ Code
  if (!codeCol) {
    for (const h of headers) {
      const n = normalize(h);
      if (n.includes('code') || n.includes('รหัส') || n.includes('barcode') || n.includes('บาร์โค้ด')) {
        codeCol = h;
        break;
      }
    }
  }

  // 2. Exact match สำหรับ Qty / ยอดที่แสดง
  for (const h of headers) {
    if (h === codeCol) continue;
    if (exactQtyKeys.includes(normalize(h))) {
      qtyCol = h;
      break;
    }
  }
  // Fallback substring match สำหรับ Qty
  if (!qtyCol) {
    for (const h of headers) {
      if (h === codeCol) continue;
      const n = normalize(h);
      if (
        n.includes('ยอด') ||
        n.includes('คงเหลือ') ||
        n.includes('คงคลัง') ||
        n.includes('จำนวน') ||
        n.includes('qty') ||
        n.includes('balance') ||
        n.includes('stock') ||
        n.includes('onhand') ||
        n.includes('remain')
      ) {
        qtyCol = h;
        break;
      }
    }
  }

  return {
    codeCol: codeCol || headers[0] || '',
    qtyCol: qtyCol || headers[1] || headers[0] || '',
  };
};

/**
 * แปลงแถวจากไฟล์ระบบ Main เป็นรายการ SystemStockImportItem ตามคอลัมน์ที่ Map
 * พร้อมตัวเลือกรวมยอดหากรหัส Code ซ้ำกัน (เช่น กรณีระบบ Main แยกแถวตาม Lot)
 */
export const buildSystemStockItemsFromMapping = (
  rows: Record<string, any>[],
  codeCol: string,
  qtyCol: string,
  sumDuplicates: boolean = true
): SystemStockImportItem[] => {
  if (!codeCol || !qtyCol) return [];

  const map = new Map<string, SystemStockImportItem>();

  for (const row of rows) {
    const rawCode = String(row[codeCol] ?? '').trim();
    if (!rawCode) continue;

    const rawQtyStr = String(row[qtyCol] ?? '').replace(/,/g, '').trim();
    const parsedQty = parseFloat(rawQtyStr);
    const qty = isNaN(parsedQty) ? 0 : parsedQty;

    const mapKey = rawCode.toUpperCase();
    const existing = map.get(mapKey);

    if (existing) {
      existing.systemStockQty = sumDuplicates
        ? Number((existing.systemStockQty + qty).toFixed(4))
        : qty;
    } else {
      map.set(mapKey, {
        itemCode: rawCode,
        systemStockQty: qty,
      });
    }
  }

  return Array.from(map.values());
};

/**
 * 3.1 อ่านไฟล์ Excel ยอดคงคลังจากระบบหลักแบบอัตโนมัติ (System Stock File)
 */
export const parseSystemStockExcel = async (file: File): Promise<SystemStockImportItem[]> => {
  const { headers, rows } = await readExcelRawRows(file);
  if (rows.length === 0) return [];
  const { codeCol, qtyCol } = detectMainStockColumns(headers);
  return buildSystemStockItemsFromMapping(rows, codeCol, qtyCol, true);
};

/**
 * 4. Template ตัวอย่างสำหรับไฟล์ยอดระบบหลัก
 */
export const exportSystemStockTemplateExcel = () => {
  const sampleData = [
    {
      'Code': 'AA00000291',
      'BARCODE': '8852629000372',
      'Name': 'ABILIFY 2 mg TABLET (ARIPIPRAZOLE)',
      'ยอดคงเหลือในระบบหลัก': 100,
      'Unit Name': 'TAB',
    },
    {
      'Code': 'AA00000292',
      'BARCODE': '8852629000389',
      'Name': 'ABILIFY 5 mg TABLET (ARIPIPRAZOLE)',
      'ยอดคงเหลือในระบบหลัก': 50,
      'Unit Name': 'TAB',
    },
    {
      'Code': 'AA00000305',
      'BARCODE': '8851000100201',
      'Name': 'AMOXICILLIN 500 mg CAPSULE',
      'ยอดคงเหลือในระบบหลัก': 200,
      'Unit Name': 'CAP',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'SystemStock');
  XLSX.writeFile(wb, 'System_Stock_Template.xlsx');
};

/**
 * 5. Export รายงานสรุปผลต่างสต็อก (Physical vs System Stock Reconciliation Report)
 */
export const exportReconciliationReportToExcel = (items: MasterItem[]) => {
  if (!items || items.length === 0) {
    alert('ไม่มีข้อมูลสำหรับส่งออกรายงาน');
    return;
  }

  const exportRows = items.map((item) => {
    const systemQty = item.systemStockQty !== undefined ? Number(item.systemStockQty) : null;
    const physicalQty = item.lastScannedQty !== undefined ? Number(item.lastScannedQty) : null;
    let diff: number | null = null;
    let diffStatus = 'ยังไม่ได้นับจริง';

    if (systemQty !== null && physicalQty !== null) {
      diff = physicalQty - systemQty;
      if (diff === 0) diffStatus = 'ตรงกันพอดี (MATCH)';
      else if (diff > 0) diffStatus = `ยอดเกิน +${diff}`;
      else diffStatus = `ยอดขาด ${diff}`;
    } else if (physicalQty !== null && systemQty === null) {
      diffStatus = 'ไม่มีข้อมูลในระบบหลัก';
    }

    return {
      'BARCODE': item.barcode || '',
      'Code (รหัสยา)': item.itemCode || '',
      'Name (ชื่อยา)': item.itemName || '',
      'ชนิดยา': item.medicineType || '',
      'ยอดในระบบหลัก (System)': systemQty !== null ? systemQty : '-',
      'ยอดนับจริง (Physical)': physicalQty !== null ? physicalQty : '-',
      'ผลต่าง (Diff)': diff !== null ? (diff > 0 ? `+${diff}` : diff) : '-',
      'สถานะการกระทบยอด': diffStatus,
      'หน่วยนับ': item.unitName || '',
      'ผู้บันทึกล่าสุด': item.lastVerifiedBy || '-',
      'นับจริงล่าสุดเมื่อ': item.lastScannedAt ? new Date(item.lastScannedAt).toLocaleString('th-TH') : '-',
      'หมายเหตุล่าสุด': item.lastComment || '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'StockReconciliation');

  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  XLSX.writeFile(wb, `Stock_Reconciliation_Report_${dateStr}.xlsx`);
};
