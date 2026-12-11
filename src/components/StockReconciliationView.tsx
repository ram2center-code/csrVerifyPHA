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

import type { MasterItem } from '../types';
import {
  readExcelRawRows,
  detectMainStockColumns,
  buildSystemStockItemsFromMapping,
  exportSystemStockTemplateExcel,
  exportReconciliationReportToExcel,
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'match' | 'diff' | 'uncounted'>('all');
  const [displayLimit, setDisplayLimit] = useState<10 | 50 | 'all'>(10);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warning'; message: string } | null>(null);

  // State สำหรับหน้าต่าง Map คอลัมน์ (Code & ยอดจากระบบ Main)
  const [mappingOpen, setMappingOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
  const [selectedCodeCol, setSelectedCodeCol] = useState('');
  const [selectedQtyCol, setSelectedQtyCol] = useState('');
  const [sumDuplicates, setSumDuplicates] = useState(true);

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
    return buildSystemStockItemsFromMapping(rawRows, selectedCodeCol, selectedQtyCol, sumDuplicates);
  }, [rawRows, selectedCodeCol, selectedQtyCol, sumDuplicates]);

  const previewMatchStats = useMemo(() => {
    let matched = 0;
    let unmatched = 0;
    mappedPreviewItems.forEach((item) => {
      const key = (item.itemCode || item.barcode || '').trim().toUpperCase();
      if (masterLookupMap.has(key)) matched++;
      else unmatched++;
    });
    return { matched, unmatched, total: mappedPreviewItems.length };
  }, [mappedPreviewItems, masterLookupMap]);

  // สรุปสถิติผลต่าง
  const totalItems = masterItems.length;
  const countedItems = masterItems.filter((i) => i.lastScannedQty !== undefined);
  const uncountedCount = totalItems - countedItems.length;

  let matchCount = 0;
  let overCount = 0;
  let underCount = 0;

  countedItems.forEach((i) => {
    if (i.systemStockQty !== undefined && i.lastScannedQty !== undefined) {
      const diff = i.lastScannedQty - i.systemStockQty;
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
      setSumDuplicates(true);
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

  // กรองตาราง
  const filteredItems = masterItems.filter((item) => {
    const matchQuery =
      item.itemName.toLowerCase().includes(searchFilter.toLowerCase()) ||
      item.itemCode.toLowerCase().includes(searchFilter.toLowerCase()) ||
      (item.barcode || '').toLowerCase().includes(searchFilter.toLowerCase());

    if (!matchQuery) return false;

    const sys = item.systemStockQty;
    const phys = item.lastScannedQty;

    if (statusFilter === 'uncounted') {
      return phys === undefined;
    }
    if (statusFilter === 'match') {
      return sys !== undefined && phys !== undefined && phys - sys === 0;
    }
    if (statusFilter === 'diff') {
      return sys !== undefined && phys !== undefined && phys - sys !== 0;
    }
    return true;
  });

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
                onClick={() => exportReconciliationReportToExcel(masterItems)}
                disabled={masterItems.length === 0}
                sx={{ borderRadius: 2.5, fontWeight: 700 }}
              >
                Export รายงานกระทบยอด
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
        <Box sx={{ p: 2.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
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
                label={`ฟิลเตอร์: ${statusFilter === 'match' ? 'ยอดตรง' : statusFilter === 'diff' ? 'มียอดต่าง' : 'ยังไม่นับ'}`}
                onDelete={() => setStatusFilter('all')}
                size="small"
                color="secondary"
              />
            )}
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', width: { xs: '100%', md: 'auto' } }}>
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

            <TextField
              size="small"
              placeholder="ค้นหาชื่อยา/เวชภัณฑ์, รหัส หรือบาร์โค้ด..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              sx={{ width: { xs: '100%', sm: 280 } }}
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
          </Box>
        </Box>

        <TableContainer sx={{ maxHeight: 560, borderRadius: 0 }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: '#f8fafc' }}>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>BARCODE</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Code (รหัส)</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Name (ชื่อยา / เวชภัณฑ์)</TableCell>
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
                  <TableCell colSpan={9} align="center" sx={{ py: 6 }}>
                    <Typography variant="body1" color="text.secondary">
                      ไม่พบข้อมูลที่ตรงกับเงื่อนไข
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                visibleItems.map((row) => {
                  const sys = row.systemStockQty;
                  const phys = row.lastScannedQty;
                  let diff: number | null = null;
                  if (sys !== undefined && phys !== undefined) {
                    diff = phys - sys;
                  }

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
                      <TableCell align="center">
                        <Typography variant="body2" sx={{ fontWeight: 700, color: sys !== undefined ? '#1e293b' : '#94a3b8' }}>
                          {sys !== undefined ? `${sys} ${row.unitName || ''}` : '-'}
                        </Typography>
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
                        ) : sys === undefined ? (
                          <Chip label="ไม่มีในระบบหลัก" size="small" sx={{ fontWeight: 700, bgcolor: '#fef3c7', color: '#b45309' }} />
                        ) : isMatch ? (
                          <Chip label="ตรงกัน" color="success" size="small" sx={{ fontWeight: 700 }} />
                        ) : isOver ? (
                          <Chip label={`เกิน +${diff}`} color="info" size="small" sx={{ fontWeight: 700 }} />
                        ) : (
                          <Chip label={`ขาด ${diff}`} color="error" size="small" sx={{ fontWeight: 700 }} />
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
              <Grid size={{ xs: 12, sm: 6 }}>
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

              <Grid size={{ xs: 12, sm: 6 }}>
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
                gap: 1.5,
              }}
            >
              <Chip
                label={`รหัสทั้งหมดในไฟล์: ${previewMatchStats.total} Code`}
                size="small"
                sx={{ fontWeight: 700 }}
              />
              <Chip
                label={`Map ตรงกับ Manual Master: ${previewMatchStats.matched} Code`}
                size="small"
                color="success"
                sx={{ fontWeight: 700 }}
              />
              {previewMatchStats.unmatched > 0 && (
                <Chip
                  label={`ไม่พบใน Manual Master: ${previewMatchStats.unmatched} Code`}
                  size="small"
                  color="warning"
                  sx={{ fontWeight: 700 }}
                />
              )}
            </Box>

            {/* Preview Table */}
            <Box>
              <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 1 }}>
                ตัวอย่างผลการ Map 8 รายการแรก:
              </Typography>
              <TableContainer sx={{ maxHeight: 260, borderRadius: 0, border: '1px solid #e2e8f0' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Code จากระบบ Main</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ยอดที่แสดง (Main)</TableCell>
                      <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ผลการ Map กับ Manual Master</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {mappedPreviewItems.slice(0, 8).map((item, idx) => {
                      const codeKey = (item.itemCode || '').trim().toUpperCase();
                      const matchedMaster = masterLookupMap.get(codeKey);
                      return (
                        <TableRow key={idx} hover>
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
                              <Chip label="ไม่พบ Code นี้ใน Manual Master" color="warning" size="small" variant="outlined" sx={{ fontWeight: 600, height: 22 }} />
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
