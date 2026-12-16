import * as XLSX from 'xlsx';
import type {
  MasterItem,
  SystemStockImportItem,
  ScanVerificationResult,
  ImportIssueRow,
  HistoryClearAuditLog,
} from '../types';

const EXCEL_ERROR_VALUES = new Set([
  '#n/a',
  '#value!',
  '#ref!',
  '#name?',
  '#div/0!',
  '#num!',
  '#null!',
  'n/a',
  'na',
  'null',
  'undefined',
]);

const BARCODE_PLACEHOLDER_VALUES = new Set([
  'none',
  'false',
  'true',
  'no barcode',
  'no qr',
  'no qr code',
  'no barcode and qr',
  'no barcode and qr code',
  'no barcode & qr',
  'no barcode & qr code',
  'no barcode/qr',
  'no barcode / qr',
  'nobarcode',
  'noqrcode',
  'ไม่มี',
  'ไม่มีบาร์โค้ด',
  'ไม่มีบาร์โค้ดและคิวอาร์โค้ด',
  'ไม่มี barcode',
  'ไม่มี barcode และ qr',
  'ไม่ระบุ',
  'รอระบุ',
  'x',
  'xx',
  'xxx',
]);

/**
 * ล้างค่าขยะ / Excel Formula Error (เช่น #N/A, #VALUE!, N/A) และอักขระซ่อนให้เป็นค่าว่าง
 */
const cleanExcelValue = (val: unknown): string => {
  if (val === null || val === undefined) return '';
  const str = String(val)
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
    .trim();
  if (!str) return '';
  if (EXCEL_ERROR_VALUES.has(str.toLowerCase())) return '';
  return str;
};

/**
 * ล้างค่าขยะเฉพาะช่อง Barcode (รวมถึง "-", "--", "0", "0000", "ไม่มี", "none", "no barcode and qr")
 * ให้เป็นค่าว่าง เพื่อไม่ให้ระบบเข้าใจผิดว่าเป็นบาร์โค้ดจริง
 */
const cleanBarcodeValue = (val: unknown): string => {
  const str = cleanExcelValue(val);
  if (!str) return '';
  const normalized = str.toLowerCase().replace(/\s+/g, ' ');
  if (BARCODE_PLACEHOLDER_VALUES.has(normalized)) return '';
  // รองรับรูปแบบข้อความที่ขึ้นต้นด้วย "no barcode" หรือ "ไม่มีบาร์โค้ด"
  if (/^no\s*bar\s*code(\s*(and|&|\/)\s*qr(\s*code)?)?$/.test(normalized)) return '';
  // ถ้ามีแต่เลข 0, ขีด "-", ขีดล่าง "_", จุด "." หรือช่องว่างล้วนๆ ถือว่าไม่มีบาร์โค้ดจริง
  if (/^[0\-_.\s]+$/.test(str)) return '';
  return str;
};

export interface ParsedExcelReport {
  sheetName: string;
  sheetCount: number;
  totalExcelRows: number;
  items: MasterItem[];
  emptyBarcodeCount: number;
  skippedRows: ImportIssueRow[];
}

export const parseExcelFileWithReport = async (file: File): Promise<ParsedExcelReport> => {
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
          resolve({
            sheetName: firstSheetName || 'Sheet1',
            sheetCount: workbook.SheetNames.length,
            totalExcelRows: 0,
            items: [],
            emptyBarcodeCount: 0,
            skippedRows: [],
          });
          return;
        }

        const items: MasterItem[] = [];
        const skippedRows: ImportIssueRow[] = [];
        let emptyBarcodeCount = 0;

        jsonRows.forEach((row, index) => {
          const excelRow = index + 2; // แถวที่ 1 คือหัวตาราง

          // Normalize column keys to lowercase and trim spaces/symbols for robust matching
          const lowerKeyMap: Record<string, any> = {};
          Object.keys(row).forEach((k) => {
            const cleanKey = k.trim().toLowerCase().replace(/[\s_]+/g, '');
            lowerKeyMap[cleanKey] = row[k];
          });

          // 1. Item Code / รหัสยาและเวชภัณฑ์ (Code) — คีย์หลักแยกจาก Barcode
          const itemCode = cleanExcelValue(
            lowerKeyMap['code'] ||
            lowerKeyMap['itemcode'] ||
            lowerKeyMap['รหัส'] ||
            lowerKeyMap['รหัสยา'] ||
            lowerKeyMap['รหัสเวชภัณฑ์'] ||
            lowerKeyMap['รหัสสินค้า']
          );

          // 2. Barcode (ล้าง #N/A, "-", "0", "ไม่มี" ออก — หากไม่มีบาร์โค้ดให้ปล่อยว่างไว้เลย ไม่เอา Code มาแทน)
          const barcode = cleanBarcodeValue(
            lowerKeyMap['barcodeสินค้าผู้ต้อง'] ||
            lowerKeyMap['barcodeสินค้าผู้ต้องฯ'] ||
            lowerKeyMap['barcodeผู้ต้อง'] ||
            lowerKeyMap['barcode'] ||
            lowerKeyMap['qr'] ||
            lowerKeyMap['qrcode'] ||
            lowerKeyMap['รหัสบาร์โค้ด'] ||
            lowerKeyMap['บาร์โค้ด']
          );

          // 3. Name / ชื่อยาและเวชภัณฑ์ (Name)
          const rawName = cleanExcelValue(
            lowerKeyMap['name'] ||
            lowerKeyMap['itemname'] ||
            lowerKeyMap['supplyname'] ||
            lowerKeyMap['description'] ||
            lowerKeyMap['ชื่อยา'] ||
            lowerKeyMap['ชื่อเวชภัณฑ์'] ||
            lowerKeyMap['ชื่อยาและเวชภัณฑ์'] ||
            lowerKeyMap['ชื่อ'] ||
            lowerKeyMap['ชื่อสินค้า'] ||
            lowerKeyMap['รายการ']
          );

          // ข้ามแถวที่ไม่มีรหัส Code
          if (!itemCode) {
            if (rawName || barcode || Object.values(row).some((v) => cleanExcelValue(v) !== '')) {
              skippedRows.push({
                excelRow,
                category: 'SKIPPED_BLANK',
                itemCode: '',
                originalBarcode: barcode,
                assignedBarcode: '',
                itemName: rawName || '(แถวว่าง / ไม่มีชื่อ)',
                reason: 'ไม่มีรหัสยา/เวชภัณฑ์ (Code) ในแถวนี้',
              });
            }
            return;
          }

          if (!barcode) {
            emptyBarcodeCount += 1;
          }

          const finalItemCode = itemCode;
          const itemName = rawName || 'ไม่ระบุชื่อ';

          // 4. Medicine Type / ประเภทยาและเวชภัณฑ์ (ล้าง #N/A ออก และไม่เอา Item Type ที่เป็นตัวเลข 33/66 มาทับ)
          const medicineType = cleanExcelValue(
            lowerKeyMap['medicinetype'] ||
            lowerKeyMap['supplytype'] ||
            lowerKeyMap['category'] ||
            lowerKeyMap['ชนิดยา'] ||
            lowerKeyMap['ประเภทยา'] ||
            lowerKeyMap['ประเภทเวชภัณฑ์'] ||
            lowerKeyMap['ชนิดเวชภัณฑ์'] ||
            lowerKeyMap['ประเภทสินค้า'] ||
            lowerKeyMap['ประเภท'] ||
            lowerKeyMap['หมวดหมู่'] ||
            lowerKeyMap['type']
          );

          // 5. Unit Name / หน่วยนับ (Unit / Unit Name)
          const unitName = cleanExcelValue(
            lowerKeyMap['unitname'] ||
            lowerKeyMap['unit'] ||
            lowerKeyMap['หน่วย'] ||
            lowerKeyMap['หน่วยนับ']
          );

          // 6. Package / Package Unit (เช่น BOX, PFP, CAN, BOT, PAIR, ม้วน)
          const packageUnit = cleanExcelValue(
            lowerKeyMap['packageunit'] ||
            lowerKeyMap['package'] ||
            lowerKeyMap['pack'] ||
            lowerKeyMap['บรรจุภัณฑ์']
          );

          // 7. Standard (เช่น 90 CAP / BOX, 1 CAN / CAN)
          const standardPack = cleanExcelValue(
            lowerKeyMap['standard'] ||
            lowerKeyMap['std'] ||
            lowerKeyMap['ขนาดบรรจุ']
          );

          // 8. Item Type (เช่น 33, 66)
          const itemType = cleanExcelValue(lowerKeyMap['itemtype']);

          // 9. Image / รูปภาพ
          const imageUrl = cleanExcelValue(
            lowerKeyMap['รูปภาพ'] ||
            lowerKeyMap['image'] ||
            lowerKeyMap['imageurl'] ||
            lowerKeyMap['photo']
          );

          // 10. Department / คลัง / แผนก
          const department =
            cleanExcelValue(
              lowerKeyMap['department'] ||
              lowerKeyMap['dept'] ||
              lowerKeyMap['ward'] ||
              lowerKeyMap['แผนก'] ||
              lowerKeyMap['คลัง'] ||
              lowerKeyMap['คลังยา']
            ) ||
            medicineType ||
            'Pharmacy / คลังยา';

          // 11. Sterilization / MFG Date
          const sterilizationDate = cleanExcelValue(
            lowerKeyMap['sterilizationdate'] ||
            lowerKeyMap['steriledate'] ||
            lowerKeyMap['mfgdate'] ||
            lowerKeyMap['วันที่ผลิต'] ||
            lowerKeyMap['วันฆ่าเชื้อ']
          );

          // 12. Expiry Date (Exp เช่น 99991231)
          const expiryDate = cleanExcelValue(
            lowerKeyMap['expirydate'] ||
            lowerKeyMap['expdate'] ||
            lowerKeyMap['exp'] ||
            lowerKeyMap['expire'] ||
            lowerKeyMap['วันหมดอายุ']
          );

          // 13. Lot Number
          const lotNumber = cleanExcelValue(
            lowerKeyMap['lotnumber'] ||
            lowerKeyMap['lot'] ||
            lowerKeyMap['lotno'] ||
            lowerKeyMap['หมายเลขlot']
          );

          // 14. Location / Shelf / สถานที่จัดเก็บ / คลัง
          const location = cleanExcelValue(
            lowerKeyMap['location'] ||
            lowerKeyMap['loc'] ||
            lowerKeyMap['shelf'] ||
            lowerKeyMap['bin'] ||
            lowerKeyMap['zone'] ||
            lowerKeyMap['storelocation'] ||
            lowerKeyMap['stocklocation'] ||
            lowerKeyMap['สถานที่เก็บ'] ||
            lowerKeyMap['สถานที่จัดเก็บ'] ||
            lowerKeyMap['ตำแหน่งจัดเก็บ'] ||
            lowerKeyMap['ชั้นวาง'] ||
            lowerKeyMap['จุดเก็บ'] ||
            lowerKeyMap['คลัง']
          );

          // Status detection
          const rawStatus = (
            cleanExcelValue(lowerKeyMap['status'] || lowerKeyMap['สถานะ']) || 'available'
          ).toLowerCase();

          let status: MasterItem['status'] = 'available';
          if (rawStatus.includes('expire') || rawStatus.includes('หมดอายุ')) {
            status = 'expired';
          } else if (rawStatus.includes('recall') || rawStatus.includes('กัก')) {
            status = 'recalled';
          }

          items.push({
            id: `item-${Date.now()}-${index}`,
            barcode,
            itemCode: finalItemCode,
            itemName,
            medicineType,
            unitName,
            packageUnit,
            standardPack,
            itemType,
            imageUrl,
            department,
            sterilizationDate,
            expiryDate,
            lotNumber,
            location,
            status,
            importedAt: new Date().toISOString(),
            excelRowNumber: excelRow,
            rawExtra: row,
          });
        });

        resolve({
          sheetName: firstSheetName || 'Sheet1',
          sheetCount: workbook.SheetNames.length,
          totalExcelRows: jsonRows.length,
          items,
          emptyBarcodeCount,
          skippedRows,
        });
      } catch (err) {
        reject(err);
      }
    };

    reader.onerror = (err) => reject(err);
    reader.readAsArrayBuffer(file);
  });
};

export const parseExcelFile = async (file: File): Promise<MasterItem[]> => {
  const report = await parseExcelFileWithReport(file);
  return report.items;
};

export const exportTemplateExcel = () => {
  // สร้าง Template ให้ตรงกับรูปแบบไฟล์รายการยาและเวชภัณฑ์ล่าสุด
  const sampleData = [
    {
      'รูปภาพ': '',
      'Code': 'B0102170',
      'Name': '# 100 mg BIO-QUInone Q10 CAPSULE (UBIDECARENONE (COENZYME Q10))',
      'Package Unit': 'BOX',
      'Standard': '90 CAP / BOX',
      'Unit': 'CAP',
      'BARCODE': '',
      'Medicine Type': 'ยาเม็ด/แคปซูล',
      'Item Type': '33',
      'Exp': '99991231',
      'Location': '',
    },
    {
      'รูปภาพ': '',
      'Code': 'L0101249',
      'Name': '(วันซ์ ไดอะไลซ์) once DIALYZE 400g',
      'Package Unit': 'CAN',
      'Standard': '1 CAN / CAN',
      'Unit': 'CAN',
      'BARCODE': '8852629000334',
      'Medicine Type': 'นมและอาหารทางการแพทย์',
      'Item Type': '33',
      'Exp': '99991231',
      'Location': '',
    },
    {
      'รูปภาพ': '',
      'Code': 'Y0115479',
      'Name': '1.0 mm Clear Cut Slit Knife 6/BOX',
      'Package Unit': 'BOX',
      'Standard': '6 PC / BOX',
      'Unit': 'PC',
      'BARCODE': '',
      'Medicine Type': 'เวชภัณฑ์',
      'Item Type': '35',
      'Exp': '99991231',
      'Location': 'Shelf A-01',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(sampleData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MedicineMaster');
  XLSX.writeFile(wb, 'Medicine_Supply_MasterData_Template.xlsx');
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
    'Code': item.itemCode || '',
    'Name': item.itemName || '',
    'Package Unit': item.packageUnit || '',
    'Standard': item.standardPack || '',
    'Unit': item.unitName || '',
    'BARCODE': item.barcode || '',
    'MEDICINE TYPE': item.medicineType || '',
    'Item Type': item.itemType || '',
    'Exp': item.expiryDate || '',
    'Location': item.location || '',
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
 * คัดเลือกเฉพาะประวัติการสแกน "ล่าสุด" ของแต่ละรหัส (Code / Barcode)
 * โดยอิงลำดับรายการที่เรียงจากใหม่ไปเก่า (Newest First)
 */
export const deduplicateLatestScanLogs = (
  logs: ScanVerificationResult[]
): ScanVerificationResult[] => {
  const seen = new Set<string>();
  const latestOnly: ScanVerificationResult[] = [];

  for (const log of logs) {
    const key = (log.item?.itemCode || log.scannedCode || '').trim().toLowerCase();
    if (!key) {
      latestOnly.push(log);
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    latestOnly.push(log);
  }

  return latestOnly;
};

export interface ScanHistoryExportOptions {
  latestPerCodeOnly?: boolean; // ค่าเริ่มต้น: true (เอาเฉพาะยอดล่าสุดของแต่ละ Code)
  includeSystemDiff?: boolean; // รวมคอลัมน์ยอดระบบหลักและผลต่าง
  includeVerifier?: boolean;   // รวมคอลัมน์ผู้บันทึก
  includeComment?: boolean;    // รวมคอลัมน์หมายเหตุ
}

/**
 * 2. Export ประวัติการสแกนตรวจสอบ (Scan History Logs) ออกเป็นไฟล์ Excel (.xlsx)
 * ค่าเริ่มต้นจะส่งออกเฉพาะ "ยอดล่าสุดของแต่ละ Code" และสามารถเลือกส่งออกทั้งหมด/เลือกคอลัมน์ได้
 */
export const exportScanHistoryToExcel = (
  logs: ScanVerificationResult[],
  masterItems: MasterItem[] = [],
  options: ScanHistoryExportOptions = {}
): boolean => {
  const {
    latestPerCodeOnly = true,
    includeSystemDiff = true,
    includeVerifier = true,
    includeComment = true,
  } = options;

  const targetLogs = latestPerCodeOnly ? deduplicateLatestScanLogs(logs) : logs;

  if (!targetLogs || targetLogs.length === 0) {
    alert('ไม่มีประวัติการสแกนสำหรับส่งออก');
    return false;
  }

  // สร้าง Map เพื่อดึงหน่วยนับ (Unit Name) และ Location ให้ครบแม้ดึงประวัติมาจาก Supabase
  const unitLookup = new Map<string, string>();
  const locationLookup = new Map<string, string>();
  masterItems.forEach((m) => {
    if (m.unitName) {
      if (m.barcode) unitLookup.set(m.barcode.trim().toLowerCase(), m.unitName);
      if (m.itemCode) unitLookup.set(m.itemCode.trim().toLowerCase(), m.unitName);
    }
    if (m.location) {
      if (m.barcode) locationLookup.set(m.barcode.trim().toLowerCase(), m.location);
      if (m.itemCode) locationLookup.set(m.itemCode.trim().toLowerCase(), m.location);
    }
  });

  const exportRows = targetLogs.map((log, index) => {
    const unitName =
      log.item?.unitName ||
      unitLookup.get((log.scannedCode || '').trim().toLowerCase()) ||
      unitLookup.get((log.item?.itemCode || '').trim().toLowerCase()) ||
      '';
    const locationName =
      log.location ||
      log.item?.location ||
      locationLookup.get((log.item?.itemCode || '').trim().toLowerCase()) ||
      locationLookup.get((log.scannedCode || '').trim().toLowerCase()) ||
      '';

    const rawBarcode = (log.found ? log.item?.barcode || log.scannedCode || '' : log.scannedCode || '').trim();
    const itemCode = (log.item?.itemCode || '').trim();
    const cleanBarcode =
      log.found && rawBarcode && itemCode && rawBarcode.toLowerCase() === itemCode.toLowerCase()
        ? ''
        : rawBarcode;

    const row: Record<string, string | number> = {
      'ลำดับ': index + 1,
      'Time Stamp (เวลาบันทึก)': log.savedAt || log.scanTimestamp || '',
      'BARCODE': cleanBarcode,
      'Code (รหัส)': itemCode,
      'Name (ชื่อยา / เวชภัณฑ์)': log.item?.itemName || (log.found ? '' : 'ไม่พบใน Supabase'),
      'ประเภท (Type)': log.item?.medicineType || '',
      'Location (ที่จัดเก็บ)': locationName,
      'จำนวนที่นับ (Physical)': log.quantity !== undefined ? log.quantity : 0,
      'หน่วยนับ (Unit)': unitName,
    };

    if (includeSystemDiff) {
      const effectiveSys =
        log.systemStockQty !== undefined ? log.systemStockQty : log.found ? 0 : undefined;
      const effectiveDiff =
        log.diffQty !== undefined
          ? log.diffQty
          : effectiveSys !== undefined && log.quantity !== undefined
          ? log.quantity - effectiveSys
          : undefined;
      row['ยอดในระบบหลัก (System)'] = effectiveSys !== undefined ? effectiveSys : '-';
      row['ผลต่าง (Diff)'] =
        effectiveDiff !== undefined
          ? effectiveDiff > 0
            ? `+${effectiveDiff}`
            : effectiveDiff
          : '-';
    }

    if (includeVerifier) {
      row['ผู้บันทึก (Verified By)'] = log.verifiedBy || '';
    }

    if (includeComment) {
      row['คอมเมนต์ / หมายเหตุ'] = log.comment || '';
    }

    row['สถานะการตรวจ'] = log.found ? 'MATCHED' : 'NOT FOUND';
    return row;
  });

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const cols: { wch: number }[] = [
    { wch: 7 },  // ลำดับ
    { wch: 24 }, // Time Stamp
    { wch: 18 }, // BARCODE
    { wch: 16 }, // Code
    { wch: 38 }, // Name
    { wch: 16 }, // ประเภท
    { wch: 18 }, // Location
    { wch: 16 }, // จำนวนที่นับ
    { wch: 12 }, // หน่วยนับ
  ];
  if (includeSystemDiff) {
    cols.push({ wch: 16 }, { wch: 12 });
  }
  if (includeVerifier) {
    cols.push({ wch: 24 });
  }
  if (includeComment) {
    cols.push({ wch: 28 });
  }
  cols.push({ wch: 14 }); // สถานะ
  ws['!cols'] = cols;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, latestPerCodeOnly ? 'ScanHistoryLatest' : 'ScanHistoryAll');

  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  const fileName = latestPerCodeOnly
    ? `Scan_History_Latest_${dateStr}.xlsx`
    : `Scan_History_All_${dateStr}.xlsx`;

  // ใช้ Blob download เพื่อให้ดาวน์โหลดได้เสถียรทั้งบน PC, iPad Safari และมือถือ
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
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
): { codeCol: string; qtyCol: string; locationCol: string } => {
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

  // 3. ตรวจหาคอลัมน์ Location (ถ้ามีในไฟล์ระบบ Main)
  let locationCol = '';
  for (const h of headers) {
    if (h === codeCol || h === qtyCol) continue;
    const n = normalize(h);
    if (
      n === 'location' ||
      n === 'loc' ||
      n === 'shelf' ||
      n === 'bin' ||
      n === 'zone' ||
      n.includes('location') ||
      n.includes('สถานที่') ||
      n.includes('ชั้นวาง') ||
      n.includes('ตำแหน่ง') ||
      n.includes('จุดเก็บ') ||
      n.includes('คลัง')
    ) {
      locationCol = h;
      break;
    }
  }

  return {
    codeCol: codeCol || headers[0] || '',
    qtyCol: qtyCol || headers[1] || headers[0] || '',
    locationCol,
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
  sumDuplicates: boolean = true,
  locationCol: string = ''
): SystemStockImportItem[] => {
  if (!codeCol || !qtyCol) return [];

  const map = new Map<string, SystemStockImportItem>();

  // ตรวจหาคอลัมน์ชื่อสินค้า (ถ้ามีในไฟล์ระบบ Main) เพื่อแสดงให้ดูเวลาตรวจ Code ที่ไม่พบ
  const sampleKeys = rows.length > 0 ? Object.keys(rows[0]) : [];
  const normalize = (s: string) => s.trim().toLowerCase().replace(/[\s_.-]/g, '');
  const nameCol = sampleKeys.find((h) => {
    if (h === codeCol || h === qtyCol || h === locationCol) return false;
    const n = normalize(h);
    return (
      n === 'name' ||
      n === 'itemname' ||
      n === 'description' ||
      n.includes('ชื่อ') ||
      n.includes('รายการ') ||
      n.includes('drugname') ||
      n.includes('medname') ||
      n.includes('productname')
    );
  });

  for (const row of rows) {
    const rawCode = String(row[codeCol] ?? '').trim();
    if (!rawCode) continue;

    const rawQtyStr = String(row[qtyCol] ?? '').replace(/,/g, '').trim();
    const parsedQty = parseFloat(rawQtyStr);
    const qty = isNaN(parsedQty) ? 0 : parsedQty;
    const rawName = nameCol ? cleanExcelValue(row[nameCol]) : '';
    const rawLoc = locationCol ? cleanExcelValue(row[locationCol]) : '';

    const mapKey = rawCode.toUpperCase();
    const existing = map.get(mapKey);

    if (existing) {
      existing.systemStockQty = sumDuplicates
        ? Number((existing.systemStockQty + qty).toFixed(4))
        : qty;
      if (!existing.itemName && rawName) {
        existing.itemName = rawName;
      }
      if (!existing.location && rawLoc) {
        existing.location = rawLoc;
      }
    } else {
      map.set(mapKey, {
        itemCode: rawCode,
        itemName: rawName || undefined,
        location: rawLoc || undefined,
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
  const { codeCol, qtyCol, locationCol } = detectMainStockColumns(headers);
  return buildSystemStockItemsFromMapping(rows, codeCol, qtyCol, true, locationCol);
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
      'Location': '',
    },
    {
      'Code': 'AA00000292',
      'BARCODE': '8852629000389',
      'Name': 'ABILIFY 5 mg TABLET (ARIPIPRAZOLE)',
      'ยอดคงเหลือในระบบหลัก': 50,
      'Unit Name': 'TAB',
      'Location': '',
    },
    {
      'Code': 'AA00000305',
      'BARCODE': '8851000100201',
      'Name': 'AMOXICILLIN 500 mg CAPSULE',
      'ยอดคงเหลือในระบบหลัก': 200,
      'Unit Name': 'CAP',
      'Location': 'Shelf A-01',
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

    if (physicalQty !== null) {
      const effectiveSystemQty = systemQty !== null ? systemQty : 0;
      const rawDiff = physicalQty - effectiveSystemQty;
      diff = rawDiff === 0 ? 0 : rawDiff;
      diffStatus = diff === 0 ? 'ตรงกัน' : 'ไม่ตรงกัน';
    } else if (systemQty !== null) {
      const rawDiff = -systemQty;
      diff = rawDiff === 0 ? 0 : rawDiff;
    }

    return {
      'BARCODE': item.barcode || '',
      'Code (รหัส)': item.itemCode || '',
      'Name (ชื่อยา / เวชภัณฑ์)': item.itemName || '',
      'ประเภท (Type)': item.medicineType || '',
      'Location (ที่จัดเก็บ)': item.location || '',
      'ยอดในระบบหลัก (System)': systemQty !== null ? systemQty : physicalQty !== null ? 0 : '-',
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

/**
 * 6. Export เฉพาะรายการที่มียอดจากระบบหลัก (Main System Stock) ออกเป็นไฟล์ Excel
 */
export const exportMainSystemStockToExcel = (items: MasterItem[]) => {
  const mainItems = items.filter((i) => i.systemStockQty !== undefined);
  if (mainItems.length === 0) {
    alert('ยังไม่มีรายการยอดจากระบบหลักสำหรับส่งออก');
    return;
  }

  const exportRows = mainItems.map((item) => ({
    'Code (รหัส)': item.itemCode || '',
    'BARCODE': item.barcode || '',
    'Name (ชื่อยา / เวชภัณฑ์)': item.itemName || '',
    'ประเภท (Type)': item.medicineType || '',
    'Location (ที่จัดเก็บ)': item.location || '',
    'ยอดในระบบหลัก (Main System)': item.systemStockQty ?? 0,
    'Unit Name (หน่วยนับ)': item.unitName || '',
    'อัปเดตล่าสุดเมื่อ': item.systemStockUpdatedAt
      ? new Date(item.systemStockUpdatedAt).toLocaleString('th-TH')
      : '-',
  }));

  const ws = XLSX.utils.json_to_sheet(exportRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'MainSystemStock');

  const now = new Date();
  const dateStr = now.toISOString().split('T')[0];
  XLSX.writeFile(wb, `Main_System_Stock_${dateStr}.xlsx`);
};

/**
 * 7. Export รายการที่ซ้ำ / ปรับแก้บาร์โค้ด / ถูกข้าม ระหว่างการ Import Excel Master Data
 */
export const exportImportIssuesToExcel = (
  issues: ImportIssueRow[],
  sourceFileName: string = 'MasterData'
) => {
  if (!issues || issues.length === 0) return;

  const categoryLabels: Record<ImportIssueRow['category'], string> = {
    SKIPPED_BLANK: 'ข้าม (ไม่มีรหัส Code)',
    SHARED_BARCODE: 'บาร์โค้ดใช้ร่วมกับ Code อื่น (นำเข้าครบทั้งคู่ตามจริง)',
    DUPLICATE_CODE_MERGED: 'รหัส Code ซ้ำในไฟล์ Excel (ยุบรวมเหลือ 1 แถว)',
  };

  const exportRows = issues.map((row, idx) => ({
    'ลำดับ': idx + 1,
    'แถวใน Excel': row.excelRow > 0 ? row.excelRow : '-',
    'ประเภทเหตุการณ์': categoryLabels[row.category] || row.category,
    'Code (รหัสยา/เวชภัณฑ์)': row.itemCode || '-',
    'Barcode เดิมในไฟล์': row.originalBarcode || '-',
    'Barcode ที่บันทึกจริง': row.assignedBarcode || '-',
    'Name (ชื่อยา/เวชภัณฑ์)': row.itemName || '-',
    'รายละเอียด / สาเหตุ': row.reason,
  }));

  const ws = XLSX.utils.json_to_sheet(exportRows);
  ws['!cols'] = [
    { wch: 8 },
    { wch: 13 },
    { wch: 46 },
    { wch: 18 },
    { wch: 20 },
    { wch: 20 },
    { wch: 45 },
    { wch: 55 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ImportReport');

  const baseName = sourceFileName.replace(/\.[^.]+$/, '');
  const dateStr = new Date().toISOString().split('T')[0];
  const fileName = `Import_Report_${baseName}_${dateStr}.xlsx`;

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * 8. Export Log ประวัติการล้างข้อมูล Scan History ออกเป็นไฟล์ Excel
 */
export const exportHistoryClearLogsToExcel = (logs: HistoryClearAuditLog[]): boolean => {
  if (!logs || logs.length === 0) {
    alert('ยังไม่มีประวัติการล้าง History สำหรับส่งออก');
    return false;
  }

  const exportRows = logs.map((log, idx) => ({
    'ลำดับ': idx + 1,
    'วัน-เวลาที่ล้างประวัติ': log.clearedAt ? new Date(log.clearedAt).toLocaleString('th-TH') : '-',
    'รหัสพนักงานผู้ดำเนินการ': log.clearedByEmployeeId || '-',
    'ชื่อผู้ดำเนินการ': log.clearedByName || '-',
    'สิทธิ์ (Role)': log.clearedByRole === 'admin' ? 'Admin' : 'User ปกติ',
    'จำนวนรายการที่ถูกลบ': log.deletedCount,
    'เหตุผล / หมายเหตุ': log.reason || '-',
  }));

  const ws = XLSX.utils.json_to_sheet(exportRows);
  ws['!cols'] = [
    { wch: 8 },
    { wch: 24 },
    { wch: 20 },
    { wch: 28 },
    { wch: 14 },
    { wch: 20 },
    { wch: 45 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'HistoryClearLogs');

  const dateStr = new Date().toISOString().split('T')[0];
  const fileName = `History_Clear_Audit_Logs_${dateStr}.xlsx`;

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
};

/**
 * 9. Export รายการ Code จากระบบ Main ที่ไม่พบใน Manual Master ออกเป็นไฟล์ Excel
 */
export const exportUnmatchedSystemCodesToExcel = (
  unmatchedItems: SystemStockImportItem[],
  sourceFileName: string = 'MainSystemStock'
): boolean => {
  if (!unmatchedItems || unmatchedItems.length === 0) return false;

  const exportRows = unmatchedItems.map((item, idx) => ({
    'ลำดับ': idx + 1,
    'Code (จากระบบ Main)': item.itemCode || item.barcode || '-',
    'ชื่อรายการ (จากไฟล์ระบบ Main)': item.itemName || '-',
    'ยอดคงคลังในระบบ Main': item.systemStockQty,
    'สถานะ': 'ไม่พบ Code นี้ใน Manual Master',
  }));

  const ws = XLSX.utils.json_to_sheet(exportRows);
  ws['!cols'] = [
    { wch: 8 },
    { wch: 22 },
    { wch: 44 },
    { wch: 22 },
    { wch: 30 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'UnmatchedCodes');

  const baseName = sourceFileName.replace(/\.[^.]+$/, '');
  const dateStr = new Date().toISOString().split('T')[0];
  const fileName = `Unmatched_Main_Codes_${baseName}_${dateStr}.xlsx`;

  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
};
