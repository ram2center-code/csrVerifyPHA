export interface MasterItem {
  id: string;
  barcode: string;           // รหัสบาร์โค้ดหลักที่ใช้ยิงสแกน (Key สำหรับค้นหา เช่น 8852629000372)
  itemCode: string;          // รหัสยา / รหัสสินค้า (Code เช่น AA00000291)
  itemName: string;          // ชื่อยา / สินค้า (Name เช่น ABILIFY 2 mg TABLET...)
  medicineType?: string;     // ประเภท (MEDICINE TYPE เช่น ยาเม็ด, นมและอาหารทางการแพทย์)
  unitName?: string;         // หน่วยนับ (Unit เช่น CAP, TAB, BOT, CAN, PFP)
  packageUnit?: string;      // หน่วยบรรจุภัณฑ์ (Package เช่น BOX, PFP, CAN, BOT)
  standardPack?: string;     // ขนาดบรรจุมาตรฐาน (Standard เช่น 90 CAP / BOX, 1 CAN / CAN)
  itemType?: string;         // รหัสประเภทสินค้า (Item Type เช่น 33, 66)
  imageUrl?: string;         // รูปภาพ (ถ้ามี)
  department?: string;       // แผนก / คลังยา
  sterilizationDate?: string;// วันที่ผลิต / ผลิตภัณฑ์
  expiryDate?: string;       // วันหมดอายุ
  lotNumber?: string;        // หมายเลข Lot
  location?: string;         // สถานที่จัดเก็บ / ชั้นวาง
  status?: 'sterile' | 'expired' | 'recalled' | 'available' | 'in_use';
  importedAt?: string;       // เวลาที่ import เข้ามา
  lastScannedQty?: number;   // จำนวนล่าสุดที่เคยสแกนบันทึกไว้
  lastScannedAt?: string;    // เวลาที่เคยสแกนบันทึกล่าสุด
  lastComment?: string;      // คอมเมนต์ล่าสุด
  lastVerifiedBy?: string;   // ผู้บันทึกล่าสุด (รหัสพนักงาน - ชื่อ)
  systemStockQty?: number;   // ยอดจำนวนในระบบหลัก (System Stock Balance) ที่นำเข้าจากไฟล์ระบบหลัก
  systemStockUpdatedAt?: string; // วันเวลาที่อัปเดตยอดระบบหลัก
  excelRowNumber?: number;   // เลขแถวในไฟล์ Excel (ใช้สำหรับรายงานผลการ Import)
  rawExtra?: Record<string, any>; // ข้อมูลคอลัมน์อื่นๆ ใน Excel ทั้งหมด
}

export interface ImportIssueRow {
  excelRow: number;          // แถวในไฟล์ Excel (นับหัวตารางเป็นแถว 1)
  category: 'SKIPPED_BLANK' | 'SHARED_BARCODE' | 'DUPLICATE_CODE_MERGED';
  itemCode: string;
  originalBarcode: string;
  assignedBarcode: string;
  itemName: string;
  reason: string;
}

export interface SystemStockImportItem {
  barcode?: string;
  itemCode?: string;
  itemName?: string;
  location?: string;
  systemStockQty: number;
  unitName?: string;
}

export interface ScanVerificationResult {
  scanTimestamp: string;
  scannedCode: string;
  found: boolean;
  item?: MasterItem;
  location?: string;         // สถานที่จัดเก็บ / ชั้นวาง / คลัง ที่บันทึกสำหรับรหัสนี้
  quantity?: number;         // จำนวนที่นับ / ตรวจสอบจริงรอบนี้ (Physical Count)
  systemStockQty?: number;   // ยอดในระบบหลักตอนที่ตรวจ (System Balance)
  diffQty?: number;          // ผลต่าง (Physical - System): ลบ=ขาด, บวก=เกิน, 0=ตรง
  comment?: string;          // ข้อความคอมเมนต์ / หมายเหตุ
  savedAt?: string;          // Timestamp เวลาตอนกดยืนยันบันทึก
  verificationStatus: 'VALID' | 'EXPIRED' | 'NOT_FOUND' | 'RECALLED' | 'WARNING';
  message: string;
  verifiedBy?: string;
}

export interface EmployeeUser {
  id: string;
  employeeId: string;
  fullName: string;
  department?: string;
  role?: 'admin' | 'operator';
  canClearHistory?: boolean;
  isActive?: boolean;
  createdAt?: string;
}

export interface HistoryClearAuditLog {
  id: string;
  clearedByEmployeeId: string;
  clearedByName: string;
  clearedByRole: string;
  deletedCount: number;
  reason: string;
  clearedAt: string;
}

export interface VerificationItem {
  id: string;
  itemCode: string;
  itemName: string;
  department: string;
  sterilizationDate: string;
  expiryDate: string;
  lotNumber: string;
  status: 'sterile' | 'expired' | 'recalled' | 'unverified';
  verifiedAt?: string;
  verifiedBy?: string;
}
