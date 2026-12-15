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
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import FilterAltOffRoundedIcon from '@mui/icons-material/FilterAltOffRounded';
import CompareArrowsRoundedIcon from '@mui/icons-material/CompareArrowsRounded';
import DeleteSweepRoundedIcon from '@mui/icons-material/DeleteSweepRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';

import type { MasterItem, EmployeeUser } from '../types';
import {
  readExcelRawRows,
  detectMainStockColumns,
  buildSystemStockItemsFromMapping,
  exportSystemStockTemplateExcel,
  exportMainSystemStockToExcel,
  exportUnmatchedSystemCodesToExcel,
} from '../utils/excelParser';
import {
  updateSystemStockInSupabase,
  clearSystemStockInSupabase,
} from '../lib/supabaseService';

interface MainSystemStockViewProps {
  masterItems: MasterItem[];
  onRefreshData: () => void;
  isLoading: boolean;
  currentUser?: EmployeeUser | null;
}

export const MainSystemStockView: React.FC<MainSystemStockViewProps> = ({
  masterItems,
  onRefreshData,
  isLoading,
  currentUser,
}) => {
  const isAdmin = currentUser?.role?.toLowerCase() === 'admin';

  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [clearing, setClearing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warning'; message: string } | null>(null);

  // Filters
  const [searchFilter, setSearchFilter] = useState('');
  const [searchField, setSearchField] = useState<'all' | 'itemCode' | 'barcode' | 'itemName' | 'location'>('all');
  const [medicineTypeFilter, setMedicineTypeFilter] = useState('all');
  const [unitFilter, setUnitFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'has_main' | 'in_stock' | 'zero_stock' | 'missing_main'>('has_main');
  const [displayLimit, setDisplayLimit] = useState<10 | 50 | 'all'>(10);

  // Column Mapping Dialog State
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

  // แยกรายการที่มียอดจากระบบหลัก
  const mainItems = useMemo(
    () => masterItems.filter((item) => item.systemStockQty !== undefined),
    [masterItems]
  );

  const inStockCount = useMemo(
    () => mainItems.filter((item) => (item.systemStockQty ?? 0) > 0).length,
    [mainItems]
  );

  const zeroStockCount = useMemo(
    () => mainItems.filter((item) => (item.systemStockQty ?? 0) <= 0).length,
    [mainItems]
  );

  const missingMainCount = masterItems.length - mainItems.length;

  // ตัวเลือกชนิดยา / หน่วยนับ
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

  const locationOptions = useMemo(() => {
    const set = new Set<string>();
    masterItems.forEach((item) => {
      const val = (item.location || '').trim();
      if (val) set.add(val);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [masterItems]);

  // Lookup Map สำหรับ Preview การ Map จากไฟล์ Main
  const masterLookupMap = useMemo(() => {
    const map = new Map<string, MasterItem>();
    masterItems.forEach((item) => {
      if (item.itemCode) map.set(item.itemCode.trim().toUpperCase(), item);
      if (item.barcode) map.set(item.barcode.trim().toUpperCase(), item);
    });
    return map;
  }, [masterItems]);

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

  // กรองรายการที่จะแสดงในตาราง
  const trimmedSearch = searchFilter.trim();
  const hasFilterActive =
    trimmedSearch.length > 0 ||
    medicineTypeFilter !== 'all' ||
    unitFilter !== 'all' ||
    locationFilter !== 'all' ||
    stockFilter !== 'has_main';

  const handleResetFilters = () => {
    setSearchFilter('');
    setSearchField('all');
    setMedicineTypeFilter('all');
    setUnitFilter('all');
    setLocationFilter('all');
    setStockFilter('has_main');
  };

  const filteredItems = useMemo(() => {
    const q = trimmedSearch.toLowerCase();

    return masterItems.filter((item) => {
      const hasMain = item.systemStockQty !== undefined;
      if (stockFilter === 'has_main' && !hasMain) return false;
      if (stockFilter === 'in_stock' && (!hasMain || (item.systemStockQty ?? 0) <= 0)) return false;
      if (stockFilter === 'zero_stock' && (!hasMain || (item.systemStockQty ?? 0) > 0)) return false;
      if (stockFilter === 'missing_main' && hasMain) return false;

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

      if (searchField === 'itemCode') return item.itemCode.toLowerCase().includes(q);
      if (searchField === 'barcode') return (item.barcode || '').toLowerCase().includes(q);
      if (searchField === 'itemName') return item.itemName.toLowerCase().includes(q);
      if (searchField === 'location') return (item.location || '').toLowerCase().includes(q);

      return (
        item.itemCode.toLowerCase().includes(q) ||
        (item.barcode || '').toLowerCase().includes(q) ||
        item.itemName.toLowerCase().includes(q) ||
        (item.medicineType && item.medicineType.toLowerCase().includes(q)) ||
        (item.unitName && item.unitName.toLowerCase().includes(q)) ||
        (item.location && item.location.toLowerCase().includes(q))
      );
    });
  }, [masterItems, stockFilter, medicineTypeFilter, unitFilter, locationFilter, trimmedSearch, searchField]);

  const visibleItems = useMemo(
    () => (displayLimit === 'all' ? filteredItems : filteredItems.slice(0, displayLimit)),
    [filteredItems, displayLimit]
  );

  // เลือกไฟล์จากระบบหลัก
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
      setFeedback({ type: 'error', message: `ไม่สามารถอ่านไฟล์ได้: ${msg}` });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // ยืนยัน Import & Map ยอดระบบหลัก
  const handleConfirmImportMapping = async () => {
    if (mappedPreviewItems.length === 0) return;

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
          message: `นำเข้ายอดระบบหลักสำเร็จ ${res.matchedCodesCount} รหัส (${res.updatedCount} รายการ) แต่พบข้อผิดพลาด ${res.errors.length} รายการ`,
        });
      } else if (res.matchedCodesCount === 0) {
        setFeedback({
          type: 'warning',
          message: `ไม่พบ Code ที่ตรงกับ Manual Master เลย (${mappedPreviewItems.length} รหัสในไฟล์)`,
        });
      } else {
        const unmatchedPreview =
          res.unmatchedCodes.length <= 10
            ? res.unmatchedCodes.join(', ')
            : `${res.unmatchedCodes.slice(0, 10).join(', ')} และอีก ${res.unmatchedCodes.length - 10} รหัส`;
        const unmatchedNote =
          res.unmatchedCodes.length > 0
            ? ` (ไม่พบใน Manual Master ${res.unmatchedCodes.length} รหัส: ${unmatchedPreview})`
            : '';
        setFeedback({
          type: 'success',
          message: `นำเข้าและ Map ยอดจากไฟล์ "${importFileName}" สำเร็จ ${res.matchedCodesCount} รหัส (${res.updatedCount} แถว)${unmatchedNote}`,
        });
      }

      onRefreshData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({ type: 'error', message: `เกิดข้อผิดพลาดในการนำเข้ายอดระบบหลัก: ${msg}` });
    } finally {
      setImporting(false);
    }
  };

  // ล้างยอดระบบหลักทั้งหมด (Admin เท่านั้น)
  const handleClearSystemStock = async () => {
    if (
      !window.confirm(
        'คุณต้องการล้างยอดคงคลังจากระบบหลักทั้งหมดออกใช่หรือไม่? (รายการยาและเวชภัณฑ์ใน Manual Master และประวัติการสแกนจะยังอยู่ครบ)'
      )
    ) {
      return;
    }

    setClearing(true);
    setFeedback(null);
    try {
      await clearSystemStockInSupabase();
      setFeedback({
        type: 'success',
        message: 'ล้างยอดคงคลังจากระบบหลักเรียบร้อยแล้ว พร้อมนำเข้าไฟล์รอบใหม่',
      });
      onRefreshData();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({ type: 'error', message: msg });
    } finally {
      setClearing(false);
    }
  };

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
                  bgcolor: alpha('#6366f1', 0.12),
                  color: '#4f46e5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Inventory2RoundedIcon sx={{ fontSize: 30 }} />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800 }}>
                  Main System Stock
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  ดูและตรวจสอบรายการยาและเวชภัณฑ์พร้อมยอดคงคลังที่นำเข้าจากระบบหลัก (Map ด้วยรหัส Code)
                </Typography>
              </Box>
            </Box>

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
                {importing ? 'กำลังนำเข้า...' : 'Import ยอดจากระบบหลัก'}
              </Button>

              <Button
                variant="outlined"
                color="success"
                startIcon={<DownloadRoundedIcon />}
                onClick={() => exportMainSystemStockToExcel(masterItems)}
                disabled={mainItems.length === 0}
                sx={{ borderRadius: 2.5, fontWeight: 700 }}
              >
                Export Excel ระบบหลัก
              </Button>

              <Button
                variant="outlined"
                startIcon={isLoading ? <CircularProgress size={16} /> : <RefreshRoundedIcon />}
                onClick={onRefreshData}
                disabled={isLoading || importing}
                sx={{ borderRadius: 2.5 }}
              >
                รีเฟรช
              </Button>

              {isAdmin && mainItems.length > 0 && (
                <Button
                  variant="outlined"
                  color="error"
                  startIcon={clearing ? <CircularProgress size={16} color="inherit" /> : <DeleteSweepRoundedIcon />}
                  onClick={handleClearSystemStock}
                  disabled={clearing || importing || isLoading}
                  sx={{ borderRadius: 2.5 }}
                >
                  {clearing ? 'กำลังล้าง...' : 'ล้างยอดระบบหลัก'}
                </Button>
              )}
            </Stack>
          </Stack>

          {feedback && (
            <Alert
              severity={feedback.type}
              onClose={() => setFeedback(null)}
              sx={{ mt: 2.5, borderRadius: 2.5, fontWeight: 600 }}
            >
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
            onClick={() => setStockFilter('has_main')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: stockFilter === 'has_main' ? '#4f46e5' : '#e2e8f0',
              bgcolor: '#ffffff',
            }}
          >
            <Typography variant="caption" sx={{ color: '#4f46e5', fontWeight: 700 }}>
              รายการจากระบบหลัก
            </Typography>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#0f172a', mt: 0.5 }}>
              {mainItems.length}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Map ตรงกับ Master แล้ว
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setStockFilter('in_stock')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: stockFilter === 'in_stock' ? '#10b981' : '#e2e8f0',
              bgcolor: '#f0fdf4',
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="caption" sx={{ color: '#059669', fontWeight: 700 }}>
                มียอดคงเหลือ (&gt; 0)
              </Typography>
              <CheckCircleRoundedIcon sx={{ color: '#10b981', fontSize: 20 }} />
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#065f46', mt: 0.5 }}>
              {inStockCount}
            </Typography>
            <Typography variant="caption" sx={{ color: '#059669' }}>
              มีสต็อกในระบบหลัก
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setStockFilter('zero_stock')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: stockFilter === 'zero_stock' ? '#64748b' : '#e2e8f0',
              bgcolor: '#f8fafc',
            }}
          >
            <Typography variant="caption" sx={{ color: '#475569', fontWeight: 700 }}>
              ยอดเป็น 0 (หมด)
            </Typography>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#334155', mt: 0.5 }}>
              {zeroStockCount}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              ยอดคงเหลือเท่ากับ 0
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setStockFilter('missing_main')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: stockFilter === 'missing_main' ? '#f59e0b' : '#e2e8f0',
              bgcolor: '#fffbeb',
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="caption" sx={{ color: '#b45309', fontWeight: 700 }}>
                ยังไม่มียอดระบบหลัก
              </Typography>
              <WarningAmberRoundedIcon sx={{ color: '#f59e0b', fontSize: 20 }} />
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#92400e', mt: 0.5 }}>
              {missingMainCount}
            </Typography>
            <Typography variant="caption" sx={{ color: '#b45309' }}>
              รายการใน Master ที่ยังไม่ Map
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* Main Table Card (Sharp Corners matching all tables) */}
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
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1.5 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <Typography variant="h6" sx={{ fontWeight: 800 }}>
                {stockFilter === 'missing_main'
                  ? 'รายการที่ยังไม่มียอดจากระบบหลัก'
                  : 'รายการยอดคงคลังจากระบบหลัก'}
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

          {/* Search & Filters */}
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
            <TextField
              fullWidth
              size="small"
              placeholder={
                searchField === 'itemCode'
                  ? 'ค้นหาเฉพาะ Code (รหัส)...'
                  : searchField === 'barcode'
                  ? 'ค้นหาเฉพาะ BARCODE...'
                  : searchField === 'itemName'
                  ? 'ค้นหาเฉพาะชื่อยา / เวชภัณฑ์ (Name)...'
                  : searchField === 'location'
                  ? 'ค้นหาเฉพาะ Location / ชั้นวาง...'
                  : 'ค้นหาด้วย Code, BARCODE, ชื่อยา/เวชภัณฑ์, Location หรือประเภท...'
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
                  setSearchField(e.target.value as 'all' | 'itemCode' | 'barcode' | 'itemName' | 'location')
                }
                sx={{ borderRadius: 1.5, bgcolor: '#f8fafc' }}
              >
                <MenuItem value="all">ทุกคอลัมน์</MenuItem>
                <MenuItem value="itemCode">Code (รหัส)</MenuItem>
                <MenuItem value="barcode">BARCODE</MenuItem>
                <MenuItem value="itemName">Name (ชื่อยา / เวชภัณฑ์)</MenuItem>
                <MenuItem value="location">Location (ที่จัดเก็บ)</MenuItem>
              </Select>
            </FormControl>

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

        {/* Data Table */}
        <TableContainer sx={{ maxHeight: 560, borderRadius: 0 }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Code (รหัส)</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>BARCODE</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Name (ชื่อยา / เวชภัณฑ์)</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Location</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ประเภท</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ยอดในระบบหลัก</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>หน่วยนับ</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>อัปเดตล่าสุดเมื่อ</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                    <CircularProgress size={30} />
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      กำลังโหลดข้อมูลจาก Supabase...
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : filteredItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                    <Typography variant="body1" sx={{ fontWeight: 700, color: '#475569' }}>
                      {mainItems.length === 0 && stockFilter !== 'missing_main'
                        ? 'ยังไม่มีรายการยอดจากระบบหลัก'
                        : 'ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา'}
                    </Typography>
                    {mainItems.length === 0 && stockFilter !== 'missing_main' && (
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                        กดปุ่ม "Import ยอดจากระบบหลัก" ด้านบนเพื่อนำเข้าไฟล์ Excel จากระบบ Main แล้ว Map ด้วยรหัส Code
                      </Typography>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                visibleItems.map((row) => (
                  <TableRow key={row.id} hover>
                    <TableCell sx={{ fontFamily: 'monospace', fontWeight: 800, color: '#4f46e5' }}>
                      {row.itemCode}
                    </TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: row.barcode ? '#334155' : '#94a3b8' }}>
                      {row.barcode || '-'}
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600, color: '#0f172a' }}>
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
                    <TableCell>
                      <Chip
                        label={row.medicineType || 'ทั่วไป'}
                        size="small"
                        sx={{
                          fontWeight: 700,
                          bgcolor: alpha('#6366f1', 0.1),
                          color: '#4f46e5',
                        }}
                      />
                    </TableCell>
                    <TableCell align="right">
                      {row.systemStockQty !== undefined ? (
                        <Typography
                          variant="body2"
                          sx={{
                            fontWeight: 800,
                            fontSize: '0.95rem',
                            color: row.systemStockQty > 0 ? '#059669' : '#64748b',
                          }}
                        >
                          {row.systemStockQty.toLocaleString()}
                        </Typography>
                      ) : (
                        <Chip label="ยังไม่มียอด" size="small" sx={{ bgcolor: '#fef3c7', color: '#b45309', fontWeight: 700 }} />
                      )}
                    </TableCell>
                    <TableCell align="center">
                      <Chip
                        label={row.unitName || '-'}
                        size="small"
                        variant="outlined"
                        sx={{ borderColor: '#cbd5e1', fontWeight: 600 }}
                      />
                    </TableCell>
                    <TableCell sx={{ color: '#64748b', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                      {row.systemStockUpdatedAt
                        ? new Date(row.systemStockUpdatedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          }) + ` (${new Date(row.systemStockUpdatedAt).toISOString().split('T')[0]})`
                        : '-'}
                    </TableCell>
                  </TableRow>
                ))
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
              ไฟล์: {importFileName} ({rawRows.length} แถว) — เลือกคอลัมน์ Code และคอลัมน์ยอดที่แสดง
            </Typography>
          </Box>
        </DialogTitle>

        <DialogContent dividers>
          <Stack spacing={2.5}>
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
                  รวมยอดอัตโนมัติหากรหัส Code ซ้ำกันในไฟล์ (เช่น ระบบ Main แยกแถวตาม Lot)
                </Typography>
              }
            />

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
