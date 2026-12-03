import { supabase, isSupabaseConfigured } from './supabaseClient';
import type { MasterItem, SystemStockImportItem, EmployeeUser, ScanVerificationResult } from '../types';

export const TABLE_NAME = 'medicine_master';
export const EMPLOYEES_TABLE = 'employees';
export const SCAN_LOGS_TABLE = 'scan_audit_logs';

/**
 * ทดสอบการเชื่อมต่อ Database Supabase และตรวจสอบตาราง medicine_master
 */
export const testSupabaseConnection = async (): Promise<{
  connected: boolean;
  message: string;
  rowCount?: number;
  latencyMs?: number;
}> => {
  if (!isSupabaseConfigured) {
    return {
      connected: false,
      message: 'ยังไม่ได้ตั้งค่า VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY ในไฟล์ .env (หรือค่ายังเป็นค่าว่าง)',
    };
  }

  const startTime = performance.now();

  try {
    const { count, error } = await supabase
      .from(TABLE_NAME)
      .select('*', { count: 'exact', head: true });

    const latencyMs = Math.round(performance.now() - startTime);

    if (error) {
      if (error.code === '42P01' || error.message.includes('relation') || error.message.includes('does not exist')) {
        return {
          connected: false,
          latencyMs,
          message: `เชื่อมต่อ Supabase ได้แล้ว แต่ไม่พบตาราง "${TABLE_NAME}" — กรุณารันคำสั่งใน supabase_schema.sql ใน Supabase SQL Editor`,
        };
      }
      return {
        connected: false,
        latencyMs,
        message: `เชื่อมต่อไม่สำเร็จ: ${error.message} (Code: ${error.code})`,
      };
    }

    return {
      connected: true,
      latencyMs,
      rowCount: count ?? 0,
      message: `เชื่อมต่อ Supabase สำเร็จ! (พบข้อมูลในตาราง ${count ?? 0} รายการ, ความเร็วตอบสนอง ${latencyMs} ms)`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      connected: false,
      message: `เกิดข้อผิดพลาดในการเชื่อมต่อ: ${msg}`,
    };
  }
};

/**
 * ค้นหาข้อมูลประวัติการสแกนล่าสุดของสินค้านั้นจากตาราง scan_audit_logs
 */
export const fetchLastScanHistory = async (code: string): Promise<{
  lastQty?: number;
  lastSavedAt?: string;
  lastComment?: string;
  lastVerifiedBy?: string;
} | null> => {
  if (!isSupabaseConfigured) return null;

  try {
    const clean = code.trim();
    const { data, error } = await supabase
      .from('scan_audit_logs')
      .select('quantity, comment, saved_at, scanned_at, verified_by')
      .or(`scanned_code.eq.${clean},item_code.eq.${clean}`)
      .order('saved_at', { ascending: false })
      .limit(1);

    if (error || !data || data.length === 0) {
      return null;
    }

    const row = data[0];
    return {
      lastQty: row.quantity !== null ? Number(row.quantity) : undefined,
      lastSavedAt: row.saved_at || row.scanned_at,
      lastComment: row.comment || '',
      lastVerifiedBy: row.verified_by || '',
    };
  } catch {
    return null;
  }
};

/**
 * ค้นหาข้อมูลยาจาก Supabase ด้วย Barcode หรือ Item Code แบบ Real-time
 * พร้อมค้นหาประวัติการสแกนล่าสุด (จำนวนล่าสุด, วันที่ล่าสุด)
 */
export const queryBarcodeFromSupabase = async (code: string): Promise<MasterItem | null> => {
  if (!isSupabaseConfigured) return null;

  const clean = code.trim();
  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select('*')
    .or(`barcode.eq.${clean},item_code.eq.${clean}`)
    .limit(1);

  if (error || !data || data.length === 0) {
    return null;
  }

  const row = data[0];

  // ค้นหาจำนวนล่าสุดที่เคยบันทึกไว้ใน scan_audit_logs
  const lastScan = await fetchLastScanHistory(row.barcode || row.item_code || clean);

  return {
    id: String(row.id),
    medicineType: row.medicine_type || '',
    barcode: row.barcode || '',
    itemCode: row.item_code || '',
    itemName: row.item_name || '',
    unitName: row.unit_name || '',
    imageUrl: row.image_url || '',
    department: row.department || '',
    status: row.status || 'available',
    importedAt: row.created_at || '',
    systemStockQty: row.system_stock_qty !== null && row.system_stock_qty !== undefined ? Number(row.system_stock_qty) : undefined,
    systemStockUpdatedAt: row.system_stock_updated_at || undefined,
    lastScannedQty: lastScan?.lastQty,
    lastScannedAt: lastScan?.lastSavedAt,
    lastComment: lastScan?.lastComment,
    lastVerifiedBy: lastScan?.lastVerifiedBy,
    rawExtra: row,
  };
};

/**
 * ดึงข้อมูล Master Data ยาทั้งหมดจาก Supabase
 */
export const fetchMasterItemsFromSupabase = async (): Promise<MasterItem[]> => {
  if (!isSupabaseConfigured) {
    throw new Error('ยังไม่ได้ตั้งค่า VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY ในไฟล์ .env');
  }

  const { data, error } = await supabase
    .from(TABLE_NAME)
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`เกิดข้อผิดพลาดในการดึงข้อมูลจาก Supabase: ${error.message}`);
  }

  if (!data) return [];

  // ดึงยอดประวัติสแกนล่าสุดของทุกรายการพร้อมกัน
  const { data: latestLogs } = await supabase
    .from('scan_audit_logs')
    .select('scanned_code, item_code, quantity, saved_at, comment, verified_by')
    .order('saved_at', { ascending: false })
    .limit(500);

  const logMap = new Map<string, { qty: number; savedAt: string; comment?: string; verifiedBy?: string }>();
  if (latestLogs) {
    for (const log of latestLogs) {
      const key1 = log.scanned_code?.trim();
      const key2 = log.item_code?.trim();
      if (key1 && !logMap.has(key1)) {
        logMap.set(key1, {
          qty: Number(log.quantity),
          savedAt: log.saved_at,
          comment: log.comment,
          verifiedBy: log.verified_by,
        });
      }
      if (key2 && !logMap.has(key2)) {
        logMap.set(key2, {
          qty: Number(log.quantity),
          savedAt: log.saved_at,
          comment: log.comment,
          verifiedBy: log.verified_by,
        });
      }
    }
  }

  return data.map((row: any) => {
    const scanInfo = logMap.get(row.barcode) || logMap.get(row.item_code);
    return {
      id: String(row.id),
      medicineType: row.medicine_type || '',
      barcode: row.barcode || '',
      itemCode: row.item_code || '',
      itemName: row.item_name || '',
      unitName: row.unit_name || '',
      imageUrl: row.image_url || '',
      department: row.department || '',
      status: row.status || 'available',
      importedAt: row.created_at || '',
      systemStockQty: row.system_stock_qty !== null && row.system_stock_qty !== undefined ? Number(row.system_stock_qty) : undefined,
      systemStockUpdatedAt: row.system_stock_updated_at || undefined,
      lastScannedQty: scanInfo?.qty,
      lastScannedAt: scanInfo?.savedAt,
      lastComment: scanInfo?.comment,
      lastVerifiedBy: scanInfo?.verifiedBy,
      rawExtra: row,
    };
  });
};

/**
 * ดึงประวัติการสแกนทั้งหมดจากตาราง scan_audit_logs บน Supabase
 */
export const fetchScanHistoryFromSupabase = async (limit: number = 500): Promise<ScanVerificationResult[]> => {
  if (!isSupabaseConfigured) return [];

  const { data, error } = await supabase
    .from(SCAN_LOGS_TABLE)
    .select('*')
    .order('saved_at', { ascending: false })
    .limit(limit);

  if (error || !data) {
    console.warn('Could not fetch scan history from Supabase:', error?.message);
    return [];
  }

  return data.map((row: any) => {
    const rawDate = row.saved_at || row.scanned_at;
    let formattedSavedAt = '';
    if (rawDate) {
      const d = new Date(rawDate);
      if (!isNaN(d.getTime())) {
        formattedSavedAt =
          d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
          ' (' +
          d.toISOString().split('T')[0] +
          ')';
      }
    }

    const found = Boolean(row.is_matched);
    return {
      scanTimestamp: formattedSavedAt,
      savedAt: formattedSavedAt,
      scannedCode: row.scanned_code || '',
      found,
      item: found
        ? {
            id: String(row.id),
            barcode: row.scanned_code || '',
            itemCode: row.item_code || '',
            itemName: row.item_name || '',
            medicineType: row.medicine_type || '',
          }
        : undefined,
      quantity: row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : 1,
      systemStockQty:
        row.system_stock_qty !== null && row.system_stock_qty !== undefined
          ? Number(row.system_stock_qty)
          : undefined,
      diffQty:
        row.diff_qty !== null && row.diff_qty !== undefined ? Number(row.diff_qty) : undefined,
      comment: row.comment || '',
      verifiedBy: row.verified_by || '',
      verificationStatus: found ? 'VALID' : 'NOT_FOUND',
      message: found
        ? `พบข้อมูล: [${row.item_code || ''}] ${row.item_name || ''}`
        : `ไม่พบข้อมูลบาร์โค้ด "${row.scanned_code || ''}"`,
    };
  });
};

/**
 * ลบประวัติการสแกนทั้งหมดในตาราง scan_audit_logs บน Supabase
 */
export const clearSupabaseScanLogs = async (): Promise<void> => {
  if (!isSupabaseConfigured) {
    throw new Error('ยังไม่ได้ตั้งค่า Supabase ในไฟล์ .env');
  }

  const { error } = await supabase
    .from(SCAN_LOGS_TABLE)
    .delete()
    .not('id', 'is', null);

  if (error) {
    throw new Error(`ลบประวัติการสแกนบน Supabase ไม่สำเร็จ: ${error.message}`);
  }
};

/**
 * ลบข้อมูลทั้งหมดในตาราง medicine_master บน Supabase
 */
export const clearSupabaseMasterTable = async (): Promise<void> => {
  if (!isSupabaseConfigured) {
    throw new Error('ยังไม่ได้ตั้งค่า Supabase ในไฟล์ .env');
  }

  const { error } = await supabase
    .from(TABLE_NAME)
    .delete()
    .neq('id', 0);

  if (error) {
    throw new Error(`ลบข้อมูลบน Supabase ไม่สำเร็จ: ${error.message}`);
  }
};

/**
 * Bulk Upsert ข้อมูลจาก Excel เข้า Supabase โดยตรง (Direct Upload)
 * พร้อมระบบ Deduplicate กำจัดบาร์โค้ดที่ซ้ำกันในไฟล์ Excel ก่อนส่งเข้าฐานข้อมูล
 */
export const bulkUploadToSupabase = async (
  items: MasterItem[],
  onProgress?: (progressPercent: number) => void
): Promise<{ successCount: number; errors: string[] }> => {
  if (!isSupabaseConfigured) {
    throw new Error('กรุณาระบุ URL และ Anon Key ในไฟล์ .env ก่อนทำการ Upload ขึ้น Supabase');
  }

  const uniqueBarcodeMap = new Map<string, any>();

  for (const item of items) {
    const rawBarcode = String(item.barcode || '').trim();
    if (!rawBarcode) continue;

    uniqueBarcodeMap.set(rawBarcode, {
      barcode: rawBarcode,
      item_code: String(item.itemCode || rawBarcode).trim(),
      item_name: String(item.itemName || 'ไม่ระบุชื่อ').trim(),
      medicine_type: String(item.medicineType || '').trim(),
      unit_name: String(item.unitName || '').trim(),
      image_url: String(item.imageUrl || '').trim(),
      status: item.status || 'available',
    });
  }

  const uniqueRecords = Array.from(uniqueBarcodeMap.values());

  if (uniqueRecords.length === 0) {
    throw new Error('ไม่พบบาร์โค้ดที่ถูกต้องในไฟล์ Excel (บาร์โค้ดว่างทั้งหมด)');
  }

  const BATCH_SIZE = 100;
  let successCount = 0;
  const errors: string[] = [];

  for (let i = 0; i < uniqueRecords.length; i += BATCH_SIZE) {
    const chunk = uniqueRecords.slice(i, i + BATCH_SIZE);

    const { error } = await supabase
      .from(TABLE_NAME)
      .upsert(chunk, { onConflict: 'barcode' });

    if (error) {
      errors.push(`ชุดที่ ${Math.floor(i / BATCH_SIZE) + 1}: ${error.message}`);
    } else {
      successCount += chunk.length;
    }

    if (onProgress) {
      const percent = Math.min(100, Math.round(((i + chunk.length) / uniqueRecords.length) * 100));
      onProgress(percent);
    }
  }

  return { successCount, errors };
};

/**
 * บันทึกประวัติการสแกนขึ้น Supabase (Audit Logs) พร้อมจำนวน คอมเมนต์ และ Timestamp ตอนบันทึก
 */
export const saveScanLogToSupabase = async (
  scannedCode: string,
  matchedItem?: MasterItem,
  quantity: number = 1,
  comment: string = '',
  verifiedBy: string = 'iPad Station',
  systemStockQty?: number,
  diffQty?: number
): Promise<{ success: boolean; savedAt: string; error?: string }> => {
  const currentIso = new Date().toISOString();

  if (!isSupabaseConfigured) {
    return { success: true, savedAt: currentIso };
  }

  try {
    const { error } = await supabase.from('scan_audit_logs').insert([
      {
        scanned_code: scannedCode,
        is_matched: Boolean(matchedItem),
        item_code: matchedItem?.itemCode || null,
        item_name: matchedItem?.itemName || null,
        medicine_type: matchedItem?.medicineType || null,
        quantity: Number(quantity) || 1,
        system_stock_qty: systemStockQty !== undefined ? Number(systemStockQty) : null,
        diff_qty: diffQty !== undefined ? Number(diffQty) : null,
        comment: comment ? comment.trim() : null,
        verified_by: verifiedBy,
        saved_at: currentIso,
      },
    ]);

    if (error) {
      console.error('Failed to log scan to Supabase:', error);
      return { success: false, savedAt: currentIso, error: error.message };
    }

    return { success: true, savedAt: currentIso };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('Failed to log scan to Supabase:', err);
    return { success: false, savedAt: currentIso, error: msg };
  }
};

/**
 * นำเข้ายอดคงคลังจากระบบหลัก (System Stock Import) เข้า Supabase
 * Map ด้วย Code (item_code) เป็นหลัก และ fallback ไปที่ barcode หากไม่พบ
 * อัปเดตคอลัมน์ system_stock_qty และ system_stock_updated_at ใน medicine_master
 */
export const updateSystemStockInSupabase = async (
  stockItems: SystemStockImportItem[],
  onProgress?: (progressPercent: number) => void
): Promise<{
  updatedCount: number;
  matchedCodesCount: number;
  unmatchedCodes: string[];
  errors: string[];
}> => {
  if (!isSupabaseConfigured) {
    throw new Error('กรุณาระบุ URL และ Anon Key ในไฟล์ .env ก่อนทำการ Import');
  }

  const nowIso = new Date().toISOString();
  let updatedCount = 0;
  let matchedCodesCount = 0;
  const unmatchedCodes: string[] = [];
  const errors: string[] = [];

  const CONCURRENCY = 10;

  for (let i = 0; i < stockItems.length; i += CONCURRENCY) {
    const chunk = stockItems.slice(i, i + CONCURRENCY);

    await Promise.all(
      chunk.map(async (item, idx) => {
        const rowNum = i + idx + 1;
        const codeKey = (item.itemCode || item.barcode || '').trim();
        if (!codeKey) return;

        try {
          let matchedRows = 0;

          // 1. Map ด้วย item_code (Code) ก่อนเป็นหลัก (ไม่สนตัวพิมพ์เล็ก-ใหญ่)
          if (item.itemCode) {
            const { data, error } = await supabase
              .from(TABLE_NAME)
              .update({
                system_stock_qty: item.systemStockQty,
                system_stock_updated_at: nowIso,
              })
              .ilike('item_code', item.itemCode.trim())
              .select('id');

            if (error) {
              errors.push(`แถวที่ ${rowNum} (${codeKey}): ${error.message}`);
              return;
            }
            matchedRows = data?.length ?? 0;
          }

          // 2. Fallback: ถ้ายังไม่เจอ ให้ลอง Map ด้วย barcode
          if (matchedRows === 0) {
            const barcodeTarget = (item.barcode || item.itemCode || '').trim();
            if (barcodeTarget) {
              const { data, error } = await supabase
                .from(TABLE_NAME)
                .update({
                  system_stock_qty: item.systemStockQty,
                  system_stock_updated_at: nowIso,
                })
                .eq('barcode', barcodeTarget)
                .select('id');

              if (error) {
                errors.push(`แถวที่ ${rowNum} (${codeKey}): ${error.message}`);
                return;
              }
              matchedRows = data?.length ?? 0;
            }
          }

          if (matchedRows > 0) {
            matchedCodesCount++;
            updatedCount += matchedRows;
          } else {
            unmatchedCodes.push(codeKey);
          }
        } catch (e: unknown) {
          const msg = e instanceof Error ? e.message : String(e);
          errors.push(`แถวที่ ${rowNum} (${codeKey}): ${msg}`);
        }
      })
    );

    if (onProgress) {
      onProgress(Math.min(100, Math.round(((i + chunk.length) / stockItems.length) * 100)));
    }
  }

  return { updatedCount, matchedCodesCount, unmatchedCodes, errors };
};

/**
 * ค้นหาและตรวจสอบข้อมูลพนักงานจาก Supabase ด้วย Employee ID และ Password (Login)
 */
export const verifyEmployeeLogin = async (
  employeeId: string,
  password: string
): Promise<{
  success: boolean;
  user?: EmployeeUser;
  message: string;
}> => {
  if (!isSupabaseConfigured) {
    return {
      success: false,
      message: 'ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase ใน .env',
    };
  }

  const cleanId = employeeId.trim();
  if (!cleanId) {
    return {
      success: false,
      message: 'กรุณาระบุรหัสพนักงาน',
    };
  }

  if (!password) {
    return {
      success: false,
      message: 'กรุณาระบุรหัสผ่าน',
    };
  }

  try {
    const { data, error } = await supabase
      .from(EMPLOYEES_TABLE)
      .select('*')
      .ilike('employee_id', cleanId)
      .limit(1);

    if (error) {
      if (error.code === '42P01' || error.message.includes('does not exist')) {
        return {
          success: false,
          message: `ยังไม่พบตาราง "${EMPLOYEES_TABLE}" ใน Supabase — กรุณารันคำสั่ง SQL สร้างตารางพนักงานใน supabase_schema.sql`,
        };
      }
      return {
        success: false,
        message: `ข้อผิดพลาดในการตรวจสอบ: ${error.message}`,
      };
    }

    if (!data || data.length === 0) {
      return {
        success: false,
        message: 'รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง',
      };
    }

    const emp = data[0];
    if (emp.is_active === false) {
      return {
        success: false,
        message: `รหัสพนักงาน "${cleanId}" ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ`,
      };
    }

    if (emp.password === undefined) {
      return {
        success: false,
        message:
          'ยังไม่พบคอลัมน์ "password" ในตาราง employees — กรุณารันคำสั่ง ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS password VARCHAR(255) NOT NULL DEFAULT \'1234\'; ใน Supabase SQL Editor',
      };
    }

    if (String(emp.password ?? '') !== password) {
      return {
        success: false,
        message: 'รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง',
      };
    }

    return {
      success: true,
      user: {
        id: String(emp.id),
        employeeId: emp.employee_id,
        fullName: emp.full_name,
        department: emp.department || '',
        role: (emp.role || 'operator').toLowerCase() === 'admin' ? 'admin' : 'operator',
        isActive: emp.is_active ?? true,
      },
      message: `เข้าสู่ระบบสำเร็จ: ยินดีต้อนรับคุณ ${emp.full_name}`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      message: `เกิดข้อผิดพลาดในการเชื่อมต่อ: ${msg}`,
    };
  }
};

/**
 * ดึงรายชื่อพนักงานทั้งหมดจากตาราง employees บน Supabase
 */
export const fetchEmployeesFromSupabase = async (): Promise<EmployeeUser[]> => {
  if (!isSupabaseConfigured) {
    throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase ใน .env');
  }

  const { data, error } = await supabase
    .from(EMPLOYEES_TABLE)
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`ไม่สามารถดึงรายชื่อพนักงานได้: ${error.message}`);
  }

  return (data || []).map((emp: any) => ({
    id: String(emp.id),
    employeeId: emp.employee_id || '',
    fullName: emp.full_name || '',
    department: emp.department || '',
    role: (emp.role || 'operator').toLowerCase() === 'admin' ? 'admin' : 'operator',
    isActive: emp.is_active ?? true,
    createdAt: emp.created_at || '',
  }));
};

/**
 * เพิ่มพนักงานใหม่เข้าตาราง employees บน Supabase
 */
export const createEmployeeInSupabase = async (payload: {
  employeeId: string;
  password: string;
  fullName: string;
  department?: string;
  role: 'admin' | 'operator';
  isActive: boolean;
}): Promise<EmployeeUser> => {
  if (!isSupabaseConfigured) {
    throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase ใน .env');
  }

  const { data, error } = await supabase
    .from(EMPLOYEES_TABLE)
    .insert([
      {
        employee_id: payload.employeeId.trim(),
        password: payload.password,
        full_name: payload.fullName.trim(),
        department: payload.department?.trim() || null,
        role: payload.role,
        is_active: payload.isActive,
      },
    ])
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505' || error.message.toLowerCase().includes('duplicate')) {
      throw new Error(`รหัสพนักงาน "${payload.employeeId.trim()}" มีอยู่ในระบบแล้ว`);
    }
    throw new Error(`เพิ่มพนักงานไม่สำเร็จ: ${error.message}`);
  }

  return {
    id: String(data.id),
    employeeId: data.employee_id,
    fullName: data.full_name,
    department: data.department || '',
    role: data.role === 'admin' ? 'admin' : 'operator',
    isActive: data.is_active ?? true,
    createdAt: data.created_at || '',
  };
};

/**
 * แก้ไขข้อมูลพนักงานในตาราง employees บน Supabase
 */
export const updateEmployeeInSupabase = async (
  id: string,
  payload: {
    employeeId: string;
    password?: string;
    fullName: string;
    department?: string;
    role: 'admin' | 'operator';
    isActive: boolean;
  }
): Promise<EmployeeUser> => {
  if (!isSupabaseConfigured) {
    throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase ใน .env');
  }

  const updateBody: Record<string, any> = {
    employee_id: payload.employeeId.trim(),
    full_name: payload.fullName.trim(),
    department: payload.department?.trim() || null,
    role: payload.role,
    is_active: payload.isActive,
  };

  if (payload.password && payload.password.trim() !== '') {
    updateBody.password = payload.password;
  }

  const { data, error } = await supabase
    .from(EMPLOYEES_TABLE)
    .update(updateBody)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    if (error.code === '23505' || error.message.toLowerCase().includes('duplicate')) {
      throw new Error(`รหัสพนักงาน "${payload.employeeId.trim()}" ซ้ำกับพนักงานคนอื่นในระบบ`);
    }
    throw new Error(`อัปเดตข้อมูลพนักงานไม่สำเร็จ: ${error.message}`);
  }

  return {
    id: String(data.id),
    employeeId: data.employee_id,
    fullName: data.full_name,
    department: data.department || '',
    role: data.role === 'admin' ? 'admin' : 'operator',
    isActive: data.is_active ?? true,
    createdAt: data.created_at || '',
  };
};

/**
 * ลบพนักงานออกจากตาราง employees บน Supabase
 */
export const deleteEmployeeInSupabase = async (id: string): Promise<void> => {
  if (!isSupabaseConfigured) {
    throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase ใน .env');
  }

  const { error } = await supabase.from(EMPLOYEES_TABLE).delete().eq('id', id);

  if (error) {
    throw new Error(`ลบพนักงานไม่สำเร็จ: ${error.message}`);
  }
};
