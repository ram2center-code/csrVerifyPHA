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
  Grid,
  Paper,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Checkbox,
  FormControlLabel,
  LinearProgress,
  Autocomplete,
} from '@mui/material';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import TrendingDownRoundedIcon from '@mui/icons-material/TrendingDownRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import CompareArrowsRoundedIcon from '@mui/icons-material/CompareArrowsRounded';
import FilterAltOffRoundedIcon from '@mui/icons-material/FilterAltOffRounded';

import type { MasterItem } from '../types';
import {
  readExcelRawRows,
  detectMainStockColumns,
  buildSystemStockItemsFromMapping,
  exportSystemStockTemplateExcel,
  exportReconciliationReportToExcel,
  exportUnmatchedSystemCodesToExcel,
} from '../utils/excelParser';
import { updateSystemStockInSupabase } from '../lib/supabaseService';

interface StockReconciliationViewProps {
  masterItems: MasterItem[];
  onRefreshData: () => void;
  isLoading: boolean;
}

export const StockReconciliationView: React.FC<StockReconciliationViewProps> = ({
  masterItems,
  onRefreshData,
  isLoading,
}) => {
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [searchFilter, setSearchFilter] = useState('');
  const [searchField, setSearchField] = useState<'all' | 'itemCode' | 'barcode' | 'itemName' | 'location' | 'verifier'>('all');
  const [statusFilter, setStatusFilter] = useState<
    | 'all'
    | 'counted'
    | 'match'
    | 'diff'
    | 'over'
    | 'under'
    | 'not_in_main'
    | 'main_gt0_uncounted'
    | 'main_uncounted'
    | 'uncounted'
  >('all');
  const [medicineTypeFilter, setMedicineTypeFilter] = useState<string>('all');
  const [locationFilter, setLocationFilter] = useState<string>('all');
  const [verifierFilter, setVerifierFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<
    'default' | 'latest_scan' | 'diff_abs_desc' | 'diff_under' | 'diff_over' | 'code_asc'
  >('default');
  const [displayLimit, setDisplayLimit] = useState<10 | 50 | 'all'>(10);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warning'; message: string } | null>(null);

  // State สำหรับหน้าต่าง Map คอลัมน์ (Code & ยอดจากระบบ Main)
  const [mappingOpen, setMappingOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
  const [selectedCodeCol, setSelectedCodeCol] = useState('');
  const [selectedQtyCol, setSelectedQtyCol] = useState('');
  const [selectedLocationCol, setSelectedLocationCol] = useState('');
  const [sumDuplicates, setSumDuplicates] = useState(true);
  const [previewFilterMode, setPreviewFilterMode] = useState<'all' | 'matched' | 'unmatched'>('all');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // สร้าง Map สำหรับ Lookup รหัสยา/บาร์โค้ดใน Manual Master แบบรวดเร็ว
  const masterLookupMap = useMemo(() => {
    const map = new Map<string, MasterItem>();
    masterItems.forEach((item) => {
      if (item.itemCode) {
        map.set(item.itemCode.trim().toUpperCase(), item);
      }
      if (item.barcode) {
        map.set(item.barcode.trim().toUpperCase(), item);
      }
    });
    return map;
  }, [masterItems]);

  // คำนวณรายการที่พร้อม Map แบบ Live Preview
  const mappedPreviewItems = useMemo(() => {
    if (!selectedCodeCol || !selectedQtyCol || rawRows.length === 0) return [];
    return buildSystemStockItemsFromMapping(
      rawRows,
      selectedCodeCol,
      selectedQtyCol,
      sumDuplicates,
      selectedLocationCol
    );
  }, [rawRows, selectedCodeCol, selectedQtyCol, sumDuplicates, selectedLocationCol]);

  const previewMatchStats = useMemo(() => {
    const matchedItems: typeof mappedPreviewItems = [];
    const unmatchedItems: typeof mappedPreviewItems = [];
    mappedPreviewItems.forEach((item) => {
      const key = (item.itemCode || item.barcode || '').trim().toUpperCase();
      if (masterLookupMap.has(key)) matchedItems.push(item);
      else unmatchedItems.push(item);
    });
    return {
      matched: matchedItems.length,
      unmatched: unmatchedItems.length,
      total: mappedPreviewItems.length,
      matchedItems,
      unmatchedItems,
    };
  }, [mappedPreviewItems, masterLookupMap]);

  const displayedMappingPreviewRows = useMemo(() => {
    if (previewFilterMode === 'unmatched') return previewMatchStats.unmatchedItems;
    if (previewFilterMode === 'matched') return previewMatchStats.matchedItems.slice(0, 20);
    return mappedPreviewItems.slice(0, 20);
  }, [previewFilterMode, previewMatchStats, mappedPreviewItems]);

  // สรุปสถิติผลต่าง
  const totalItems = masterItems.length;
  const countedItems = masterItems.filter((i) => i.lastScannedQty !== undefined);
  const uncountedCount = totalItems - countedItems.length;
  const mainUncountedCount = masterItems.filter(
    (i) => i.systemStockQty !== undefined && i.lastScannedQty === undefined
  ).length;
  const mainGt0UncountedCount = masterItems.filter(
    (i) => i.systemStockQty !== undefined && i.systemStockQty > 0 && i.lastScannedQty === undefined
  ).length;

  let matchCount = 0;
  let overCount = 0;
  let underCount = 0;

  countedItems.forEach((i) => {
    if (i.lastScannedQty !== undefined) {
      const effectiveSys = i.systemStockQty ?? 0;
      const diff = i.lastScannedQty - effectiveSys;
      if (diff === 0) matchCount++;
      else if (diff > 0) overCount++;
      else underCount++;
    }
  });

  // ขั้นที่ 1: เลือกไฟล์ Excel จากระบบ Main แล้วเปิดหน้าต่าง Map คอลัมน์ Code & ยอด
  const handleSelectMainFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFeedback(null);
    try {
      const { headers, rows } = await readExcelRawRows(file);
      if (headers.length === 0 || rows.length === 0) {
        throw new Error('ไฟล์ Excel ว่างเปล่า หรือไม่พบหัวคอลัมน์ในชีตแรก');
      }

      const detected = detectMainStockColumns(headers);
      setImportFileName(file.name);
      setRawHeaders(headers);
      setRawRows(rows);
      setSelectedCodeCol(detected.codeCol);
      setSelectedQtyCol(detected.qtyCol);
      setSelectedLocationCol(detected.locationCol);
      setSumDuplicates(true);
      setPreviewFilterMode('all');
      setMappingOpen(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({
        type: 'error',
        message: `ไม่สามารถอ่านไฟล์ได้: ${msg}`,
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // ขั้นที่ 2: ยืนยันการ Map Code + ยอด แล้วอัปเดตลง Supabase
  const handleConfirmImportMapping = async () => {
    if (mappedPreviewItems.length === 0) {
      setFeedback({
        type: 'error',
        message: 'ไม่พบข้อมูลที่สามารถนำเข้าได้ กรุณาตรวจสอบคอลัมน์ที่เลือก',
      });
      return;
    }

    setImporting(true);
    setImportProgress(0);
    setFeedback(null);

    try {
      const res = await updateSystemStockInSupabase(mappedPreviewItems, (pct) => {
        setImportProgress(pct);
      });

      setMappingOpen(false);

      if (res.errors.length > 0) {
        setFeedback({
          type: 'warning',
          message: `Map ยอดจากระบบ Main สำเร็จ ${res.matchedCodesCount} รหัส (${res.updatedCount} รายการใน Manual Master) แต่พบข้อผิดพลาด ${res.errors.length} รายการ: ${res.errors.slice(0, 2).join(', ')}`,
        });
      } else if (res.matchedCodesCount === 0) {
        setFeedback({
          type: 'warning',
          message: `อ่านจากไฟล์ได้ ${mappedPreviewItems.length} รหัส แต่ไม่พบ Code ที่ตรงกับ Manual Master เลย กรุณาตรวจสอบว่ารหัส Code ตรงกันหรือไม่`,
        });
      } else {
        const unmatchedNote =
          res.unmatchedCodes.length > 0
            ? ` (ไม่พบใน Manual Master ${res.unmatchedCodes.length} รหัส เช่น ${res.unmatchedCodes.slice(0, 3).join(', ')})`
            : '';
        setFeedback({
          type: 'success',
          message: `Map ยอดจากไฟล์ "${importFileName}" เข้า Manual Master สำเร็จ ${res.matchedCodesCount} รหัส (อัปเดต ${res.updatedCount} แถว)${unmatchedNote}`,
        });
      }

      onRefreshData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({
        type: 'error',
        message: `เกิดข้อผิดพลาดในการอัปเดตยอดระบบหลัก: ${msg}`,
      });
    } finally {
      setImporting(false);
    }
  };

  // ตัวเลือกประเภทและผู้บันทึกสำหรับฟิลเตอร์
  const medicineTypeOptions = useMemo(() => {
    const set = new Set<string>();
    masterItems.forEach((i) => {
      const t = (i.medicineType || '').trim();
      if (t) set.add(t);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [masterItems]);

  const locationOptions = useMemo(() => {
    const set = new Set<string>();
    masterItems.forEach((i) => {
      const loc = (i.location || '').trim();
      if (loc) set.add(loc);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [masterItems]);

  const verifierOptions = useMemo(() => {
    const set = new Set<string>();
    masterItems.forEach((i) => {
      const v = (i.lastVerifiedBy || '').trim();
      if (v) set.add(v);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [masterItems]);

  const hasFilterActive =
    searchFilter.trim() !== '' ||
    searchField !== 'all' ||
    statusFilter !== 'all' ||
    medicineTypeFilter !== 'all' ||
    locationFilter !== 'all' ||
    verifierFilter !== 'all' ||
    sortBy !== 'default';

  const handleResetFilters = () => {
    setSearchFilter('');
    setSearchField('all');
    setStatusFilter('all');
    setMedicineTypeFilter('all');
    setLocationFilter('all');
    setVerifierFilter('all');
    setSortBy('default');
  };

  const statusFilterLabels: Record<typeof statusFilter, string> = {
    all: 'ทั้งหมด',
    counted: 'นับจริงแล้ว',
    match: 'ยอดตรงกันพอดี (0)',
    diff: 'ยอดไม่ตรง (ขาด+เกิน)',
    over: 'เฉพาะยอดเกิน (+)',
    under: 'เฉพาะยอดขาด (-)',
    not_in_main: 'ไม่มีในระบบหลัก',
    main_gt0_uncounted: 'มีจำนวนในระบบหลัก (>0) แต่ยังไม่นับ',
    main_uncounted: 'มียอดในระบบหลัก (รวม 0) แต่ยังไม่นับ',
    uncounted: 'ยังไม่ได้นับจริง',
  };

  // กรองและเรียงลำดับตาราง
  const filteredItems = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();

    const matched = masterItems.filter((item) => {
      if (medicineTypeFilter !== 'all' && (item.medicineType || '').trim() !== medicineTypeFilter) {
        return false;
      }

      if (locationFilter !== 'all' && (item.location || '').trim() !== locationFilter) {
        return false;
      }

      if (verifierFilter !== 'all' && (item.lastVerifiedBy || '').trim() !== verifierFilter) {
        return false;
      }

      if (q) {
        if (searchField === 'itemCode' && !item.itemCode.toLowerCase().includes(q)) return false;
        if (searchField === 'barcode' && !(item.barcode || '').toLowerCase().includes(q)) return false;
        if (searchField === 'itemName' && !item.itemName.toLowerCase().includes(q)) return false;
        if (searchField === 'location' && !(item.location || '').toLowerCase().includes(q)) return false;
        if (searchField === 'verifier' && !(item.lastVerifiedBy || '').toLowerCase().includes(q)) return false;
        if (
          searchField === 'all' &&
          !(
            item.itemName.toLowerCase().includes(q) ||
            item.itemCode.toLowerCase().includes(q) ||
            (item.barcode || '').toLowerCase().includes(q) ||
            (item.location || '').toLowerCase().includes(q) ||
            (item.medicineType || '').toLowerCase().includes(q) ||
            (item.lastVerifiedBy || '').toLowerCase().includes(q)
          )
        ) {
          return false;
        }
      }

      const sys = item.systemStockQty;
      const phys = item.lastScannedQty;
      const effectiveSys = sys ?? 0;

      if (statusFilter === 'uncounted') return phys === undefined;
      if (statusFilter === 'main_gt0_uncounted') {
        return sys !== undefined && sys > 0 && phys === undefined;
      }
      if (statusFilter === 'main_uncounted') {
        return sys !== undefined && phys === undefined;
      }
      if (statusFilter === 'counted') return phys !== undefined;
      if (statusFilter === 'match') return phys !== undefined && phys - effectiveSys === 0;
      if (statusFilter === 'diff') return phys !== undefined && phys - effectiveSys !== 0;
      if (statusFilter === 'over') return phys !== undefined && phys - effectiveSys > 0;
      if (statusFilter === 'under') return phys !== undefined && phys - effectiveSys < 0;
      if (statusFilter === 'not_in_main') return sys === undefined && phys !== undefined;
      return true;
    });

    if (sortBy === 'default') return matched;

    const getDiff = (item: MasterItem): number | null => {
      if (item.lastScannedQty !== undefined) {
        const d = item.lastScannedQty - (item.systemStockQty ?? 0);
        return d === 0 ? 0 : d;
      }
      if (item.systemStockQty !== undefined) {
        const d = -item.systemStockQty;
        return d === 0 ? 0 : d;
      }
      return null;
    };

    return [...matched].sort((a, b) => {
      if (sortBy === 'latest_scan') {
        const tA = a.lastScannedAt ? new Date(a.lastScannedAt).getTime() : 0;
        const tB = b.lastScannedAt ? new Date(b.lastScannedAt).getTime() : 0;
        return tB - tA;
      }
      if (sortBy === 'code_asc') {
        return a.itemCode.localeCompare(b.itemCode, 'en', { numeric: true });
      }
      const dA = getDiff(a);
      const dB = getDiff(b);
      if (dA === null && dB === null) return 0;
      if (dA === null) return 1;
      if (dB === null) return -1;

      if (sortBy === 'diff_abs_desc') return Math.abs(dB) - Math.abs(dA);
      if (sortBy === 'diff_under') return dA - dB;
      if (sortBy === 'diff_over') return dB - dA;
      return 0;
    });
  }, [masterItems, searchFilter, searchField, statusFilter, medicineTypeFilter, locationFilter, verifierFilter, sortBy]);

  const visibleItems =
    displayLimit === 'all' ? filteredItems : filteredItems.slice(0, displayLimit);

  return (
    <Box>
      {/* Header Card */}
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
                  bgcolor: alpha('#0d9488', 0.1),
                  color: 'secondary.main',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AssessmentRoundedIcon sx={{ fontSize: 32 }} />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800 }}>
                  Stock Reconciliation & Variance
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  เปรียบเทียบยอดคงคลังจากระบบหลัก vs จำนวนที่นับได้จริงหน้างาน
                </Typography>
              </Box>
            </Box>

            {/* Action Buttons */}
            <Stack sx={{ flexDirection: 'row', gap: 1.5, flexWrap: 'wrap' }}>
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                ref={fileInputRef}
                style={{ display: 'none' }}
                onChange={handleSelectMainFile}
              />

              <Button
                variant="outlined"
                startIcon={<DownloadRoundedIcon />}
                onClick={exportSystemStockTemplateExcel}
                sx={{ borderRadius: 2.5 }}
              >
                โหลดแบบฟอร์มระบบหลัก
              </Button>

              {/* ปุ่ม Import ไฟล์ระบบหลัก */}
              <Button
                variant="contained"
                color="secondary"
                startIcon={importing ? <CircularProgress size={18} color="inherit" /> : <UploadFileRoundedIcon />}
                onClick={() => fileInputRef.current?.click()}
                disabled={importing || isLoading}
                sx={{
                  borderRadius: 2.5,
                  fontWeight: 700,
                  px: 2.5,
                  boxShadow: '0 4px 14px rgba(13, 148, 136, 0.3)',
                }}
              >
                {importing ? 'กำลังนำเข้ายอดระบบ...' : 'Import ยอดจากระบบหลัก'}
              </Button>

              {/* ปุ่ม Export รายงานกระทบยอด */}
              <Button
                variant="outlined"
                color="success"
                startIcon={<DownloadRoundedIcon />}
                onClick={() => exportReconciliationReportToExcel(hasFilterActive ? filteredItems : masterItems)}
                disabled={(hasFilterActive ? filteredItems.length : masterItems.length) === 0}
                sx={{ borderRadius: 2.5, fontWeight: 700 }}
              >
                {hasFilterActive
                  ? `Export ตามที่กรอง (${filteredItems.length})`
                  : 'Export รายงานกระทบยอด'}
              </Button>

              <Button
                variant="outlined"
                startIcon={<RefreshRoundedIcon />}
                onClick={onRefreshData}
                disabled={isLoading}
                sx={{ borderRadius: 2.5 }}
              >
                รีเฟรช
              </Button>
            </Stack>
          </Stack>

          {feedback && (
            <Alert severity={feedback.type} onClose={() => setFeedback(null)} sx={{ mt: 2.5, borderRadius: 2.5 }}>
              {feedback.message}
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Summary KPI Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setStatusFilter('all')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: statusFilter === 'all' ? 'primary.main' : '#e2e8f0',
              bgcolor: '#ffffff',
              transition: 'all 0.2s',
              '&:hover': { transform: 'translateY(-2px)' },
            }}
          >
            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700 }}>
              รายการทั้งหมด (ยา &amp; เวชภัณฑ์)
            </Typography>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#0f172a', mt: 0.5 }}>
              {totalItems}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              นับแล้ว {countedItems.length} / ยังไม่นับ {uncountedCount}
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setStatusFilter('match')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: statusFilter === 'match' ? '#10b981' : '#e2e8f0',
              bgcolor: '#f0fdf4',
              transition: 'all 0.2s',
              '&:hover': { transform: 'translateY(-2px)' },
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="caption" sx={{ color: '#059669', fontWeight: 700 }}>
                ยอดตรงกันพอดี (MATCH)
              </Typography>
              <CheckCircleRoundedIcon sx={{ color: '#10b981', fontSize: 20 }} />
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#065f46', mt: 0.5 }}>
              {matchCount}
            </Typography>
            <Typography variant="caption" sx={{ color: '#059669' }}>
              นับจริง = ระบบหลัก
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setStatusFilter('diff')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: statusFilter === 'diff' ? '#ef4444' : '#e2e8f0',
              bgcolor: '#fef2f2',
              transition: 'all 0.2s',
              '&:hover': { transform: 'translateY(-2px)' },
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="caption" sx={{ color: '#b91c1c', fontWeight: 700 }}>
                ยอดไม่ตรง (มีผลต่าง)
              </Typography>
              <TrendingDownRoundedIcon sx={{ color: '#ef4444', fontSize: 20 }} />
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#991b1b', mt: 0.5 }}>
              {overCount + underCount}
            </Typography>
            <Typography variant="caption" sx={{ color: '#b91c1c' }}>
              ยอดขาด {underCount} / ยอดเกิน {overCount}
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setStatusFilter('uncounted')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: statusFilter === 'uncounted' ? '#f59e0b' : '#e2e8f0',
              bgcolor: '#fffbeb',
              transition: 'all 0.2s',
              '&:hover': { transform: 'translateY(-2px)' },
            }}
          >
            <Typography variant="caption" sx={{ color: '#b45309', fontWeight: 700 }}>
              ยังไม่ได้นับจริง
            </Typography>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#92400e', mt: 0.5 }}>
              {uncountedCount}
            </Typography>
            <Typography variant="caption" sx={{ color: '#b45309' }}>
              รอสแกนหน้างาน
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* Table Section */}
      <Card elevation={0} sx={{ borderRadius: 0, border: '1px solid rgba(226, 232, 240, 0.8)', bgcolor: '#ffffff' }}>
        <Box
          sx={{
            p: 2.5,
            borderBottom: '1px solid #f1f5f9',
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap' }}>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                ตารางเปรียบเทียบผลต่างสต็อก
              </Typography>
              <Chip
                label={`แสดง ${visibleItems.length} จาก ${filteredItems.length} รายการ`}
                size="small"
                color="primary"
                sx={{ fontWeight: 700 }}
              />
              {statusFilter !== 'all' && (
                <Chip
                  label={`สถานะ: ${statusFilterLabels[statusFilter]}`}
                  onDelete={() => setStatusFilter('all')}
                  size="small"
                  color="secondary"
                  sx={{ fontWeight: 700 }}
                />
              )}
              {medicineTypeFilter !== 'all' && (
                <Chip
                  label={`ประเภท: ${medicineTypeFilter}`}
                  onDelete={() => setMedicineTypeFilter('all')}
                  size="small"
                  variant="outlined"
                  sx={{ fontWeight: 700 }}
                />
              )}
              {locationFilter !== 'all' && (
                <Chip
                  label={`Location: ${locationFilter}`}
                  onDelete={() => setLocationFilter('all')}
                  size="small"
                  variant="outlined"
                  sx={{ fontWeight: 700, borderColor: '#0d9488', color: '#0f766e' }}
                />
              )}
              {verifierFilter !== 'all' && (
                <Chip
                  label={`ผู้บันทึก: ${verifierFilter}`}
                  onDelete={() => setVerifierFilter('all')}
                  size="small"
                  variant="outlined"
                  sx={{ fontWeight: 700 }}
                />
              )}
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

              {hasFilterActive && (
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

          {/* Search & Multi-Filters Bar */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: '1fr',
                sm: 'repeat(2, 1fr)',
                md: 'repeat(3, 1fr)',
                lg: '2fr 1fr 1.2fr 1.1fr 1.1fr 1.1fr 1.1fr',
              },
              gap: 1.5,
            }}
          >
            <TextField
              fullWidth
              size="small"
              placeholder={
                searchField === 'itemCode'
                  ? 'ค้นหาเฉพาะ Code (รหัส)...'
                  : searchField === 'barcode'
                  ? 'ค้นหาเฉพาะ BARCODE...'
                  : searchField === 'itemName'
                  ? 'ค้นหาเฉพาะชื่อยา / เวชภัณฑ์...'
                  : searchField === 'location'
                  ? 'ค้นหาเฉพาะ Location / ชั้นวาง...'
                  : searchField === 'verifier'
                  ? 'ค้นหาเฉพาะชื่อหรือรหัสผู้บันทึก...'
                  : 'ค้นหาชื่อยา/เวชภัณฑ์, รหัส, บาร์โค้ด, Location หรือผู้บันทึก...'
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

            <FormControl fullWidth size="small">
              <InputLabel>ค้นหาจาก</InputLabel>
              <Select
                value={searchField}
                label="ค้นหาจาก"
                onChange={(e) =>
                  setSearchField(e.target.value as 'all' | 'itemCode' | 'barcode' | 'itemName' | 'location' | 'verifier')
                }
                sx={{ borderRadius: 1.5, bgcolor: '#f8fafc' }}
              >
                <MenuItem value="all">ทุกคอลัมน์</MenuItem>
                <MenuItem value="itemCode">Code (รหัส)</MenuItem>
                <MenuItem value="barcode">BARCODE</MenuItem>
                <MenuItem value="itemName">Name (ชื่อรายการ)</MenuItem>
                <MenuItem value="location">Location (ที่จัดเก็บ)</MenuItem>
                <MenuItem value="verifier">ผู้บันทึก</MenuItem>
              </Select>
            </FormControl>

            <FormControl fullWidth size="small">
              <InputLabel>สถานะผลต่าง</InputLabel>
              <Select
                value={statusFilter}
                label="สถานะผลต่าง"
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as
                      | 'all'
                      | 'counted'
                      | 'match'
                      | 'diff'
                      | 'over'
                      | 'under'
                      | 'not_in_main'
                      | 'main_gt0_uncounted'
                      | 'main_uncounted'
                      | 'uncounted'
                  )
                }
                sx={{ borderRadius: 1.5, bgcolor: '#f8fafc' }}
              >
                <MenuItem value="all">ทุกสถานะ ({totalItems})</MenuItem>
                <MenuItem value="counted">นับจริงแล้วทั้งหมด ({countedItems.length})</MenuItem>
                <MenuItem value="match">ยอดตรงกันพอดี ({matchCount})</MenuItem>
                <MenuItem value="diff">ยอดไม่ตรงทั้งหมด ({overCount + underCount})</MenuItem>
                <MenuItem value="over">เฉพาะยอดเกิน + ({overCount})</MenuItem>
                <MenuItem value="under">เฉพาะยอดขาด - ({underCount})</MenuItem>
                <MenuItem value="not_in_main">ไม่มีในระบบหลัก (นับแล้ว)</MenuItem>
                <MenuItem value="main_gt0_uncounted">
                  มีจำนวนในระบบหลัก (&gt;0) แต่ยังไม่นับ ({mainGt0UncountedCount})
                </MenuItem>
                <MenuItem value="main_uncounted">
                  มียอดในระบบหลัก (รวม 0) แต่ยังไม่นับ ({mainUncountedCount})
                </MenuItem>
                <MenuItem value="uncounted">ยังไม่ได้นับจริงทั้งหมด ({uncountedCount})</MenuItem>
              </Select>
            </FormControl>

            <Autocomplete
              size="small"
              options={medicineTypeOptions}
              value={medicineTypeFilter === 'all' ? null : medicineTypeFilter}
              onChange={(_, val) => setMedicineTypeFilter(val || 'all')}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="ประเภท (Type)"
                  placeholder="ทุกประเภท"
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: '#f8fafc' } }}
                />
              )}
              noOptionsText="ไม่พบประเภท"
            />

            <Autocomplete
              size="small"
              options={locationOptions}
              value={locationFilter === 'all' ? null : locationFilter}
              onChange={(_, val) => setLocationFilter(val || 'all')}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={`Location (${locationOptions.length})`}
                  placeholder="ทุก Location"
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: '#f8fafc' } }}
                />
              )}
              noOptionsText="ไม่พบ Location"
            />

            <FormControl fullWidth size="small">
              <InputLabel>ผู้บันทึก</InputLabel>
              <Select
                value={verifierFilter}
                label="ผู้บันทึก"
                onChange={(e) => setVerifierFilter(e.target.value)}
                sx={{ borderRadius: 1.5, bgcolor: '#f8fafc' }}
              >
                <MenuItem value="all">ทุกคน ({verifierOptions.length})</MenuItem>
                {verifierOptions.map((v) => (
                  <MenuItem key={v} value={v}>
                    {v}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl fullWidth size="small">
              <InputLabel>เรียงลำดับ</InputLabel>
              <Select
                value={sortBy}
                label="เรียงลำดับ"
                onChange={(e) =>
                  setSortBy(
                    e.target.value as
                      | 'default'
                      | 'latest_scan'
                      | 'diff_abs_desc'
                      | 'diff_under'
                      | 'diff_over'
                      | 'code_asc'
                  )
                }
                sx={{ borderRadius: 1.5, bgcolor: '#f8fafc' }}
              >
                <MenuItem value="default">ค่าเริ่มต้น</MenuItem>
                <MenuItem value="latest_scan">นับล่าสุดขึ้นก่อน</MenuItem>
                <MenuItem value="diff_abs_desc">ผลต่างมากสุดขึ้นก่อน</MenuItem>
                <MenuItem value="diff_under">ยอดขาดมากสุด (-)</MenuItem>
                <MenuItem value="diff_over">ยอดเกินมากสุด (+)</MenuItem>
                <MenuItem value="code_asc">เรียงตาม Code (A-Z)</MenuItem>
              </Select>
            </FormControl>
          </Box>
        </Box>

        <TableContainer sx={{ maxHeight: 560, borderRadius: 0 }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: '#f8fafc' }}>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>BARCODE</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Code (รหัส)</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Name (ชื่อยา / เวชภัณฑ์)</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Location</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ยอดในระบบหลัก</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>นับได้จริง</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ผลต่าง (Diff)</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>สถานะ</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ผู้บันทึก</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>นับล่าสุดเมื่อ</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={10} align="center" sx={{ py: 6 }}>
                    <Typography variant="body1" color="text.secondary">
                      ไม่พบข้อมูลที่ตรงกับเงื่อนไข
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                visibleItems.map((row) => {
                  const sys = row.systemStockQty;
                  const phys = row.lastScannedQty;
                  const effectiveSys = sys ?? 0;
                  const rawDiff: number | null =
                    phys !== undefined
                      ? phys - effectiveSys
                      : sys !== undefined
                      ? -sys
                      : null;
                  const diff: number | null = rawDiff === 0 ? 0 : rawDiff;

                  const isMatch = diff === 0;
                  const isOver = diff !== null && diff > 0;
                  const isUnder = diff !== null && diff < 0;

                  return (
                    <TableRow key={row.id} hover>
                      <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: row.barcode ? 'inherit' : '#94a3b8' }}>
                        {row.barcode || '-'}
                      </TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: 'primary.main' }}>
                        {row.itemCode}
                      </TableCell>
                      <TableCell sx={{ fontWeight: 600 }}>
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
                      <TableCell align="center">
                        {sys !== undefined ? (
                          <Typography variant="body2" sx={{ fontWeight: 700, color: '#1e293b' }}>
                            {`${sys} ${row.unitName || ''}`}
                          </Typography>
                        ) : phys !== undefined ? (
                          <Box>
                            <Typography variant="body2" sx={{ fontWeight: 700, color: '#64748b' }}>
                              {`0 ${row.unitName || ''}`}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#b45309', fontSize: '0.68rem', display: 'block' }}>
                              ไม่มีในระบบหลัก
                            </Typography>
                          </Box>
                        ) : (
                          <Typography variant="body2" sx={{ fontWeight: 700, color: '#94a3b8' }}>
                            -
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="center">
                        <Typography variant="body2" sx={{ fontWeight: 800, color: phys !== undefined ? 'primary.main' : '#94a3b8' }}>
                          {phys !== undefined ? `${phys} ${row.unitName || ''}` : '-'}
                        </Typography>
                      </TableCell>
                      <TableCell align="center">
                        {diff === null ? (
                          <Typography variant="caption" color="text.secondary">-</Typography>
                        ) : (
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                            {isOver ? (
                              <TrendingUpRoundedIcon sx={{ fontSize: 16, color: '#2563eb' }} />
                            ) : isUnder ? (
                              <TrendingDownRoundedIcon sx={{ fontSize: 16, color: '#dc2626' }} />
                            ) : null}
                            <Typography
                              variant="body2"
                              sx={{
                                fontWeight: 800,
                                color: isMatch ? '#059669' : isOver ? '#2563eb' : '#dc2626',
                              }}
                            >
                              {isMatch ? '0' : isOver ? `+${diff}` : diff}
                            </Typography>
                          </Box>
                        )}
                      </TableCell>
                      <TableCell align="center">
                        {phys === undefined ? (
                          <Chip label="ยังไม่นับ" size="small" sx={{ fontWeight: 700, bgcolor: '#f1f5f9', color: '#64748b' }} />
                        ) : isMatch ? (
                          <Chip label="ตรงกัน" color="success" size="small" sx={{ fontWeight: 700 }} />
                        ) : (
                          <Chip label="ไม่ตรงกัน" color="error" size="small" sx={{ fontWeight: 700 }} />
                        )}
                      </TableCell>
                      <TableCell sx={{ fontWeight: 600, color: row.lastVerifiedBy ? '#0369a1' : '#94a3b8', fontSize: '0.82rem', whiteSpace: 'nowrap' }}>
                        {row.lastVerifiedBy || '-'}
                      </TableCell>
                      <TableCell sx={{ color: '#64748b', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                        {row.lastScannedAt ? new Date(row.lastScannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ` (${new Date(row.lastScannedAt).toISOString().split('T')[0]})` : '-'}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      {/* Dialog: Map คอลัมน์ Code และ ยอดที่แสดง จากไฟล์ระบบ Main */}
      <Dialog
        open={mappingOpen}
        onClose={() => !importing && setMappingOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ pb: 1, display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <CompareArrowsRoundedIcon color="secondary" />
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 800, lineHeight: 1.2 }}>
              จับคู่คอลัมน์จากไฟล์ระบบ Main (Map ด้วย Code)
            </Typography>
            <Typography variant="caption" color="text.secondary">
              ไฟล์: {importFileName} ({rawRows.length} แถว) — เลือกคอลัมน์ Code และคอลัมน์ยอดที่แสดงเพื่อ Map เข้ากับ Manual Master
            </Typography>
          </Box>
        </DialogTitle>

        <DialogContent dividers>
          <Stack spacing={2.5}>
            {/* Column Selectors */}
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>คอลัมน์ Code (รหัสสำหรับ Map)</InputLabel>
                  <Select
                    value={selectedCodeCol}
                    label="คอลัมน์ Code (รหัสสำหรับ Map)"
                    onChange={(e) => setSelectedCodeCol(e.target.value)}
                    disabled={importing}
                  >
                    {rawHeaders.map((h) => (
                      <MenuItem key={h} value={h}>
                        {h}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>คอลัมน์ยอดที่แสดง (ยอดระบบ Main)</InputLabel>
                  <Select
                    value={selectedQtyCol}
                    label="คอลัมน์ยอดที่แสดง (ยอดระบบ Main)"
                    onChange={(e) => setSelectedQtyCol(e.target.value)}
                    disabled={importing}
                  >
                    {rawHeaders.map((h) => (
                      <MenuItem key={h} value={h}>
                        {h}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>คอลัมน์ Location (ไม่บังคับ)</InputLabel>
                  <Select
                    value={selectedLocationCol}
                    label="คอลัมน์ Location (ไม่บังคับ)"
                    onChange={(e) => setSelectedLocationCol(e.target.value)}
                    disabled={importing}
                  >
                    <MenuItem value="">— ไม่นำเข้า Location —</MenuItem>
                    {rawHeaders.map((h) => (
                      <MenuItem key={h} value={h}>
                        {h}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>

            <FormControlLabel
              control={
                <Checkbox
                  checked={sumDuplicates}
                  onChange={(e) => setSumDuplicates(e.target.checked)}
                  disabled={importing}
                  color="secondary"
                />
              }
              label={
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  รวมยอดอัตโนมัติหากรหัส Code ซ้ำกันในไฟล์ (เช่น ระบบ Main แยกแถวตาม Lot / วันหมดอายุ)
                </Typography>
              }
            />

            {/* Match Preview Summary */}
            <Box
              sx={{
                p: 1.5,
                bgcolor: '#f8fafc',
                border: '1px solid #e2e8f0',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1.5,
              }}
            >
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
                <Chip
                  label={`รหัสทั้งหมดในไฟล์: ${previewMatchStats.total} Code`}
                  size="small"
                  variant={previewFilterMode === 'all' ? 'filled' : 'outlined'}
                  onClick={() => setPreviewFilterMode('all')}
                  sx={{ fontWeight: 700, cursor: 'pointer' }}
                />
                <Chip
                  label={`Map ตรงกับ Manual Master: ${previewMatchStats.matched} Code`}
                  size="small"
                  color="success"
                  variant={previewFilterMode === 'matched' ? 'filled' : 'outlined'}
                  onClick={() => setPreviewFilterMode('matched')}
                  sx={{ fontWeight: 700, cursor: 'pointer' }}
                />
                {previewMatchStats.unmatched > 0 && (
                  <Chip
                    label={`ไม่พบใน Manual Master: ${previewMatchStats.unmatched} Code (คลิกดู)`}
                    size="small"
                    color="warning"
                    variant={previewFilterMode === 'unmatched' ? 'filled' : 'outlined'}
                    onClick={() => setPreviewFilterMode('unmatched')}
                    sx={{ fontWeight: 700, cursor: 'pointer' }}
                  />
                )}
              </Box>

              {previewMatchStats.unmatched > 0 && (
                <Button
                  size="small"
                  variant="outlined"
                  color="warning"
                  startIcon={<DownloadRoundedIcon />}
                  onClick={() =>
                    exportUnmatchedSystemCodesToExcel(previewMatchStats.unmatchedItems, importFileName)
                  }
                  sx={{ borderRadius: '8px', fontWeight: 700, bgcolor: '#ffffff' }}
                >
                  ดาวน์โหลด Code ที่ไม่พบ ({previewMatchStats.unmatched})
                </Button>
              )}
            </Box>

            {/* Preview Table */}
            <Box>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 1 }}>
                {previewFilterMode === 'unmatched'
                  ? `รายการ Code ที่ไม่พบใน Manual Master ทั้งหมด (${previewMatchStats.unmatched} รายการ):`
                  : previewFilterMode === 'matched'
                  ? `ตัวอย่างรายการที่ Map ตรงกัน (แสดง ${displayedMappingPreviewRows.length} จาก ${previewMatchStats.matched} รายการ):`
                  : `ตัวอย่างผลการ Map (แสดง ${displayedMappingPreviewRows.length} จาก ${previewMatchStats.total} รายการ — คลิกป้ายสีส้มด้านบนเพื่อดูเฉพาะ Code ที่ไม่พบ):`}
              </Typography>
              <TableContainer sx={{ maxHeight: 300, borderRadius: 0, border: '1px solid #e2e8f0' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Code จากระบบ Main</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ยอดที่แสดง (Main)</TableCell>
                      <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ผลการ Map กับ Manual Master</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {displayedMappingPreviewRows.map((item, idx) => {
                      const codeKey = (item.itemCode || '').trim().toUpperCase();
                      const matchedMaster = masterLookupMap.get(codeKey);
                      return (
                        <TableRow key={`${codeKey}-${idx}`} hover>
                          <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                            {item.itemCode}
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: 'secondary.main' }}>
                            {item.systemStockQty.toLocaleString()}
                          </TableCell>
                          <TableCell>
                            {matchedMaster ? (
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Chip label="ตรงกัน" color="success" size="small" sx={{ fontWeight: 700, height: 22 }} />
                                <Typography variant="caption" sx={{ fontWeight: 600, color: '#0f172a' }}>
                                  {matchedMaster.itemName} ({matchedMaster.unitName || '-'})
                                </Typography>
                              </Box>
                            ) : (
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                <Chip label="ไม่พบใน Manual Master" color="warning" size="small" variant="outlined" sx={{ fontWeight: 700, height: 22 }} />
                                {item.itemName && (
                                  <Typography variant="caption" sx={{ fontWeight: 600, color: '#475569' }}>
                                    {item.itemName}
                                  </Typography>
                                )}
                              </Box>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>

            {importing && (
              <Box>
                <LinearProgress variant="determinate" value={importProgress} color="secondary" sx={{ height: 8 }} />
                <Typography variant="caption" sx={{ display: 'block', textAlign: 'center', mt: 0.5, fontWeight: 700 }}>
                  กำลังอัปเดตยอดเข้า Supabase... ({importProgress}%)
                </Typography>
              </Box>
            )}
          </Stack>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setMappingOpen(false)} disabled={importing}>
            ยกเลิก
          </Button>
          <Button
            variant="contained"
            color="secondary"
            startIcon={importing ? <CircularProgress size={16} color="inherit" /> : <UploadFileRoundedIcon />}
            onClick={handleConfirmImportMapping}
            disabled={importing || previewMatchStats.matched === 0}
            sx={{ fontWeight: 700, borderRadius: 2 }}
          >
            {importing
              ? `กำลัง Map (${importProgress}%)`
              : `ยืนยัน Map และอัปเดต (${previewMatchStats.matched} รหัส)`}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
