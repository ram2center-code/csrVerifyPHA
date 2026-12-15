import React, { useState, useRef, useMemo, type ChangeEvent } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  Alert,
  CircularProgress,
  Stack,
  alpha,
  TextField,
  InputAdornment,
  LinearProgress,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Autocomplete,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Tabs,
  Tab,
  IconButton,
  Tooltip,
} from '@mui/material';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import DeleteSweepRoundedIcon from '@mui/icons-material/DeleteSweepRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import MedicationRoundedIcon from '@mui/icons-material/MedicationRounded';
import CloudUploadRoundedIcon from '@mui/icons-material/CloudUploadRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import NetworkCheckRoundedIcon from '@mui/icons-material/NetworkCheckRounded';
import FilterAltOffRoundedIcon from '@mui/icons-material/FilterAltOffRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import PreviewRoundedIcon from '@mui/icons-material/PreviewRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import ClearRoundedIcon from '@mui/icons-material/ClearRounded';
import BackspaceOutlinedIcon from '@mui/icons-material/BackspaceOutlined';

import type { MasterItem, EmployeeUser, ImportIssueRow } from '../types';
import {
  parseExcelFileWithReport,
  exportTemplateExcel,
  exportMasterDataToExcel,
  exportImportIssuesToExcel,
  type ParsedExcelReport,
} from '../utils/excelParser';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import {
  bulkUploadToSupabase,
  prepareMasterUploadPlan,
  testSupabaseConnection,
  clearSupabaseMasterTable,
  updateMasterItemInSupabase,
  SUPABASE_BARCODE_NULLABLE_MIGRATION_SQL,
  type PreparedMasterUploadPlan,
} from '../lib/supabaseService';

interface MasterDataViewProps {
  masterItems: MasterItem[];
  onRefreshFromSupabase: () => void;
  isLoading: boolean;
  currentUser?: EmployeeUser | null;
}

export const MasterDataView: React.FC<MasterDataViewProps> = ({
  masterItems,
  onRefreshFromSupabase,
  isLoading,
  currentUser,
}) => {
  const isAdmin = currentUser?.role?.toLowerCase() === 'admin';
  const [parsingPreview, setParsingPreview] = useState(false);
  const [uploadingToSupabase, setUploadingToSupabase] = useState(false);
  const [testingConn, setTestingConn] = useState(false);
  const [cloudProgress, setCloudProgress] = useState(0);
  const [previewData, setPreviewData] = useState<{
    fileName: string;
    parsedReport: ParsedExcelReport;
    plan: PreparedMasterUploadPlan;
  } | null>(null);
  const [previewTab, setPreviewTab] = useState<'ready' | 'issues'>('ready');
  const [previewSearch, setPreviewSearch] = useState('');
  const [previewLimit, setPreviewLimit] = useState<20 | 100 | 'all'>(20);
  const [editingPreviewCode, setEditingPreviewCode] = useState<string | null>(null);
  const [editingPreviewBarcode, setEditingPreviewBarcode] = useState<string>('');

  // สถานะสำหรับแก้ไขรายการในตาราง Manual Master บน Supabase (Admin)
  const [editingMasterItem, setEditingMasterItem] = useState<MasterItem | null>(null);
  const [editMasterForm, setEditMasterForm] = useState({
    barcode: '',
    itemName: '',
    medicineType: '',
    unitName: '',
    packageUnit: '',
    standardPack: '',
    expiryDate: '',
    location: '',
  });
  const [savingMasterEdit, setSavingMasterEdit] = useState(false);
  const [editMasterError, setEditMasterError] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [searchField, setSearchField] = useState<'all' | 'barcode' | 'itemCode' | 'itemName' | 'location'>('all');
  const [medicineTypeFilter, setMedicineTypeFilter] = useState<string>('all');
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [displayLimit, setDisplayLimit] = useState<10 | 50 | 'all'>(10);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showSchemaMigrationSql, setShowSchemaMigrationSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [cloudSuccessMsg, setCloudSuccessMsg] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<{
    fileName: string;
    sheetName: string;
    sheetCount: number;
    totalExcelRows: number;
    successCount: number;
    emptyBarcodeCount: number;
    skippedRows: ImportIssueRow[];
    sharedBarcodes: ImportIssueRow[];
    mergedDuplicates: ImportIssueRow[];
  } | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<{
    tested: boolean;
    connected: boolean;
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // ปุ่มกดทดสอบการเชื่อมต่อ Database
  const handleTestConnection = async () => {
    setTestingConn(true);
    setErrorMsg(null);
    setCloudSuccessMsg(null);
    setImportSummary(null);
    setConnectionStatus(null);

    try {
      const res = await testSupabaseConnection();
      setConnectionStatus({
        tested: true,
        connected: res.connected,
        message: res.message,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setConnectionStatus({
        tested: true,
        connected: false,
        message: `เกิดข้อผิดพลาด: ${msg}`,
      });
    } finally {
      setTestingConn(false);
    }
  };

  // ขั้นตอนที่ 1: เมื่อเลือกไฟล์ Excel -> อ่านไฟล์และเปิดหน้าต่างพรีวิวให้ตรวจสอบก่อนนำเข้าจริง
  const handleSelectExcelForPreview = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!isSupabaseConfigured) {
      setErrorMsg('ยังไม่ได้ตั้งค่า VITE_SUPABASE_URL และ VITE_SUPABASE_ANON_KEY ในไฟล์ .env ไม่สามารถนำเข้าข้อมูลขึ้น Supabase ได้');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setParsingPreview(true);
    setErrorMsg(null);
    setShowSchemaMigrationSql(false);
    setCloudSuccessMsg(null);
    setImportSummary(null);

    try {
      const parsedReport = await parseExcelFileWithReport(file);
      if (parsedReport.items.length === 0) {
        throw new Error('ไม่พบข้อมูลรายการยาหรือเวชภัณฑ์ในไฟล์ Excel หรือตารางว่างเปล่า');
      }

      const plan = prepareMasterUploadPlan(parsedReport.items);
      if (plan.uniqueRecords.length === 0) {
        throw new Error('ไม่พบรหัสยา/เวชภัณฑ์ (Code) ที่ถูกต้องสำหรับนำเข้า');
      }

      setPreviewData({
        fileName: file.name,
        parsedReport,
        plan,
      });
      setPreviewTab('ready');
      setPreviewSearch('');
      setPreviewLimit(20);
      setEditingPreviewCode(null);
      setEditingPreviewBarcode('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(`ไม่สามารถอ่านไฟล์ Excel ได้: ${msg}`);
    } finally {
      setParsingPreview(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // ขั้นตอนที่ 2: ยืนยันจากหน้าต่างพรีวิว -> ส่งข้อมูลขึ้น Supabase Database จริง
  const handleConfirmUploadFromPreview = async () => {
    if (!previewData) return;

    const { fileName, parsedReport } = previewData;
    setUploadingToSupabase(true);
    setErrorMsg(null);
    setShowSchemaMigrationSql(false);
    setCloudSuccessMsg(null);
    setImportSummary(null);
    setCloudProgress(0);

    try {
      const uploadRes = await bulkUploadToSupabase(parsedReport.items, (percent) => {
        setCloudProgress(percent);
      });

      if (uploadRes.needsSchemaMigration) {
        setShowSchemaMigrationSql(true);
        setErrorMsg(uploadRes.errors.join(' '));
        setPreviewData(null);
        return;
      }

      setImportSummary({
        fileName,
        sheetName: parsedReport.sheetName,
        sheetCount: parsedReport.sheetCount,
        totalExcelRows: parsedReport.totalExcelRows,
        successCount: uploadRes.successCount,
        emptyBarcodeCount: parsedReport.emptyBarcodeCount,
        skippedRows: parsedReport.skippedRows,
        sharedBarcodes: uploadRes.sharedBarcodes,
        mergedDuplicates: uploadRes.mergedDuplicates,
      });

      if (uploadRes.errors.length > 0) {
        setErrorMsg(
          `อัปโหลดขึ้น Supabase สำเร็จ ${uploadRes.successCount.toLocaleString()} รายการ แต่มีข้อผิดพลาดบางส่วน: ${uploadRes.errors.join(', ')}`
        );
      } else {
        setCloudSuccessMsg(
          `นำเข้าไฟล์ "${fileName}" สำเร็จ ${uploadRes.successCount.toLocaleString()} รายการ (จากทั้งหมด ${parsedReport.totalExcelRows.toLocaleString()} แถวใน Sheet "${parsedReport.sheetName}")`
        );
      }

      setPreviewData(null);
      onRefreshFromSupabase();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(`เกิดข้อผิดพลาดในการนำเข้าขึ้น Supabase: ${msg}`);
      setPreviewData(null);
    } finally {
      setUploadingToSupabase(false);
    }
  };

  const previewAllIssues = useMemo<ImportIssueRow[]>(() => {
    if (!previewData) return [];
    return [
      ...previewData.plan.sharedBarcodes,
      ...previewData.plan.mergedDuplicates,
      ...previewData.parsedReport.skippedRows,
    ];
  }, [previewData]);

  const filteredPreviewRows = useMemo(() => {
    if (!previewData) return [];
    const q = previewSearch.trim().toLowerCase();
    if (!q) return previewData.plan.previewRows;
    return previewData.plan.previewRows.filter(
      ({ record }) =>
        record.item_code.toLowerCase().includes(q) ||
        (record.barcode || '').toLowerCase().includes(q) ||
        record.item_name.toLowerCase().includes(q) ||
        (record.medicine_type && record.medicine_type.toLowerCase().includes(q)) ||
        (record.unit_name && record.unit_name.toLowerCase().includes(q)) ||
        (record.location && record.location.toLowerCase().includes(q))
    );
  }, [previewData, previewSearch]);

  const visiblePreviewRows = useMemo(
    () => (previewLimit === 'all' ? filteredPreviewRows : filteredPreviewRows.slice(0, previewLimit)),
    [filteredPreviewRows, previewLimit]
  );

  // แก้ไขหรือปล่อยว่าง Barcode ของรายการในหน้าต่างพรีวิวก่อนนำเข้าจริง
  const handleUpdatePreviewBarcode = (targetItemCode: string, newBarcodeValue: string) => {
    if (!previewData) return;
    const cleanNew = newBarcodeValue.trim();
    const targetLower = targetItemCode.trim().toLowerCase();

    const updatedItems = previewData.parsedReport.items.map((item) =>
      item.itemCode.trim().toLowerCase() === targetLower
        ? { ...item, barcode: cleanNew }
        : item
    );

    const updatedPlan = prepareMasterUploadPlan(updatedItems);
    const updatedEmptyCount = updatedPlan.uniqueRecords.filter((r) => !r.barcode).length;

    setPreviewData({
      ...previewData,
      parsedReport: {
        ...previewData.parsedReport,
        items: updatedItems,
        emptyBarcodeCount: updatedEmptyCount,
      },
      plan: updatedPlan,
    });

    if (editingPreviewCode?.toLowerCase() === targetLower) {
      setEditingPreviewCode(null);
      setEditingPreviewBarcode('');
    }
  };

  // ล้าง Barcode ของทุกรายการที่ซ้ำกัน (ใช้บาร์โค้ดร่วมกัน) ให้เป็นค่าว่างทั้งหมดในคลิกเดียว
  const handleClearAllSharedBarcodes = () => {
    if (!previewData || previewData.plan.sharedBarcodes.length === 0) return;

    const sharedCodes = new Set(
      previewData.plan.sharedBarcodes.map((issue) => issue.itemCode.trim().toLowerCase())
    );

    const updatedItems = previewData.parsedReport.items.map((item) =>
      sharedCodes.has(item.itemCode.trim().toLowerCase())
        ? { ...item, barcode: '' }
        : item
    );

    const updatedPlan = prepareMasterUploadPlan(updatedItems);
    const updatedEmptyCount = updatedPlan.uniqueRecords.filter((r) => !r.barcode).length;

    setPreviewData({
      ...previewData,
      parsedReport: {
        ...previewData.parsedReport,
        items: updatedItems,
        emptyBarcodeCount: updatedEmptyCount,
      },
      plan: updatedPlan,
    });
    setEditingPreviewCode(null);
    setEditingPreviewBarcode('');
  };

  // เปิดหน้าต่างแก้ไขรายการในตาราง Manual Master (Supabase)
  const handleOpenEditMaster = (item: MasterItem) => {
    setEditingMasterItem(item);
    setEditMasterForm({
      barcode: item.barcode || '',
      itemName: item.itemName || '',
      medicineType: item.medicineType || '',
      unitName: item.unitName || '',
      packageUnit: item.packageUnit || '',
      standardPack: item.standardPack || '',
      expiryDate: item.expiryDate || '',
      location: item.location || '',
    });
    setEditMasterError(null);
  };

  const handleSaveEditMaster = async () => {
    if (!editingMasterItem) return;
    setSavingMasterEdit(true);
    setEditMasterError(null);
    try {
      await updateMasterItemInSupabase(editingMasterItem.id, {
        barcode: editMasterForm.barcode.trim() || null,
        itemName: editMasterForm.itemName,
        medicineType: editMasterForm.medicineType,
        unitName: editMasterForm.unitName,
        packageUnit: editMasterForm.packageUnit,
        standardPack: editMasterForm.standardPack,
        expiryDate: editMasterForm.expiryDate,
        location: editMasterForm.location,
      });
      setCloudSuccessMsg(
        `อัปเดตข้อมูลรหัส ${editingMasterItem.itemCode} เรียบร้อยแล้ว (${editMasterForm.barcode.trim() ? `Barcode: ${editMasterForm.barcode.trim()}` : 'Barcode: ปล่อยว่าง'})`
      );
      setImportSummary(null);
      setEditingMasterItem(null);
      onRefreshFromSupabase();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setEditMasterError(msg);
    } finally {
      setSavingMasterEdit(false);
    }
  };

  // ลบข้อมูลบน Supabase
  const handleClearCloudData = async () => {
    if (!isSupabaseConfigured) {
      setErrorMsg('ยังไม่ได้ตั้งค่า Supabase ในไฟล์ .env');
      return;
    }

    if (!window.confirm('คำเตือน: คุณต้องการลบข้อมูลยาและเวชภัณฑ์ในตาราง medicine_master บน Supabase ทั้งหมดหรือไม่?')) {
      return;
    }

    setErrorMsg(null);
    setCloudSuccessMsg(null);
    setImportSummary(null);
    try {
      await clearSupabaseMasterTable();
      setCloudSuccessMsg('ลบข้อมูลบนฐานข้อมูล Supabase เรียบร้อยแล้ว');
      onRefreshFromSupabase();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(msg);
    }
  };

  const medicineTypeOptions = useMemo(() => {
    const set = new Set<string>();
    masterItems.forEach((item) => {
      const val = (item.medicineType || '').trim();
      if (val) set.add(val);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [masterItems]);

  const unitOptions = useMemo(() => {
    const set = new Set<string>();
    masterItems.forEach((item) => {
      const val = (item.unitName || '').trim();
      if (val) set.add(val);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [masterItems]);

  const trimmedSearch = searchFilter.trim();
  const hasSearchQuery = trimmedSearch.length > 0;
  const locationOptions = useMemo(() => {
    const set = new Set<string>();
    masterItems.forEach((item) => {
      const val = (item.location || '').trim();
      if (val) set.add(val);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [masterItems]);

  const hasActiveFilter =
    hasSearchQuery ||
    medicineTypeFilter !== 'all' ||
    unitFilter !== 'all' ||
    locationFilter !== 'all';

  const handleResetFilters = () => {
    setSearchFilter('');
    setSearchField('all');
    setMedicineTypeFilter('all');
    setUnitFilter('all');
    setLocationFilter('all');
  };

  const filteredItems = useMemo(() => {
    const q = trimmedSearch.toLowerCase();

    return masterItems.filter((item) => {
      if (medicineTypeFilter !== 'all' && (item.medicineType || '').trim() !== medicineTypeFilter) {
        return false;
      }
      if (unitFilter !== 'all' && (item.unitName || '').trim() !== unitFilter) {
        return false;
      }
      if (locationFilter !== 'all' && (item.location || '').trim() !== locationFilter) {
        return false;
      }
      if (!q) return true;

      if (searchField === 'barcode') {
        return (item.barcode || '').toLowerCase().includes(q);
      }
      if (searchField === 'itemCode') {
        return item.itemCode.toLowerCase().includes(q);
      }
      if (searchField === 'itemName') {
        return item.itemName.toLowerCase().includes(q);
      }
      if (searchField === 'location') {
        return (item.location || '').toLowerCase().includes(q);
      }

      return (
        (item.barcode || '').toLowerCase().includes(q) ||
        item.itemCode.toLowerCase().includes(q) ||
        item.itemName.toLowerCase().includes(q) ||
        (item.medicineType && item.medicineType.toLowerCase().includes(q)) ||
        (item.unitName && item.unitName.toLowerCase().includes(q)) ||
        (item.location && item.location.toLowerCase().includes(q))
      );
    });
  }, [masterItems, trimmedSearch, searchField, medicineTypeFilter, unitFilter, locationFilter]);

  const visibleItems = useMemo(
    () => (displayLimit === 'all' ? filteredItems : filteredItems.slice(0, displayLimit)),
    [filteredItems, displayLimit]
  );

  return (
    <Box>
      {/* Header & Action Controls */}
      <Card
        elevation={0}
        sx={{
          borderRadius: 4,
          mb: 3,
          border: '1px solid rgba(226, 232, 240, 0.8)',
          background: 'linear-gradient(180deg, #ffffff 0%, #fbfcfe 100%)',
        }}
      >
        <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Stack
            sx={{
              flexDirection: { xs: 'column', md: 'row' },
              justifyContent: 'space-between',
              alignItems: { xs: 'flex-start', md: 'center' },
              gap: 2,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box
                sx={{
                  width: 52,
                  height: 52,
                  borderRadius: 3,
                  bgcolor: alpha('#0284c7', 0.1),
                  color: 'primary.main',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <MedicationRoundedIcon sx={{ fontSize: 32 }} />
              </Box>
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography variant="h5" sx={{ fontWeight: 800 }}>
                    Supabase Cloud Master Data
                  </Typography>
                  <Chip
                    label={isSupabaseConfigured ? 'Supabase Database Mode' : 'No .env Configuration'}
                    color={isSupabaseConfigured ? 'success' : 'default'}
                    size="small"
                    sx={{ fontWeight: 700 }}
                  />
                </Box>
                <Typography variant="body2" color="text.secondary">
                  อัปโหลดไฟล์ Excel เข้า Supabase Database โดยตรง (ไม่เก็บใน Local) เพื่อให้อุปกรณ์ iPad สแกนดึงข้อมูลจาก Cloud
                </Typography>
              </Box>
            </Box>

            {/* Action Buttons */}
            <Stack sx={{ flexDirection: 'row', gap: 1.5, flexWrap: 'wrap' }}>
              {isAdmin && (
                <input
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  onChange={handleSelectExcelForPreview}
                />
              )}

              {/* ปุ่มทดสอบการเชื่อมต่อ Database (Admin เท่านั้น) */}
              {isAdmin && (
                <Button
                  variant="outlined"
                  color="info"
                  startIcon={testingConn ? <CircularProgress size={18} color="inherit" /> : <NetworkCheckRoundedIcon />}
                  onClick={handleTestConnection}
                  disabled={testingConn || uploadingToSupabase}
                  sx={{
                    borderRadius: 2.5,
                    fontWeight: 700,
                    bgcolor: alpha('#0284c7', 0.04),
                  }}
                >
                  {testingConn ? 'กำลังทดสอบ...' : 'ทดสอบต่อ Database'}
                </Button>
              )}

              <Button
                variant="outlined"
                startIcon={<DownloadRoundedIcon />}
                onClick={exportTemplateExcel}
                sx={{ borderRadius: 2.5 }}
              >
                โหลด Template
              </Button>

              {/* ปุ่ม Export Master Data ปัจจุบันออกเป็น Excel */}
              <Button
                variant="outlined"
                color="success"
                startIcon={<DownloadRoundedIcon />}
                onClick={() => exportMasterDataToExcel(masterItems)}
                disabled={masterItems.length === 0}
                sx={{ borderRadius: 2.5, fontWeight: 700 }}
              >
                Export Master Data เป็น Excel
              </Button>

              {/* Import Excel พร้อมพรีวิวก่อนนำเข้า Supabase (Admin เท่านั้น) */}
              {isAdmin && (
                <Button
                  variant="contained"
                  color="primary"
                  startIcon={
                    parsingPreview || uploadingToSupabase ? (
                      <CircularProgress size={18} color="inherit" />
                    ) : (
                      <CloudUploadRoundedIcon />
                    )
                  }
                  onClick={() => fileInputRef.current?.click()}
                  disabled={parsingPreview || uploadingToSupabase || isLoading}
                  sx={{
                    borderRadius: 2.5,
                    px: 2.5,
                    fontWeight: 700,
                    background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
                  }}
                >
                  {parsingPreview
                    ? 'กำลังอ่านไฟล์ Excel...'
                    : uploadingToSupabase
                    ? `กำลัง Upload (${cloudProgress}%)`
                    : 'Import Excel เข้า Supabase'}
                </Button>
              )}

              {/* ปุ่ม Refresh จาก Supabase */}
              <Button
                variant="outlined"
                startIcon={isLoading ? <CircularProgress size={16} /> : <RefreshRoundedIcon />}
                onClick={onRefreshFromSupabase}
                disabled={isLoading || uploadingToSupabase}
                sx={{ borderRadius: 2.5 }}
              >
                รีเฟรชข้อมูล
              </Button>

              {isAdmin && masterItems.length > 0 && (
                <Button
                  variant="outlined"
                  color="error"
                  startIcon={<DeleteSweepRoundedIcon />}
                  onClick={handleClearCloudData}
                  disabled={uploadingToSupabase || isLoading}
                  sx={{ borderRadius: 2.5 }}
                >
                  ลบข้อมูลใน Supabase
                </Button>
              )}
            </Stack>
          </Stack>

          {/* Cloud Sync Progress Bar */}
          {uploadingToSupabase && (
            <Box sx={{ width: '100%', mt: 2 }}>
              <LinearProgress variant="determinate" value={cloudProgress} sx={{ height: 8, borderRadius: 4 }} />
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.5, textAlign: 'center' }}>
                กำลังส่งข้อมูล Excel ตรงขึ้นฐานข้อมูล Supabase... ({cloudProgress}%)
              </Typography>
            </Box>
          )}

          {/* Connection Test Status Alert */}
          {connectionStatus && (
            <Alert
              severity={connectionStatus.connected ? 'success' : 'error'}
              sx={{ mt: 2.5, borderRadius: 3, fontWeight: 600 }}
              icon={connectionStatus.connected ? <CheckCircleOutlineRoundedIcon /> : undefined}
            >
              {connectionStatus.message}
            </Alert>
          )}

          {/* Feedback Alerts */}
          {errorMsg && (
            <Alert severity="error" sx={{ mt: 2.5, borderRadius: 3 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {errorMsg}
              </Typography>
              {showSchemaMigrationSql && (
                <Box sx={{ mt: 1.5 }}>
                  <Box
                    component="pre"
                    sx={{
                      p: 1.5,
                      bgcolor: '#0f172a',
                      color: '#e2e8f0',
                      borderRadius: 2,
                      fontSize: '0.78rem',
                      overflowX: 'auto',
                      m: 0,
                    }}
                  >
                    {SUPABASE_BARCODE_NULLABLE_MIGRATION_SQL}
                  </Box>
                  <Button
                    size="small"
                    variant="contained"
                    color="primary"
                    onClick={() => {
                      navigator.clipboard?.writeText(SUPABASE_BARCODE_NULLABLE_MIGRATION_SQL);
                      setCopiedSql(true);
                      setTimeout(() => setCopiedSql(false), 2500);
                    }}
                    sx={{ mt: 1, borderRadius: 2, fontWeight: 700 }}
                  >
                    {copiedSql ? 'คัดลอก SQL แล้ว!' : 'คัดลอกคำสั่ง SQL เพื่อไปรันใน Supabase SQL Editor'}
                  </Button>
                </Box>
              )}
            </Alert>
          )}

          {cloudSuccessMsg && (
            <Alert
              icon={<CheckCircleOutlineRoundedIcon />}
              severity="success"
              sx={{ mt: 2.5, borderRadius: 3 }}
            >
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {cloudSuccessMsg}
              </Typography>

              {importSummary && (
                <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                  <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                    <Chip
                      size="small"
                      label={`อ่านจาก Excel: ${importSummary.totalExcelRows.toLocaleString()} แถว`}
                      sx={{ fontWeight: 700, bgcolor: '#ffffff' }}
                    />
                    <Chip
                      size="small"
                      color="success"
                      label={`อัปโหลดสำเร็จ: ${importSummary.successCount.toLocaleString()} รายการ`}
                      sx={{ fontWeight: 700 }}
                    />
                    {importSummary.emptyBarcodeCount > 0 && (
                      <Chip
                        size="small"
                        color="default"
                        variant="outlined"
                        label={`ไม่มีบาร์โค้ด (ปล่อยว่าง): ${importSummary.emptyBarcodeCount.toLocaleString()} รายการ`}
                        sx={{ fontWeight: 600, bgcolor: '#ffffff' }}
                      />
                    )}
                    {importSummary.sharedBarcodes.length > 0 && (
                      <Chip
                        size="small"
                        color="info"
                        variant="outlined"
                        label={`บาร์โค้ดใช้ร่วมกับ Code อื่น (นำเข้าครบ): ${importSummary.sharedBarcodes.length.toLocaleString()} รายการ`}
                        sx={{ fontWeight: 600, bgcolor: '#ffffff' }}
                      />
                    )}
                    {importSummary.mergedDuplicates.length > 0 && (
                      <Chip
                        size="small"
                        color="warning"
                        label={`รหัส Code ซ้ำในไฟล์ (ยุบรวม): ${importSummary.mergedDuplicates.length.toLocaleString()} แถว`}
                        sx={{ fontWeight: 700 }}
                      />
                    )}
                    {importSummary.skippedRows.length > 0 && (
                      <Chip
                        size="small"
                        color="error"
                        variant="outlined"
                        label={`ข้ามแถวที่ไม่มี Code: ${importSummary.skippedRows.length.toLocaleString()} แถว`}
                        sx={{ fontWeight: 600, bgcolor: '#ffffff' }}
                      />
                    )}
                  </Box>

                  {importSummary.sheetCount > 1 && (
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      หมายเหตุ: ไฟล์นี้มีทั้งหมด {importSummary.sheetCount} ชีต ระบบนำเข้าเฉพาะชีตแรก ("{importSummary.sheetName}")
                    </Typography>
                  )}

                  {importSummary.skippedRows.length +
                    importSummary.sharedBarcodes.length +
                    importSummary.mergedDuplicates.length >
                    0 && (
                    <Box sx={{ mt: 0.5 }}>
                      <Button
                        size="small"
                        variant="outlined"
                        color="warning"
                        startIcon={<DownloadRoundedIcon />}
                        onClick={() =>
                          exportImportIssuesToExcel(
                            [
                              ...importSummary.sharedBarcodes,
                              ...importSummary.mergedDuplicates,
                              ...importSummary.skippedRows,
                            ],
                            importSummary.fileName
                          )
                        }
                        sx={{ borderRadius: 2, fontWeight: 700, bgcolor: '#ffffff' }}
                      >
                        ดาวน์โหลดรายงานรายการที่ซ้ำ / ใช้บาร์โค้ดร่วม / ถูกข้าม (
                        {(
                          importSummary.sharedBarcodes.length +
                          importSummary.mergedDuplicates.length +
                          importSummary.skippedRows.length
                        ).toLocaleString()}{' '}
                        แถว)
                      </Button>
                    </Box>
                  )}
                </Box>
              )}
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Database Stats & Search Filter */}
      <Card
        elevation={0}
        sx={{
          borderRadius: 0,
          border: '1px solid rgba(226, 232, 240, 0.8)',
          bgcolor: '#ffffff',
          overflow: 'hidden',
        }}
      >
        <Box
          sx={{
            p: 2.5,
            borderBottom: '1px solid #f1f5f9',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          {/* Title & Count Row */}
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                รายการข้อมูลยาและเวชภัณฑ์ (Manual Master)
              </Typography>
              <Chip
                label={`แสดง ${visibleItems.length} จาก ${filteredItems.length} รายการ`}
                size="small"
                color="primary"
                sx={{ fontWeight: 700 }}
              />
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant={displayLimit === 10 ? 'contained' : 'outlined'}
                onClick={() => setDisplayLimit(10)}
                sx={{ borderRadius: 1.5, fontWeight: 700, minWidth: 0, px: 1.5 }}
              >
                10 รายการแรก
              </Button>
              <Button
                size="small"
                variant={displayLimit === 50 ? 'contained' : 'outlined'}
                onClick={() => setDisplayLimit(50)}
                sx={{ borderRadius: 1.5, fontWeight: 700, minWidth: 0, px: 1.5 }}
              >
                50 รายการแรก
              </Button>
              <Button
                size="small"
                variant={displayLimit === 'all' ? 'contained' : 'outlined'}
                onClick={() => setDisplayLimit('all')}
                sx={{ borderRadius: 1.5, fontWeight: 700, minWidth: 0, px: 1.5 }}
              >
                ทั้งหมด
              </Button>

              {hasActiveFilter && (
                <Button
                  size="small"
                  variant="outlined"
                  color="inherit"
                  startIcon={<FilterAltOffRoundedIcon />}
                  onClick={handleResetFilters}
                  sx={{ borderRadius: 1.5, borderColor: '#cbd5e1', color: '#475569', fontWeight: 700 }}
                >
                  ล้างตัวกรอง
                </Button>
              )}
            </Box>
          </Box>

          {/* Search & Filters Row */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, 1fr)',
                lg: '2fr 1fr 1.15fr 1fr 1.1fr',
              },
              gap: 1.5,
            }}
          >
            {/* ช่องค้นหาหลัก */}
            <TextField
              fullWidth
              size="small"
              placeholder={
                searchField === 'barcode'
                  ? 'ค้นหาเฉพาะ BARCODE...'
                  : searchField === 'itemCode'
                  ? 'ค้นหาเฉพาะ Code (รหัส)...'
                  : searchField === 'itemName'
                  ? 'ค้นหาเฉพาะชื่อยา / เวชภัณฑ์ (Name)...'
                  : searchField === 'location'
                  ? 'ค้นหาเฉพาะ Location / ชั้นวาง...'
                  : 'ค้นหาด้วย BARCODE, Code, ชื่อยา/เวชภัณฑ์, Location หรือประเภท...'
              }
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchRoundedIcon sx={{ color: 'text.secondary' }} />
                    </InputAdornment>
                  ),
                  sx: { borderRadius: 1.5, bgcolor: '#f8fafc' },
                },
              }}
            />

            {/* ฟิลเตอร์เลือกฟิลด์ที่ค้นหา */}
            <FormControl fullWidth size="small">
              <InputLabel>ค้นหาจาก</InputLabel>
              <Select
                value={searchField}
                label="ค้นหาจาก"
                onChange={(e) =>
                  setSearchField(e.target.value as 'all' | 'barcode' | 'itemCode' | 'itemName' | 'location')
                }
                sx={{ borderRadius: 1.5, bgcolor: '#f8fafc' }}
              >
                <MenuItem value="all">ทุกคอลัมน์</MenuItem>
                <MenuItem value="barcode">BARCODE</MenuItem>
                <MenuItem value="itemCode">Code (รหัส)</MenuItem>
                <MenuItem value="itemName">Name (ชื่อยา / เวชภัณฑ์)</MenuItem>
                <MenuItem value="location">Location (ที่จัดเก็บ)</MenuItem>
              </Select>
            </FormControl>

            {/* ฟิลเตอร์ประเภท (ยา / เวชภัณฑ์) — พิมพ์ค้นหาใน Dropdown ได้ */}
            <Autocomplete
              size="small"
              options={medicineTypeOptions}
              value={medicineTypeFilter === 'all' ? null : medicineTypeFilter}
              onChange={(_, newValue) => setMedicineTypeFilter(newValue || 'all')}
              noOptionsText="ไม่พบประเภทที่ค้นหา"
              clearOnEscape
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={`ประเภท (${medicineTypeOptions.length})`}
                  placeholder="พิมพ์ค้นหาประเภท..."
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: '#f8fafc' } }}
                />
              )}
            />

            {/* ฟิลเตอร์หน่วยนับ (Unit Name) — พิมพ์ค้นหาใน Dropdown ได้ */}
            <Autocomplete
              size="small"
              options={unitOptions}
              value={unitFilter === 'all' ? null : unitFilter}
              onChange={(_, newValue) => setUnitFilter(newValue || 'all')}
              noOptionsText="ไม่พบหน่วยนับที่ค้นหา"
              clearOnEscape
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={`หน่วยนับ (${unitOptions.length})`}
                  placeholder="พิมพ์ค้นหาหน่วยนับ..."
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: '#f8fafc' } }}
                />
              )}
            />

            {/* ฟิลเตอร์ Location (สถานที่จัดเก็บ / ชั้นวาง) */}
            <Autocomplete
              size="small"
              options={locationOptions}
              value={locationFilter === 'all' ? null : locationFilter}
              onChange={(_, newValue) => setLocationFilter(newValue || 'all')}
              noOptionsText="ไม่พบ Location ที่ค้นหา"
              clearOnEscape
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={`Location (${locationOptions.length})`}
                  placeholder="พิมพ์ค้นหา Location..."
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: '#f8fafc' } }}
                />
              )}
            />
          </Box>
        </Box>

        {/* Master Items Table — Default แสดง 10 รายการแรก และสลับเป็น 50 หรือทั้งหมดได้ */}
        {isLoading ? (
          <Box sx={{ py: 6, textAlign: 'center' }}>
            <CircularProgress size={30} />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              กำลังดึงข้อมูลจาก Supabase Database...
            </Typography>
          </Box>
        ) : (
          <TableContainer sx={{ maxHeight: 520, borderRadius: 0 }}>
            <Table stickyHeader>
              <TableHead sx={{ bgcolor: '#f8fafc' }}>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>TYPE (ประเภท)</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Code (รหัส)</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>BARCODE (รหัสสแกน)</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Name (ชื่อยา / เวชภัณฑ์)</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Location (ที่จัดเก็บ)</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Package / Standard</TableCell>
                  <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Unit (หน่วย)</TableCell>
                  {isAdmin && (
                    <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>
                      แก้ไข
                    </TableCell>
                  )}
                </TableRow>
              </TableHead>
              <TableBody>
                {visibleItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={isAdmin ? 8 : 7} align="center" sx={{ py: 6 }}>
                      <Typography variant="body1" color="text.secondary">
                        {masterItems.length === 0
                          ? isAdmin
                            ? 'ยังไม่มีข้อมูลใน Supabase — กรุณากด "Import Excel เข้า Supabase" เพื่อนำเข้าไฟล์ยาและเวชภัณฑ์'
                            : 'ยังไม่มีข้อมูลในฐานข้อมูล Supabase'
                          : 'ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา / ตัวกรองที่เลือก'}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  visibleItems.map((row) => (
                    <TableRow key={row.id} hover>
                      <TableCell>
                        <Chip
                          label={row.medicineType || 'ทั่วไป'}
                          size="small"
                          sx={{
                            fontWeight: 700,
                            bgcolor: alpha('#0284c7', 0.1),
                            color: '#0284c7',
                            borderRadius: 2,
                          }}
                        />
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, color: '#334155', fontFamily: 'monospace' }}>
                        {row.itemCode}
                      </TableCell>
                      <TableCell sx={{ fontWeight: 800, color: row.barcode ? 'primary.main' : '#94a3b8', fontFamily: 'monospace', fontSize: '0.95rem' }}>
                        {row.barcode || '-'}
                      </TableCell>
                      <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>
                        {row.itemName}
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        {row.location ? (
                          <Chip
                            label={row.location}
                            size="small"
                            sx={{
                              fontWeight: 700,
                              bgcolor: alpha('#0d9488', 0.1),
                              color: '#0f766e',
                              borderRadius: 1.5,
                            }}
                          />
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            -
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ color: '#475569', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                        {row.standardPack || row.packageUnit ? (
                          <Box>
                            {row.standardPack && (
                              <Typography variant="body2" sx={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a' }}>
                                {row.standardPack}
                              </Typography>
                            )}
                            {row.packageUnit && (
                              <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
                                Package: {row.packageUnit}
                              </Typography>
                            )}
                          </Box>
                        ) : (
                          '-'
                        )}
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={row.unitName || '-'}
                          size="small"
                          variant="outlined"
                          sx={{ borderColor: '#cbd5e1', fontWeight: 600 }}
                        />
                      </TableCell>
                      {isAdmin && (
                        <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                          <Tooltip title="แก้ไข Barcode / ข้อมูลรายการนี้">
                            <IconButton
                              size="small"
                              color="primary"
                              onClick={() => handleOpenEditMaster(row)}
                              sx={{ bgcolor: alpha('#0284c7', 0.08) }}
                            >
                              <EditRoundedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      )}
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Card>

      {/* Dialog พรีวิวข้อมูลก่อนยืนยันนำเข้าขึ้น Supabase */}
      <Dialog
        open={Boolean(previewData)}
        onClose={() => {
          if (!uploadingToSupabase) setPreviewData(null);
        }}
        maxWidth="lg"
        fullWidth
        scroll="paper"
        slotProps={{
          paper: {
            sx: { borderRadius: 3, maxHeight: '92vh' },
          },
        }}
      >
        {previewData && (
          <>
            <DialogTitle
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 2,
                borderBottom: '1px solid #e2e8f0',
                pb: 1.5,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                <Box
                  sx={{
                    width: 42,
                    height: 42,
                    borderRadius: 2.5,
                    bgcolor: alpha('#0284c7', 0.1),
                    color: 'primary.main',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <PreviewRoundedIcon />
                </Box>
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 800, lineHeight: 1.2 }}>
                    พรีวิวข้อมูลก่อนนำเข้า Supabase (Manual Master)
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    ไฟล์: <strong>{previewData.fileName}</strong> • ชีต: <strong>{previewData.parsedReport.sheetName}</strong>
                  </Typography>
                </Box>
              </Box>
              <IconButton
                onClick={() => setPreviewData(null)}
                disabled={uploadingToSupabase}
                size="small"
                aria-label="ปิดหน้าต่างพรีวิว"
              >
                <CloseRoundedIcon />
              </IconButton>
            </DialogTitle>

            <DialogContent sx={{ pt: 2, pb: 2 }}>
              {/* แจ้งเตือนหากมีหลายชีต */}
              {previewData.parsedReport.sheetCount > 1 && (
                <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
                  ไฟล์นี้มีทั้งหมด {previewData.parsedReport.sheetCount} ชีต ระบบจะนำเข้าเฉพาะชีตแรก ("{previewData.parsedReport.sheetName}")
                </Alert>
              )}

              {/* สรุปจำนวนตัวเลขก่อนนำเข้า */}
              <Box
                sx={{
                  p: 1.75,
                  mb: 2,
                  bgcolor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 2,
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 1,
                  alignItems: 'center',
                }}
              >
                <Chip
                  label={`อ่านจาก Excel: ${previewData.parsedReport.totalExcelRows.toLocaleString()} แถว`}
                  sx={{ fontWeight: 700, bgcolor: '#ffffff', border: '1px solid #cbd5e1' }}
                />
                <Chip
                  color="success"
                  label={`พร้อมนำเข้า Supabase: ${previewData.plan.uniqueRecords.length.toLocaleString()} รายการ`}
                  sx={{ fontWeight: 800 }}
                />
                {previewData.parsedReport.emptyBarcodeCount > 0 && (
                  <Chip
                    color="default"
                    variant="outlined"
                    label={`ไม่มีบาร์โค้ด (ปล่อยว่าง): ${previewData.parsedReport.emptyBarcodeCount.toLocaleString()} รายการ`}
                    sx={{ fontWeight: 600, bgcolor: '#ffffff' }}
                  />
                )}
                {previewData.plan.sharedBarcodes.length > 0 && (
                  <Chip
                    color="info"
                    variant="outlined"
                    label={`บาร์โค้ดใช้ร่วมกับ Code อื่น (นำเข้าครบ): ${previewData.plan.sharedBarcodes.length.toLocaleString()} รายการ`}
                    sx={{ fontWeight: 700, bgcolor: '#ffffff' }}
                  />
                )}
                {previewData.plan.mergedDuplicates.length > 0 && (
                  <Chip
                    color="warning"
                    label={`รหัส Code ซ้ำในไฟล์ (ยุบรวม): ${previewData.plan.mergedDuplicates.length.toLocaleString()} แถว`}
                    sx={{ fontWeight: 700 }}
                  />
                )}
                {previewData.parsedReport.skippedRows.length > 0 && (
                  <Chip
                    color="error"
                    variant="outlined"
                    label={`ข้ามแถวที่ไม่มี Code: ${previewData.parsedReport.skippedRows.length.toLocaleString()} แถว`}
                    sx={{ fontWeight: 700, bgcolor: '#ffffff' }}
                  />
                )}
              </Box>

              {/* แถบสลับดูรายการพร้อมนำเข้า vs รายการที่ซ้ำ/ปรับแก้/ถูกข้าม */}
              <Box
                sx={{
                  borderBottom: '1px solid #e2e8f0',
                  mb: 2,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 1,
                }}
              >
                <Tabs
                  value={previewTab}
                  onChange={(_, val: 'ready' | 'issues') => setPreviewTab(val)}
                  sx={{ minHeight: 42 }}
                >
                  <Tab
                    value="ready"
                    label={`รายการที่จะนำเข้า (${previewData.plan.previewRows.length.toLocaleString()})`}
                    sx={{ fontWeight: 700, textTransform: 'none', minHeight: 42 }}
                  />
                  <Tab
                    value="issues"
                    icon={previewAllIssues.length > 0 ? <WarningAmberRoundedIcon fontSize="small" color="warning" /> : undefined}
                    iconPosition="start"
                    label={`บาร์โค้ดใช้ร่วม / Code ซ้ำ / ถูกข้าม (${previewAllIssues.length.toLocaleString()})`}
                    sx={{ fontWeight: 700, textTransform: 'none', minHeight: 42 }}
                  />
                </Tabs>

                {previewAllIssues.length > 0 && (
                  <Button
                    size="small"
                    variant="outlined"
                    color="warning"
                    startIcon={<DownloadRoundedIcon />}
                    onClick={() => exportImportIssuesToExcel(previewAllIssues, previewData.fileName)}
                    sx={{ borderRadius: 2, fontWeight: 700, mb: 0.75 }}
                  >
                    ดาวน์โหลดรายงานรายการซ้ำ/ข้าม (Excel)
                  </Button>
                )}
              </Box>

              {previewTab === 'ready' ? (
                <Box>
                  {/* ค้นหาและตัวเลือกจำนวนแถวพรีวิว */}
                  <Box
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 1.5,
                      mb: 1.5,
                    }}
                  >
                    <TextField
                      size="small"
                      placeholder="ค้นหาตัวอย่างด้วย Code, Barcode, ชื่อยา/เวชภัณฑ์ หรือประเภท..."
                      value={previewSearch}
                      onChange={(e) => setPreviewSearch(e.target.value)}
                      sx={{ flexGrow: 1, minWidth: { xs: '100%', sm: 280 } }}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <SearchRoundedIcon fontSize="small" color="action" />
                            </InputAdornment>
                          ),
                        },
                      }}
                    />

                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b' }}>
                        แสดงพรีวิว:
                      </Typography>
                      {([20, 100, 'all'] as const).map((limitOption) => (
                        <Button
                          key={String(limitOption)}
                          size="small"
                          variant={previewLimit === limitOption ? 'contained' : 'outlined'}
                          onClick={() => setPreviewLimit(limitOption)}
                          sx={{ borderRadius: 2, minWidth: 0, px: 1.25, py: 0.35, fontWeight: 700, fontSize: '0.75rem' }}
                        >
                          {limitOption === 'all' ? 'ทั้งหมด' : `${limitOption} รายการแรก`}
                        </Button>
                      ))}
                    </Box>
                  </Box>

                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mb: 1 }}>
                    กำลังแสดง {visiblePreviewRows.length.toLocaleString()} จาก {filteredPreviewRows.length.toLocaleString()} รายการที่จะถูกนำเข้า
                  </Typography>

                  <TableContainer
                    sx={{
                      maxHeight: 380,
                      border: '1px solid #e2e8f0',
                      borderRadius: 0,
                    }}
                  >
                    <Table stickyHeader size="small">
                      <TableHead>
                        <TableRow sx={{ '& th': { bgcolor: '#f8fafc', fontWeight: 800, color: '#475569', whiteSpace: 'nowrap' } }}>
                          <TableCell>แถว Excel</TableCell>
                          <TableCell>Code (รหัส)</TableCell>
                          <TableCell>BARCODE</TableCell>
                          <TableCell>Name (ชื่อยา / เวชภัณฑ์)</TableCell>
                          <TableCell>Package / Standard</TableCell>
                          <TableCell>Unit</TableCell>
                          <TableCell>MEDICINE TYPE</TableCell>
                          <TableCell>Location</TableCell>
                          <TableCell>Exp</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {visiblePreviewRows.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={9} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                              ไม่พบรายการที่ตรงกับคำค้นหา "{previewSearch}"
                            </TableCell>
                          </TableRow>
                        ) : (
                          visiblePreviewRows.map(({ excelRow, record, barcodeNote }) => (
                            <TableRow key={`${record.item_code}-${excelRow}`} hover>
                              <TableCell sx={{ color: '#64748b', fontSize: '0.78rem', fontFamily: 'monospace' }}>
                                #{excelRow || '-'}
                              </TableCell>
                              <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                                {record.item_code}
                              </TableCell>
                              <TableCell sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                                {editingPreviewCode?.toLowerCase() === record.item_code.toLowerCase() ? (
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                    <TextField
                                      size="small"
                                      autoFocus
                                      placeholder="ปล่อยว่างได้"
                                      value={editingPreviewBarcode}
                                      onChange={(e) => setEditingPreviewBarcode(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          handleUpdatePreviewBarcode(record.item_code, editingPreviewBarcode);
                                        } else if (e.key === 'Escape') {
                                          setEditingPreviewCode(null);
                                        }
                                      }}
                                      sx={{
                                        width: 175,
                                        '& input': { py: 0.5, fontSize: '0.82rem', fontFamily: 'monospace' },
                                      }}
                                    />
                                    <Tooltip title="บันทึก Barcode นี้">
                                      <IconButton
                                        size="small"
                                        color="success"
                                        onClick={() => handleUpdatePreviewBarcode(record.item_code, editingPreviewBarcode)}
                                      >
                                        <CheckRoundedIcon fontSize="small" />
                                      </IconButton>
                                    </Tooltip>
                                    <Tooltip title="ยกเลิก">
                                      <IconButton size="small" onClick={() => setEditingPreviewCode(null)}>
                                        <CloseRoundedIcon fontSize="small" />
                                      </IconButton>
                                    </Tooltip>
                                  </Box>
                                ) : (
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                    {record.barcode ? (
                                      <>
                                        <Typography
                                          component="span"
                                          sx={{ fontWeight: 800, color: 'primary.main', fontSize: '0.84rem', fontFamily: 'monospace' }}
                                        >
                                          {record.barcode}
                                        </Typography>
                                        {barcodeNote === 'shared_barcode' && (
                                          <Chip
                                            label="ใช้บาร์โค้ดร่วม"
                                            size="small"
                                            sx={{ height: 18, fontSize: '0.66rem', bgcolor: alpha('#0284c7', 0.1), color: '#0369a1', fontWeight: 700 }}
                                          />
                                        )}
                                      </>
                                    ) : (
                                      <Typography component="span" sx={{ color: '#94a3b8', fontSize: '0.84rem' }}>
                                        -
                                      </Typography>
                                    )}
                                    <Tooltip title="แก้ไข Barcode">
                                      <IconButton
                                        size="small"
                                        onClick={() => {
                                          setEditingPreviewCode(record.item_code);
                                          setEditingPreviewBarcode(record.barcode || '');
                                        }}
                                        sx={{ ml: 0.25, color: '#64748b' }}
                                      >
                                        <EditRoundedIcon sx={{ fontSize: 15 }} />
                                      </IconButton>
                                    </Tooltip>
                                    {record.barcode && (
                                      <Tooltip title="ล้าง Barcode (ปล่อยว่าง)">
                                        <IconButton
                                          size="small"
                                          color="warning"
                                          onClick={() => handleUpdatePreviewBarcode(record.item_code, '')}
                                        >
                                          <ClearRoundedIcon sx={{ fontSize: 15 }} />
                                        </IconButton>
                                      </Tooltip>
                                    )}
                                  </Box>
                                )}
                              </TableCell>
                              <TableCell sx={{ fontWeight: 600, minWidth: 220 }}>{record.item_name}</TableCell>
                              <TableCell sx={{ fontSize: '0.78rem', color: '#475569', whiteSpace: 'nowrap' }}>
                                {record.standard_pack || record.package_unit ? (
                                  <>
                                    {record.standard_pack && <div>{record.standard_pack}</div>}
                                    {record.package_unit && (
                                      <Typography variant="caption" sx={{ color: '#64748b' }}>
                                        Pack: {record.package_unit}
                                      </Typography>
                                    )}
                                  </>
                                ) : (
                                  '-'
                                )}
                              </TableCell>
                              <TableCell sx={{ whiteSpace: 'nowrap' }}>{record.unit_name || '-'}</TableCell>
                              <TableCell sx={{ whiteSpace: 'nowrap' }}>{record.medicine_type || '-'}</TableCell>
                              <TableCell sx={{ whiteSpace: 'nowrap', color: '#0f766e', fontWeight: record.location ? 700 : 400 }}>
                                {record.location || '-'}
                              </TableCell>
                              <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.78rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                                {record.expiry_date || '-'}
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Box>
              ) : (
                <Box>
                  {previewAllIssues.length === 0 ? (
                    <Alert severity="success" sx={{ borderRadius: 2 }}>
                      ไม่พบแถวซ้ำหรือแถวว่างที่ถูกข้าม ข้อมูลทั้งหมดสมบูรณ์พร้อมนำเข้าครับ
                    </Alert>
                  ) : (
                    <>
                      {previewData.plan.sharedBarcodes.length > 0 && (
                        <Box
                          sx={{
                            mb: 1.5,
                            p: 1.5,
                            bgcolor: '#fffbeb',
                            border: '1px solid #fde68a',
                            borderRadius: 2,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 1,
                          }}
                        >
                          <Typography variant="body2" sx={{ color: '#92400e', fontWeight: 600 }}>
                            พบรายการที่ใช้บาร์โค้ดซ้ำกัน {previewData.plan.sharedBarcodes.length.toLocaleString()} รายการ — คุณสามารถกด <strong>"ปล่อยว่าง"</strong> หรือ <strong>"แก้ไข"</strong> รายตัว หรือล้างบาร์โค้ดที่ซ้ำทั้งหมดให้ว่างไว้ก่อนได้
                          </Typography>
                          <Button
                            size="small"
                            variant="contained"
                            color="warning"
                            startIcon={<BackspaceOutlinedIcon />}
                            onClick={handleClearAllSharedBarcodes}
                            sx={{ borderRadius: 2, fontWeight: 700, whiteSpace: 'nowrap' }}
                          >
                            ล้างบาร์โค้ดที่ซ้ำทั้งหมดให้ว่าง ({previewData.plan.sharedBarcodes.length})
                          </Button>
                        </Box>
                      )}

                      <TableContainer
                        sx={{
                          maxHeight: 400,
                          border: '1px solid #e2e8f0',
                          borderRadius: 0,
                        }}
                      >
                        <Table stickyHeader size="small">
                          <TableHead>
                            <TableRow sx={{ '& th': { bgcolor: '#fffbeb', fontWeight: 800, color: '#92400e', whiteSpace: 'nowrap' } }}>
                              <TableCell>แถว Excel</TableCell>
                              <TableCell>ประเภทเหตุการณ์</TableCell>
                              <TableCell>Code</TableCell>
                              <TableCell>Barcode เดิม</TableCell>
                              <TableCell>Barcode ที่บันทึก</TableCell>
                              <TableCell>ชื่อยา / เวชภัณฑ์</TableCell>
                              <TableCell>สาเหตุ / รายละเอียด</TableCell>
                              <TableCell align="center">จัดการ Barcode</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {previewAllIssues.map((issue, idx) => {
                              const isEditingThis =
                                Boolean(issue.itemCode) &&
                                editingPreviewCode?.toLowerCase() === issue.itemCode.toLowerCase();

                              return (
                                <TableRow key={`${issue.category}-${issue.excelRow}-${idx}`} hover>
                                  <TableCell sx={{ fontFamily: 'monospace', color: '#64748b' }}>
                                    #{issue.excelRow || '-'}
                                  </TableCell>
                                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                    <Chip
                                      size="small"
                                      color={
                                        issue.category === 'SKIPPED_BLANK'
                                          ? 'error'
                                          : issue.category === 'SHARED_BARCODE'
                                          ? 'info'
                                          : 'warning'
                                      }
                                      label={
                                        issue.category === 'SKIPPED_BLANK'
                                          ? 'ข้าม (ไม่มี Code)'
                                          : issue.category === 'SHARED_BARCODE'
                                          ? 'ใช้บาร์โค้ดร่วมกัน'
                                          : 'Code ซ้ำ (ยุบรวม)'
                                      }
                                      sx={{ fontWeight: 700, fontSize: '0.72rem' }}
                                    />
                                  </TableCell>
                                  <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                                    {issue.itemCode || '-'}
                                  </TableCell>
                                  <TableCell sx={{ fontFamily: 'monospace', color: '#64748b' }}>
                                    {issue.originalBarcode || '-'}
                                  </TableCell>
                                  <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: 'primary.main', whiteSpace: 'nowrap' }}>
                                    {isEditingThis ? (
                                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                        <TextField
                                          size="small"
                                          autoFocus
                                          placeholder="ปล่อยว่างได้"
                                          value={editingPreviewBarcode}
                                          onChange={(e) => setEditingPreviewBarcode(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              handleUpdatePreviewBarcode(issue.itemCode, editingPreviewBarcode);
                                            } else if (e.key === 'Escape') {
                                              setEditingPreviewCode(null);
                                            }
                                          }}
                                          sx={{
                                            width: 165,
                                            '& input': { py: 0.5, fontSize: '0.82rem', fontFamily: 'monospace' },
                                          }}
                                        />
                                        <Tooltip title="บันทึก">
                                          <IconButton
                                            size="small"
                                            color="success"
                                            onClick={() => handleUpdatePreviewBarcode(issue.itemCode, editingPreviewBarcode)}
                                          >
                                            <CheckRoundedIcon fontSize="small" />
                                          </IconButton>
                                        </Tooltip>
                                        <Tooltip title="ยกเลิก">
                                          <IconButton size="small" onClick={() => setEditingPreviewCode(null)}>
                                            <CloseRoundedIcon fontSize="small" />
                                          </IconButton>
                                        </Tooltip>
                                      </Box>
                                    ) : (
                                      issue.assignedBarcode || '-'
                                    )}
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 600, minWidth: 180 }}>{issue.itemName}</TableCell>
                                  <TableCell sx={{ fontSize: '0.8rem', color: '#475569', minWidth: 220 }}>
                                    {issue.reason}
                                  </TableCell>
                                  <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                                    {issue.category === 'SHARED_BARCODE' && issue.itemCode ? (
                                      <Box sx={{ display: 'flex', gap: 0.75, justifyContent: 'center' }}>
                                        <Button
                                          size="small"
                                          variant="outlined"
                                          color="warning"
                                          startIcon={<ClearRoundedIcon sx={{ fontSize: 15 }} />}
                                          onClick={() => handleUpdatePreviewBarcode(issue.itemCode, '')}
                                          sx={{ borderRadius: 1.5, py: 0.25, px: 1, fontSize: '0.73rem', fontWeight: 700 }}
                                        >
                                          ปล่อยว่าง
                                        </Button>
                                        <Button
                                          size="small"
                                          variant="outlined"
                                          color="primary"
                                          startIcon={<EditRoundedIcon sx={{ fontSize: 14 }} />}
                                          onClick={() => {
                                            setEditingPreviewCode(issue.itemCode);
                                            setEditingPreviewBarcode(issue.assignedBarcode || '');
                                          }}
                                          sx={{ borderRadius: 1.5, py: 0.25, px: 1, fontSize: '0.73rem', fontWeight: 700 }}
                                        >
                                          แก้ไข
                                        </Button>
                                      </Box>
                                    ) : (
                                      '-'
                                    )}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    </>
                  )}
                </Box>
              )}

              {/* แถบ Progress ระหว่างกดอัปโหลดจริง */}
              {uploadingToSupabase && (
                <Box sx={{ mt: 2 }}>
                  <LinearProgress variant="determinate" value={cloudProgress} sx={{ height: 8, borderRadius: 4 }} />
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.5, textAlign: 'center', fontWeight: 600 }}>
                    กำลังนำเข้าข้อมูล {previewData.plan.uniqueRecords.length.toLocaleString()} รายการขึ้น Supabase... ({cloudProgress}%)
                  </Typography>
                </Box>
              )}
            </DialogContent>

            <DialogActions
              sx={{
                px: 3,
                py: 2,
                borderTop: '1px solid #e2e8f0',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 1,
              }}
            >
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                * ระบบจะจับคู่และอัปเดตตามรหัส Code (Upsert) โดยเก็บช่อง Barcode ตามจริง (ถ้าไม่มีจะปล่อยว่าง)
              </Typography>
              <Box sx={{ display: 'flex', gap: 1.5 }}>
                <Button
                  variant="outlined"
                  onClick={() => setPreviewData(null)}
                  disabled={uploadingToSupabase}
                  sx={{ borderRadius: 2.5, fontWeight: 700 }}
                >
                  ยกเลิก
                </Button>
                <Button
                  variant="contained"
                  color="primary"
                  startIcon={
                    uploadingToSupabase ? <CircularProgress size={18} color="inherit" /> : <CloudUploadRoundedIcon />
                  }
                  onClick={handleConfirmUploadFromPreview}
                  disabled={uploadingToSupabase}
                  sx={{
                    borderRadius: 2.5,
                    px: 3,
                    fontWeight: 800,
                    background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
                  }}
                >
                  {uploadingToSupabase
                    ? `กำลังนำเข้า (${cloudProgress}%)`
                    : `ยืนยันนำเข้า ${previewData.plan.uniqueRecords.length.toLocaleString()} รายการขึ้น Supabase`}
                </Button>
              </Box>
            </DialogActions>
          </>
        )}
      </Dialog>

      {/* Dialog แก้ไขข้อมูลยา/เวชภัณฑ์รายตัวใน Supabase (Admin) */}
      <Dialog
        open={Boolean(editingMasterItem)}
        onClose={() => {
          if (!savingMasterEdit) setEditingMasterItem(null);
        }}
        maxWidth="sm"
        fullWidth
        slotProps={{
          paper: { sx: { borderRadius: 3 } },
        }}
      >
        {editingMasterItem && (
          <>
            <DialogTitle
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1px solid #e2e8f0',
                pb: 1.5,
              }}
            >
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 800 }}>
                  แก้ไขข้อมูลยา / เวชภัณฑ์
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary', fontFamily: 'monospace' }}>
                  Code: {editingMasterItem.itemCode}
                </Typography>
              </Box>
              <IconButton
                size="small"
                onClick={() => setEditingMasterItem(null)}
                disabled={savingMasterEdit}
              >
                <CloseRoundedIcon />
              </IconButton>
            </DialogTitle>

            <DialogContent sx={{ pt: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
              {editMasterError && (
                <Alert severity="error" sx={{ borderRadius: 2 }}>
                  {editMasterError}
                </Alert>
              )}

              <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                <TextField
                  fullWidth
                  size="small"
                  label="BARCODE (ปล่อยว่างได้ถ้ายังไม่มีบาร์โค้ด)"
                  placeholder="ระบุบาร์โค้ด หรือปล่อยว่าง..."
                  value={editMasterForm.barcode}
                  onChange={(e) => setEditMasterForm((prev) => ({ ...prev, barcode: e.target.value }))}
                  sx={{ '& input': { fontFamily: 'monospace', fontWeight: 700 } }}
                />
                <Button
                  variant="outlined"
                  color="warning"
                  onClick={() => setEditMasterForm((prev) => ({ ...prev, barcode: '' }))}
                  disabled={!editMasterForm.barcode || savingMasterEdit}
                  sx={{ borderRadius: 2, fontWeight: 700, whiteSpace: 'nowrap', height: 40 }}
                >
                  ปล่อยว่าง
                </Button>
              </Box>

              <TextField
                fullWidth
                size="small"
                label="Name (ชื่อยา / เวชภัณฑ์)"
                value={editMasterForm.itemName}
                onChange={(e) => setEditMasterForm((prev) => ({ ...prev, itemName: e.target.value }))}
              />

              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="MEDICINE TYPE (ประเภท)"
                  value={editMasterForm.medicineType}
                  onChange={(e) => setEditMasterForm((prev) => ({ ...prev, medicineType: e.target.value }))}
                />
                <TextField
                  fullWidth
                  size="small"
                  label="Unit (หน่วยนับ)"
                  value={editMasterForm.unitName}
                  onChange={(e) => setEditMasterForm((prev) => ({ ...prev, unitName: e.target.value }))}
                />
                <TextField
                  fullWidth
                  size="small"
                  label="Package"
                  value={editMasterForm.packageUnit}
                  onChange={(e) => setEditMasterForm((prev) => ({ ...prev, packageUnit: e.target.value }))}
                />
                <TextField
                  fullWidth
                  size="small"
                  label="Standard (ขนาดบรรจุ)"
                  value={editMasterForm.standardPack}
                  onChange={(e) => setEditMasterForm((prev) => ({ ...prev, standardPack: e.target.value }))}
                />
              </Box>

              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Location (สถานที่จัดเก็บ / ชั้นวาง)"
                  value={editMasterForm.location}
                  onChange={(e) => setEditMasterForm((prev) => ({ ...prev, location: e.target.value }))}
                />
                <TextField
                  fullWidth
                  size="small"
                  label="Exp (วันหมดอายุ)"
                  value={editMasterForm.expiryDate}
                  onChange={(e) => setEditMasterForm((prev) => ({ ...prev, expiryDate: e.target.value }))}
                />
              </Box>
            </DialogContent>

            <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #e2e8f0' }}>
              <Button
                variant="outlined"
                onClick={() => setEditingMasterItem(null)}
                disabled={savingMasterEdit}
                sx={{ borderRadius: 2, fontWeight: 700 }}
              >
                ยกเลิก
              </Button>
              <Button
                variant="contained"
                onClick={handleSaveEditMaster}
                disabled={savingMasterEdit}
                startIcon={savingMasterEdit ? <CircularProgress size={16} color="inherit" /> : <CheckRoundedIcon />}
                sx={{ borderRadius: 2, fontWeight: 800 }}
              >
                {savingMasterEdit ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Box>
  );
};
