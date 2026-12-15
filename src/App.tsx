import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  AppBar,
  Box,
  Container,
  CssBaseline,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography,
  ThemeProvider,
  Avatar,
  Chip,
  Paper,
  Grid,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Snackbar,
  Alert,
  alpha,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Tabs,
  Tab,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  InputAdornment,
  RadioGroup,
  Radio,
  FormControlLabel,
  Checkbox,
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import MenuOpenRoundedIcon from '@mui/icons-material/MenuOpenRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import StorageRoundedIcon from '@mui/icons-material/StorageRounded';
import TabletMacRoundedIcon from '@mui/icons-material/TabletMacRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import AccountCircleRoundedIcon from '@mui/icons-material/AccountCircleRounded';
import ManageAccountsRoundedIcon from '@mui/icons-material/ManageAccountsRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import DeleteForeverRoundedIcon from '@mui/icons-material/DeleteForeverRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import FilterAltOffRoundedIcon from '@mui/icons-material/FilterAltOffRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CalendarMonthRoundedIcon from '@mui/icons-material/CalendarMonthRounded';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';

import { theme } from './theme';
import type {
  MasterItem,
  ScanVerificationResult,
  EmployeeUser,
  HistoryClearAuditLog,
} from './types';
import { IPadScanner } from './components/IPadScanner';
import { MasterDataView } from './components/MasterDataView';
import { StockReconciliationView } from './components/StockReconciliationView';
import { MainSystemStockView } from './components/MainSystemStockView';
import { UserManagementView } from './components/UserManagementView';
import { UserGuideView } from './components/UserGuideView';
import { LoginScreen } from './components/LoginScreen';
import {
  fetchMasterItemsFromSupabase,
  fetchScanHistoryFromSupabase,
  fetchHistoryClearLogsFromSupabase,
  fetchEmployeeByEmployeeId,
  clearSupabaseScanLogs,
  SUPABASE_HISTORY_PERMISSION_LOG_SQL,
} from './lib/supabaseService';
import { isSupabaseConfigured } from './lib/supabaseClient';
import {
  exportScanHistoryToExcel,
  exportHistoryClearLogsToExcel,
  deduplicateLatestScanLogs,
} from './utils/excelParser';

const drawerWidth = 260;

type MenuTab = 'scan' | 'reconcile' | 'main_stock' | 'master' | 'history' | 'guide' | 'users';

export default function App() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [desktopOpen, setDesktopOpen] = useState(false); // ค่าเริ่มต้นปิดไว้ เพื่อให้ iPad มีพื้นที่เต็มจอ ไม่บีบ UI
  const [currentTab, setCurrentTab] = useState<MenuTab>('scan');

  // Employee Login Session Management
  const [currentUser, setCurrentUser] = useState<EmployeeUser | null>(() => {
    try {
      const saved = localStorage.getItem('cstd_auth_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const handleLoginSuccess = (user: EmployeeUser) => {
    setCurrentUser(user);
    if (user.role?.toLowerCase() !== 'admin' && currentTab === 'users') {
      setCurrentTab('scan');
    }
    try {
      localStorage.setItem('cstd_auth_user', JSON.stringify(user));
    } catch (e) {
      console.warn('Cannot persist user session:', e);
    }
    setToast({
      open: true,
      message: `ยินดีต้อนรับ ${user.fullName} (${user.employeeId})`,
      severity: 'success',
    });
  };

  const handleLogout = () => {
    if (window.confirm('คุณต้องการออกจากระบบหรือไม่?')) {
      setCurrentUser(null);
      setCurrentTab('scan');
      try {
        localStorage.removeItem('cstd_auth_user');
      } catch (e) {
        console.warn('Cannot clear user session:', e);
      }
      setToast({
        open: true,
        message: 'ออกจากระบบเรียบร้อยแล้ว',
        severity: 'info',
      });
    }
  };

  // Master Data ดึงจาก Supabase เป็นหลัก (ไม่บันทึกลง LocalStorage อีกต่อไป)
  const [masterItems, setMasterItems] = useState<MasterItem[]>([]);
  const [loadingMaster, setLoadingMaster] = useState(false);

  const [scanHistory, setScanHistory] = useState<ScanVerificationResult[]>([]);
  const [historyClearLogs, setHistoryClearLogs] = useState<HistoryClearAuditLog[]>([]);
  const [clearLogTableMissing, setClearLogTableMissing] = useState(false);
  const [historySubTab, setHistorySubTab] = useState<'scans' | 'clear_logs'>('scans');
  const [historySearch, setHistorySearch] = useState('');
  const [historyViewMode, setHistoryViewMode] = useState<'all' | 'latest'>('all');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'matched' | 'not_found'>('all');
  const [historyVerifierFilter, setHistoryVerifierFilter] = useState<string>('all');
  const [historyLocationFilter, setHistoryLocationFilter] = useState<string>('all');
  const [historyDateFrom, setHistoryDateFrom] = useState<string>('');
  const [historyDateTo, setHistoryDateTo] = useState<string>('');
  const [historySelectedDates, setHistorySelectedDates] = useState<string[]>([]);
  const [historyDateToAdd, setHistoryDateToAdd] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [historyDisplayLimit, setHistoryDisplayLimit] = useState<10 | 50 | 'all'>(50);

  // ตัวเลือกการ Export ประวัติการสแกน (ค่าเริ่มต้น = เฉพาะยอดล่าสุดของแต่ละ Code)
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportLatestOnly, setExportLatestOnly] = useState(true);
  const [exportUseFiltered, setExportUseFiltered] = useState(true);
  const [exportIncludeSystemDiff, setExportIncludeSystemDiff] = useState(true);
  const [exportIncludeVerifier, setExportIncludeVerifier] = useState(true);
  const [exportIncludeComment, setExportIncludeComment] = useState(true);

  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [clearReason, setClearReason] = useState('');
  const [copiedClearSql, setCopiedClearSql] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'warning' | 'error' | 'info' }>({
    open: false,
    message: '',
    severity: 'info',
  });

  const handleCurrentUserUpdated = useCallback((updatedUser: EmployeeUser) => {
    setCurrentUser(updatedUser);
    try {
      localStorage.setItem('cstd_auth_user', JSON.stringify(updatedUser));
    } catch (e) {
      console.warn('Cannot persist updated user session:', e);
    }
  }, []);

  // ฟังก์ชันดึงข้อมูล Master Data, ประวัติการสแกน และ Log การล้างประวัติจาก Supabase
  const loadDataFromSupabase = useCallback(async () => {
    if (!isSupabaseConfigured) return;

    setLoadingMaster(true);
    try {
      const [items, logs, clearLogsRes] = await Promise.all([
        fetchMasterItemsFromSupabase(),
        fetchScanHistoryFromSupabase(),
        fetchHistoryClearLogsFromSupabase(),
      ]);
      setMasterItems(items);
      setScanHistory(logs);
      setHistoryClearLogs(clearLogsRes.logs);
      setClearLogTableMissing(clearLogsRes.tableMissing);
    } catch (err: unknown) {
      console.warn('Could not fetch from Supabase on init:', err);
    } finally {
      setLoadingMaster(false);
    }
  }, []);

  // ซิงก์สิทธิ์ล่าสุด (เช่น canClearHistory / role) ของผู้ใช้ที่ Login ค้างไว้จาก Supabase
  useEffect(() => {
    if (!isSupabaseConfigured || !currentUser?.employeeId) return;
    let active = true;
    fetchEmployeeByEmployeeId(currentUser.employeeId)
      .then((fresh) => {
        if (!active || !fresh) return;
        if (
          fresh.canClearHistory !== currentUser.canClearHistory ||
          fresh.role !== currentUser.role ||
          fresh.fullName !== currentUser.fullName
        ) {
          handleCurrentUserUpdated(fresh);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentUser?.employeeId, currentUser?.canClearHistory, currentUser?.role, currentUser?.fullName, handleCurrentUserUpdated]);

  // โหลดข้อมูลจาก Supabase ทันทีเมื่อเปิดเว็บ
  useEffect(() => {
    loadDataFromSupabase();
  }, [loadDataFromSupabase]);

  const handleDrawerToggle = () => {
    // บน iPad / Tablet / Mobile (ต่ำกว่า md) ให้สลับ mobileOpen
    // บน Desktop จอใหญ่ (md ขึ้นไป) ให้สลับ desktopOpen
    if (window.innerWidth < 900) {
      setMobileOpen((prev) => !prev);
    } else {
      setDesktopOpen((prev) => !prev);
    }
  };

  const handleSelectTab = (tab: MenuTab) => {
    setCurrentTab(tab);
    setMobileOpen(false);
  };

  const handleScanResult = (result: ScanVerificationResult) => {
    setScanHistory((prev) => [result, ...prev]);

    // อัปเดตยอดนับจริงล่าสุดใน masterItems ทันที เพื่อให้หน้า Stock Reconciliation ตรงกัน
    const nowIso = new Date().toISOString();
    setMasterItems((prev) =>
      prev.map((m) => {
        const hasItemCode = Boolean(result.item?.itemCode);
        const matchByCode =
          hasItemCode &&
          m.itemCode &&
          m.itemCode.toLowerCase() === result.item!.itemCode.toLowerCase();
        const matchByBarcode =
          !hasItemCode &&
          Boolean(result.scannedCode) &&
          Boolean(m.barcode) &&
          m.barcode.toLowerCase() === result.scannedCode.toLowerCase();
        if (matchByCode || matchByBarcode) {
          return {
            ...m,
            ...(result.location !== undefined ? { location: result.location } : {}),
            lastScannedQty: result.quantity ?? 0,
            lastScannedAt: nowIso,
            lastComment: result.comment || '',
            lastVerifiedBy: result.verifiedBy || '',
          };
        }
        return m;
      })
    );

    setToast({
      open: true,
      message: result.message,
      severity: result.found ? 'success' : 'warning',
    });
  };

  const isAdmin = currentUser?.role?.toLowerCase() === 'admin';
  const canClearHistory =
    currentUser?.canClearHistory !== undefined
      ? currentUser.canClearHistory
      : isAdmin;

  const handleOpenClearHistoryDialog = () => {
    if (!canClearHistory) {
      setToast({
        open: true,
        message: 'บัญชีของคุณไม่มีสิทธิ์ล้างประวัติการสแกน กรุณาติดต่อ Admin เพื่อเปิดสิทธิ์',
        severity: 'error',
      });
      return;
    }
    setClearReason('');
    setClearDialogOpen(true);
  };

  const handleConfirmClearHistory = async () => {
    if (!canClearHistory) return;

    setClearingHistory(true);
    try {
      const res = await clearSupabaseScanLogs({
        employeeId: currentUser?.employeeId || 'UNKNOWN',
        fullName: currentUser?.fullName || 'ไม่ระบุผู้ดำเนินการ',
        role: currentUser?.role || 'operator',
        reason: clearReason.trim() || 'ล้างประวัติเพื่อเริ่มรอบตรวจนับใหม่',
        fallbackCount: scanHistory.length,
      });

      setScanHistory([]);
      setMasterItems((prev) =>
        prev.map((m) => ({
          ...m,
          lastScannedQty: undefined,
          lastScannedAt: undefined,
          lastComment: undefined,
          lastVerifiedBy: undefined,
        }))
      );
      setClearDialogOpen(false);
      setClearReason('');
      await loadDataFromSupabase();

      setToast({
        open: true,
        message: res.logSaved
          ? `ล้างประวัติการสแกน ${res.deletedCount.toLocaleString()} รายการ และบันทึก Log ผู้ดำเนินการเรียบร้อยแล้ว`
          : res.logWarning || `ล้างประวัติการสแกน ${res.deletedCount.toLocaleString()} รายการเรียบร้อยแล้ว`,
        severity: res.logSaved ? 'success' : 'warning',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setToast({
        open: true,
        message: msg,
        severity: 'error',
      });
    } finally {
      setClearingHistory(false);
    }
  };

  const totalFound = scanHistory.filter((i) => i.found).length;
  const totalNotFound = scanHistory.filter((i) => !i.found).length;

  // ตัวเลือกฟิลเตอร์ในหน้า Scan History
  const extractDateTag = (raw?: string): string => {
    if (!raw) return '';
    const match = raw.match(/\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : '';
  };

  const historyVerifierOptions = useMemo(() => {
    const set = new Set<string>();
    scanHistory.forEach((log) => {
      const v = (log.verifiedBy || '').trim();
      if (v) set.add(v);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [scanHistory]);

  const historyDateOptions = useMemo(() => {
    const set = new Set<string>();
    scanHistory.forEach((log) => {
      const d = extractDateTag(log.savedAt || log.scanTimestamp);
      if (d) set.add(d);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [scanHistory]);

  // Map สำหรับดึง Location ของแต่ละ Code จาก masterItems มาช่วยแสดงในประวัติสแกนด้วย
  const masterLocationLookup = useMemo(() => {
    const map = new Map<string, string>();
    masterItems.forEach((m) => {
      const loc = (m.location || '').trim();
      if (!loc) return;
      if (m.itemCode) map.set(m.itemCode.trim().toLowerCase(), loc);
      if (m.barcode) map.set(m.barcode.trim().toLowerCase(), loc);
    });
    return map;
  }, [masterItems]);

  const getHistoryItemLocation = useCallback(
    (log: ScanVerificationResult): string => {
      return (
        (log.location || '').trim() ||
        (log.item?.location || '').trim() ||
        masterLocationLookup.get((log.item?.itemCode || '').trim().toLowerCase()) ||
        masterLocationLookup.get((log.scannedCode || '').trim().toLowerCase()) ||
        ''
      );
    },
    [masterLocationLookup]
  );

  const historyLocationOptions = useMemo(() => {
    const set = new Set<string>();
    scanHistory.forEach((log) => {
      const loc = getHistoryItemLocation(log);
      if (loc) set.add(loc);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [scanHistory, getHistoryItemLocation]);

  const hasActiveHistoryFilter =
    historySearch.trim().length > 0 ||
    historyViewMode !== 'all' ||
    historyStatusFilter !== 'all' ||
    historyVerifierFilter !== 'all' ||
    historyLocationFilter !== 'all' ||
    historyDateFrom !== '' ||
    historyDateTo !== '' ||
    historySelectedDates.length > 0;

  const handleResetHistoryFilters = () => {
    setHistorySearch('');
    setHistoryViewMode('all');
    setHistoryStatusFilter('all');
    setHistoryVerifierFilter('all');
    setHistoryLocationFilter('all');
    setHistoryDateFrom('');
    setHistoryDateTo('');
    setHistorySelectedDates([]);
  };

  const handleAddHistoryDate = (dateStr?: string) => {
    const target = (dateStr ?? historyDateToAdd).trim();
    if (!target) return;
    setHistorySelectedDates((prev) =>
      prev.includes(target) ? prev : [...prev, target].sort((a, b) => b.localeCompare(a))
    );
  };

  const handleToggleHistoryDate = (dateStr: string) => {
    setHistorySelectedDates((prev) =>
      prev.includes(dateStr)
        ? prev.filter((d) => d !== dateStr)
        : [...prev, dateStr].sort((a, b) => b.localeCompare(a))
    );
  };

  // กรองตามคำค้นหา + สถานะ + ผู้บันทึก + วันที่ (รองรับทั้งช่วงวันที่ และเพิ่มเลือกได้หลายวัน)
  const baseFilteredScanHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const hasRange = Boolean(historyDateFrom || historyDateTo);
    const hasSpecificDates = historySelectedDates.length > 0;

    return scanHistory.filter((log) => {
      if (historyStatusFilter === 'matched' && !log.found) return false;
      if (historyStatusFilter === 'not_found' && log.found) return false;
      if (historyVerifierFilter !== 'all' && (log.verifiedBy || '').trim() !== historyVerifierFilter) {
        return false;
      }
      const resolvedLocation = getHistoryItemLocation(log);
      if (historyLocationFilter !== 'all' && resolvedLocation !== historyLocationFilter) {
        return false;
      }
      if (hasRange || hasSpecificDates) {
        const d = extractDateTag(log.savedAt || log.scanTimestamp);
        if (!d) return false;
        const matchSpecific = hasSpecificDates && historySelectedDates.includes(d);
        const matchRange =
          hasRange &&
          (!historyDateFrom || d >= historyDateFrom) &&
          (!historyDateTo || d <= historyDateTo);
        if (!matchSpecific && !matchRange) return false;
      }
      if (!q) return true;
      return (
        (log.scannedCode || '').toLowerCase().includes(q) ||
        (log.item?.itemCode || '').toLowerCase().includes(q) ||
        (log.item?.itemName || '').toLowerCase().includes(q) ||
        resolvedLocation.toLowerCase().includes(q) ||
        (log.verifiedBy || '').toLowerCase().includes(q) ||
        (log.comment || '').toLowerCase().includes(q)
      );
    });
  }, [
    scanHistory,
    historySearch,
    historyStatusFilter,
    historyVerifierFilter,
    historyLocationFilter,
    historyDateFrom,
    historyDateTo,
    historySelectedDates,
    getHistoryItemLocation,
  ]);

  const displayedScanHistory = useMemo(() => {
    const modeFiltered =
      historyViewMode === 'latest'
        ? deduplicateLatestScanLogs(baseFilteredScanHistory)
        : baseFilteredScanHistory;
    return historyDisplayLimit === 'all'
      ? modeFiltered
      : modeFiltered.slice(0, historyDisplayLimit);
  }, [baseFilteredScanHistory, historyViewMode, historyDisplayLimit]);

  const totalMatchingHistoryCount = useMemo(
    () =>
      historyViewMode === 'latest'
        ? deduplicateLatestScanLogs(baseFilteredScanHistory).length
        : baseFilteredScanHistory.length,
    [baseFilteredScanHistory, historyViewMode]
  );

  // ยอดเริ่มต้นสำหรับปุ่ม Export ด่วน (เฉพาะยอดล่าสุดของแต่ละ Code จากรายการที่กรองอยู่)
  const defaultExportLatestCount = useMemo(
    () => deduplicateLatestScanLogs(baseFilteredScanHistory).length,
    [baseFilteredScanHistory]
  );

  const exportTargetPool = exportUseFiltered ? baseFilteredScanHistory : scanHistory;
  const exportPreviewCount = useMemo(
    () =>
      exportLatestOnly
        ? deduplicateLatestScanLogs(exportTargetPool).length
        : exportTargetPool.length,
    [exportTargetPool, exportLatestOnly]
  );

  const handleQuickExportDefault = () => {
    const sourceLogs = baseFilteredScanHistory;
    const latestCount = deduplicateLatestScanLogs(sourceLogs).length;
    if (
      exportScanHistoryToExcel(sourceLogs, masterItems, {
        latestPerCodeOnly: true,
        includeSystemDiff: true,
        includeVerifier: true,
        includeComment: true,
      })
    ) {
      setToast({
        open: true,
        message: `ส่งออกยอดสแกนล่าสุดของแต่ละ Code (${latestCount.toLocaleString()} รายการ) เป็นไฟล์ Excel เรียบร้อยแล้ว`,
        severity: 'success',
      });
    }
  };

  const handleConfirmCustomExport = () => {
    const count = exportPreviewCount;
    if (
      exportScanHistoryToExcel(exportTargetPool, masterItems, {
        latestPerCodeOnly: exportLatestOnly,
        includeSystemDiff: exportIncludeSystemDiff,
        includeVerifier: exportIncludeVerifier,
        includeComment: exportIncludeComment,
      })
    ) {
      setExportDialogOpen(false);
      setToast({
        open: true,
        message: exportLatestOnly
          ? `ส่งออกยอดสแกนล่าสุดของแต่ละ Code (${count.toLocaleString()} รายการ) เรียบร้อยแล้ว`
          : `ส่งออกประวัติการสแกนทั้งหมดทุกรอบ (${count.toLocaleString()} รายการ) เรียบร้อยแล้ว`,
        severity: 'success',
      });
    }
  };

  const navMenuItems = [
    {
      id: 'scan' as MenuTab,
      label: 'iPad Scan Check',
      icon: <TabletMacRoundedIcon />,
      desc: 'สแกน Barcode ค้นหาใน Supabase',
    },
    {
      id: 'reconcile' as MenuTab,
      label: 'Stock Reconciliation',
      icon: <AssessmentRoundedIcon />,
      desc: 'เทียบยอดระบบหลัก vs นับจริง',
    },
    {
      id: 'main_stock' as MenuTab,
      label: 'Main System Stock',
      icon: <Inventory2RoundedIcon />,
      desc: 'ดูรายการและยอดจากระบบหลัก',
    },
    {
      id: 'master' as MenuTab,
      label: 'Manual Master',
      icon: <StorageRoundedIcon />,
      desc: 'ข้อมูลและยอดนับจริงยาและเวชภัณฑ์',
    },
    {
      id: 'history' as MenuTab,
      label: 'Scan History',
      icon: <HistoryRoundedIcon />,
      desc: 'ประวัติการสแกนตรวจสอบ',
    },
    {
      id: 'guide' as MenuTab,
      label: 'คู่มือการใช้งาน',
      icon: <MenuBookRoundedIcon />,
      desc: 'วิธีสแกน ค้นหา และส่งออกรายงาน',
    },
    ...(isAdmin
      ? [
          {
            id: 'users' as MenuTab,
            label: 'User Management',
            icon: <ManageAccountsRoundedIcon />,
            desc: 'จัดการพนักงานและสิทธิ์การใช้งาน',
          },
        ]
      : []),
  ];

  const drawerContent = (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', p: 2 }}>
      {/* Brand Header */}
      <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.75, px: 1.5, py: 2, mb: 1.5 }}>
        <Box
          component="img"
          src="/ram2-logo.png"
          alt="RAM2 Hospital Logo"
          sx={{
            height: 40,
            maxWidth: '100%',
            objectFit: 'contain',
            display: 'block',
          }}
        />
        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, pl: 0.25 }}>
          ระบบตรวจสอบยาและเวชภัณฑ์
        </Typography>
      </Box>

      {/* Nav List */}
      <List sx={{ px: 0.5 }}>
        {navMenuItems.map((item) => {
          const isSelected = currentTab === item.id;
          return (
            <ListItemButton
              key={item.id}
              selected={isSelected}
              onClick={() => handleSelectTab(item.id)}
              sx={{
                borderRadius: 3,
                mb: 1,
                py: 1.2,
                px: 2,
                transition: 'all 0.2s ease',
                bgcolor: isSelected ? alpha('#0284c7', 0.1) : 'transparent',
                color: isSelected ? 'primary.main' : 'text.primary',
                '&:hover': {
                  bgcolor: isSelected ? alpha('#0284c7', 0.15) : alpha('#000', 0.03),
                  transform: 'translateX(4px)',
                },
                '&.Mui-selected': {
                  bgcolor: alpha('#0284c7', 0.1),
                },
              }}
            >
              <ListItemIcon
                sx={{
                  minWidth: 38,
                  color: isSelected ? 'primary.main' : '#64748b',
                }}
              >
                {item.icon}
              </ListItemIcon>
              <ListItemText
                primary={
                  <Typography variant="body2" sx={{ fontWeight: isSelected ? 700 : 500, fontSize: '0.9rem' }}>
                    {item.label}
                  </Typography>
                }
                secondary={
                  <Typography variant="caption" sx={{ fontSize: '0.72rem', color: isSelected ? 'primary.light' : 'text.secondary' }}>
                    {item.desc}
                  </Typography>
                }
              />
            </ListItemButton>
          );
        })}
      </List>

      {/* Bottom Master Stats & User Session */}
      <Box sx={{ mt: 'auto', p: 2, borderRadius: 3, bgcolor: '#f1f5f9', border: '1px solid #e2e8f0' }}>
        {currentUser && (
          <Box sx={{ mb: 1.5, pb: 1.5, borderBottom: '1px dashed #cbd5e1' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <AccountCircleRoundedIcon sx={{ color: 'primary.main', fontSize: 20 }} />
              <Typography variant="caption" sx={{ fontWeight: 800, color: '#0f172a' }}>
                ผู้ใช้งานปัจจุบัน
              </Typography>
            </Box>
            <Typography variant="body2" sx={{ fontWeight: 700, color: 'primary.main', mt: 0.3 }}>
              {currentUser.fullName}
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b', display: 'block' }}>
              รหัส: {currentUser.employeeId} {currentUser.department ? `(${currentUser.department})` : ''}
            </Typography>
          </Box>
        )}

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
          <StorageRoundedIcon sx={{ fontSize: 18, color: 'primary.main' }} />
          <Typography variant="caption" sx={{ fontWeight: 800, color: '#1e293b' }}>
            Supabase Cloud Database
          </Typography>
        </Box>
        <Typography variant="body2" sx={{ fontWeight: 700, color: 'primary.main' }}>
          {masterItems.length} รายการบน Cloud
        </Typography>
        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.5, fontSize: '0.7rem' }}>
          iPad สแกนและจับคู่ข้อมูลผ่าน Supabase โดยตรง
        </Typography>
      </Box>
    </Box>
  );

  // ถ้ายังไม่ได้เข้าสู่ระบบ ให้แสดงหน้าจอ LoginScreen ก่อนใช้งาน
  if (!currentUser) {
    return (
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <LoginScreen onLoginSuccess={handleLoginSuccess} />
        <Snackbar
          open={toast.open}
          autoHideDuration={3000}
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        >
          <Alert severity={toast.severity} sx={{ borderRadius: 3, fontWeight: 700 }}>
            {toast.message}
          </Alert>
        </Snackbar>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-gradient)' }}>
        {/* Top AppBar (รองรับ Safe-Area บน iPad / iPhone ไม่ให้ชิดขอบบนเกินไป) */}
        <AppBar
          position="fixed"
          elevation={0}
          sx={{
            zIndex: (th) => th.zIndex.drawer + 1,
            bgcolor: 'rgba(255, 255, 255, 0.92)',
            backdropFilter: 'blur(16px)',
            borderBottom: '1px solid rgba(226, 232, 240, 0.85)',
            color: '#0f172a',
            pt: {
              xs: 'calc(env(safe-area-inset-top, 0px) + 6px)',
              sm: 'calc(env(safe-area-inset-top, 0px) + 12px)',
              md: 'calc(env(safe-area-inset-top, 0px) + 6px)',
            },
            pb: { xs: 0.5, sm: 0.75, md: 0.5 },
          }}
        >
          <Toolbar
            sx={{
              px: { xs: 1.25, sm: 2.5 },
              minHeight: { xs: 52, sm: 60 },
              gap: { xs: 0.5, sm: 1 },
            }}
          >
            <Tooltip title="เปิด/ปิด เมนูนำทาง">
              <IconButton
                color="inherit"
                edge="start"
                onClick={handleDrawerToggle}
                sx={{
                  mr: { xs: 0.5, sm: 1.5 },
                  borderRadius: '10px',
                  bgcolor: alpha('#0284c7', 0.08),
                  color: 'primary.main',
                  transition: 'all 0.2s',
                  '&:hover': {
                    bgcolor: alpha('#0284c7', 0.16),
                  },
                }}
              >
                {desktopOpen ? <MenuOpenRoundedIcon /> : <MenuIcon />}
              </IconButton>
            </Tooltip>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.75, sm: 1.5 }, flexGrow: 1, minWidth: 0 }}>
              <Box
                component="img"
                src="/ram2-logo.png"
                alt="RAM2 Hospital Logo"
                sx={{
                  height: { xs: 24, sm: 32 },
                  maxWidth: { xs: 108, sm: 150 },
                  width: 'auto',
                  objectFit: 'contain',
                  flexShrink: 0,
                  display: 'block',
                }}
              />
              <Divider
                orientation="vertical"
                flexItem
                sx={{ display: { xs: 'none', sm: 'block' }, my: 0.75, borderColor: '#cbd5e1' }}
              />
              <Typography
                variant="h6"
                noWrap
                sx={{
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  display: { xs: 'none', sm: 'block' },
                  fontSize: { sm: '0.95rem', md: '1.1rem' },
                  color: '#334155',
                }}
              >
                Medicine & Supply Verification
              </Typography>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.6, sm: 1 }, flexShrink: 0 }}>
              <Tooltip title="คู่มือการใช้งาน (User Guide)">
                <IconButton
                  color="primary"
                  size="small"
                  onClick={() => handleSelectTab('guide')}
                  sx={{
                    borderRadius: '10px',
                    bgcolor: currentTab === 'guide' ? alpha('#0284c7', 0.18) : alpha('#0284c7', 0.08),
                    '&:hover': { bgcolor: alpha('#0284c7', 0.16) },
                  }}
                >
                  <MenuBookRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="จำนวน Master Data บน Supabase Cloud">
                <Chip
                  label={`DB: ${masterItems.length}`}
                  color="primary"
                  size="small"
                  sx={{
                    fontWeight: 700,
                    fontSize: { xs: '0.68rem', sm: '0.78rem' },
                    height: { xs: 26, sm: 28 },
                    '& .MuiChip-label': { px: { xs: 1, sm: 1.25 } },
                  }}
                />
              </Tooltip>
              {currentUser && (
                <Chip
                  avatar={<Avatar sx={{ bgcolor: 'secondary.main', color: '#fff' }}>{currentUser.fullName.charAt(0)}</Avatar>}
                  label={`${currentUser.employeeId}`}
                  color="secondary"
                  size="small"
                  variant="outlined"
                  sx={{ fontWeight: 700, display: { xs: 'none', sm: 'inline-flex' } }}
                />
              )}
              <Tooltip title="ออกจากระบบ (Logout)">
                <IconButton
                  color="error"
                  size="small"
                  onClick={handleLogout}
                  sx={{
                    borderRadius: '10px',
                    bgcolor: alpha('#ef4444', 0.08),
                    '&:hover': { bgcolor: alpha('#ef4444', 0.16) },
                  }}
                >
                  <LogoutRoundedIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>
          </Toolbar>
        </AppBar>

        {/* Sidebar Navigation */}
        <Box
          component="nav"
          sx={{
            width: { md: desktopOpen ? drawerWidth : 0 },
            flexShrink: { md: 0 },
            transition: 'width 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
          }}
        >
          {/* Mobile & iPad Drawer (Drawer แบบเลื่อนทับ ไม่กินพื้นที่หน้าจอถาวร) */}
          <Drawer
            variant="temporary"
            open={mobileOpen}
            onClose={() => setMobileOpen(false)}
            ModalProps={{ keepMounted: true }}
            sx={{
              display: { xs: 'block', md: 'none' },
              '& .MuiDrawer-paper': {
                boxSizing: 'border-box',
                width: drawerWidth,
                bgcolor: '#ffffff',
                borderRight: '1px solid #e2e8f0',
                pt: 'calc(env(safe-area-inset-top, 0px) + 8px)',
                pb: 'env(safe-area-inset-bottom, 0px)',
              },
            }}
          >
            {drawerContent}
          </Drawer>

          {/* Desktop Collapsible Drawer (สำหรับจอคอมพิวเตอร์กว้าง 900px ขึ้นไป) */}
          <Drawer
            variant="persistent"
            open={desktopOpen}
            sx={{
              display: { xs: 'none', md: 'block' },
              '& .MuiDrawer-paper': {
                boxSizing: 'border-box',
                width: drawerWidth,
                bgcolor: 'rgba(255, 255, 255, 0.95)',
                backdropFilter: 'blur(12px)',
                borderRight: '1px solid rgba(226, 232, 240, 0.8)',
                transition: 'transform 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
              },
            }}
          >
            <Toolbar />
            {drawerContent}
          </Drawer>
        </Box>

        {/* Main Content Workspace */}
        <Box
          component="main"
          sx={{
            flexGrow: 1,
            width: { xs: '100%', md: desktopOpen ? `calc(100% - ${drawerWidth}px)` : '100%' },
            maxWidth: '100%',
            overflowX: 'hidden',
            px: { xs: 1.25, sm: 2.5, md: 3.5 },
            pt: {
              xs: 'calc(env(safe-area-inset-top, 0px) + 74px)',
              sm: 'calc(env(safe-area-inset-top, 0px) + 92px)',
              md: 'calc(env(safe-area-inset-top, 0px) + 88px)',
            },
            pb: {
              xs: 'calc(env(safe-area-inset-bottom, 0px) + 24px)',
              sm: 3.5,
            },
            transition: 'width 0.25s cubic-bezier(0.4, 0, 0.2, 1), margin 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            minWidth: 0,
          }}
        >
          <Container maxWidth="xl" disableGutters>

            {/* TAB 1: IPAD SCAN CHECK (SEARCH IN SUPABASE) */}
            {currentTab === 'scan' && (
              <>
                {/* Stats Bar - Compact & Mobile-friendly */}
                <Grid container spacing={1.5} sx={{ mb: 2 }}>
                  <Grid size={{ xs: 6, sm: 6 }}>
                    <Paper
                      elevation={0}
                      sx={{
                        p: { xs: 1.5, sm: 2 },
                        borderRadius: 3,
                        border: '1px solid rgba(16, 185, 129, 0.25)',
                        background: 'linear-gradient(135deg, #ffffff 0%, #f0fdf4 100%)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <Box>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#059669', fontSize: { xs: '0.72rem', sm: '0.8rem' } }}>
                          MATCHED (ตรวจพบ)
                        </Typography>
                        <Typography variant="h5" sx={{ fontWeight: 800, color: '#065f46', mt: 0.3 }}>
                          {totalFound}
                        </Typography>
                      </Box>
                      <CheckCircleRoundedIcon sx={{ fontSize: { xs: 28, sm: 34 }, color: '#10b981' }} />
                    </Paper>
                  </Grid>

                  <Grid size={{ xs: 6, sm: 6 }}>
                    <Paper
                      elevation={0}
                      sx={{
                        p: { xs: 1.5, sm: 2 },
                        borderRadius: 3,
                        border: '1px solid rgba(100, 116, 139, 0.2)',
                        background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <Box>
                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569', fontSize: { xs: '0.72rem', sm: '0.8rem' } }}>
                          NOT FOUND (ไม่พบ)
                        </Typography>
                        <Typography variant="h5" sx={{ fontWeight: 800, color: '#334155', mt: 0.3 }}>
                          {totalNotFound}
                        </Typography>
                      </Box>
                      <WarningAmberRoundedIcon sx={{ fontSize: { xs: 28, sm: 34 }, color: '#64748b' }} />
                    </Paper>
                  </Grid>
                </Grid>

                {/* iPad Scanner View */}
                <IPadScanner
                  masterItems={masterItems}
                  onScanResult={handleScanResult}
                  currentUser={currentUser}
                />

                {/* Recent Scan History */}
                {scanHistory.length > 0 && (
                  <Paper
                    elevation={0}
                    sx={{
                      borderRadius: 0,
                      p: 2.5,
                      border: '1px solid rgba(226, 232, 240, 0.8)',
                      bgcolor: '#ffffff',
                    }}
                  >
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, flexWrap: 'wrap', gap: 1 }}>
                      <Typography variant="h6" sx={{ fontWeight: 800 }}>
                        รายการที่เพิ่งบันทึกตรวจสอบล่าสุด
                      </Typography>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Button
                          size="small"
                          variant="outlined"
                          color="success"
                          startIcon={<FileDownloadRoundedIcon />}
                          onClick={() => {
                            if (exportScanHistoryToExcel(scanHistory, masterItems)) {
                              setToast({
                                open: true,
                                message: `ส่งออกประวัติการสแกน ${scanHistory.length} รายการเป็น Excel เรียบร้อยแล้ว`,
                                severity: 'success',
                              });
                            }
                          }}
                          sx={{ borderRadius: 1.5, fontWeight: 700 }}
                        >
                          Export Excel
                        </Button>
                        <Button
                          size="small"
                          onClick={() => setCurrentTab('history')}
                          endIcon={<ArrowForwardRoundedIcon />}
                        >
                          ดูทั้งหมด
                        </Button>
                      </Box>
                    </Box>

                    <TableContainer sx={{ borderRadius: 0, border: '1px solid #e2e8f0' }}>
                      <Table size="small">
                        <TableHead sx={{ bgcolor: '#f8fafc' }}>
                          <TableRow>
                            <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Time Stamp (เวลาบันทึก)</TableCell>
                            <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>BARCODE</TableCell>
                            <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Code (รหัส)</TableCell>
                            <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Name (ชื่อยา / เวชภัณฑ์)</TableCell>
                            <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>จำนวน</TableCell>
                            <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ผู้บันทึก</TableCell>
                            <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>คอมเมนต์ / หมายเหตุ</TableCell>
                            <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>สถานะ</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {scanHistory.slice(0, 5).map((log, index) => (
                            <TableRow key={index} hover>
                              <TableCell sx={{ color: '#0284c7', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                {log.savedAt || log.scanTimestamp}
                              </TableCell>
                              <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace', color: log.scannedCode ? 'inherit' : '#94a3b8' }}>
                                {log.scannedCode || '-'}
                              </TableCell>
                              <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace' }}>
                                {log.item?.itemCode || '-'}
                              </TableCell>
                              <TableCell sx={{ fontWeight: 600 }}>
                                {log.item ? log.item.itemName : '(ไม่พบใน Supabase)'}
                              </TableCell>
                              <TableCell align="center">
                                <Chip
                                  label={`${log.quantity !== undefined ? log.quantity : 0} ${log.item?.unitName || ''}`}
                                  size="small"
                                  color="primary"
                                  sx={{ fontWeight: 700 }}
                                />
                              </TableCell>
                              <TableCell sx={{ fontWeight: 600, color: log.verifiedBy ? '#0369a1' : '#94a3b8', whiteSpace: 'nowrap' }}>
                                {log.verifiedBy || '-'}
                              </TableCell>
                              <TableCell sx={{ color: log.comment ? '#334155' : '#94a3b8' }}>
                                {log.comment || '-'}
                              </TableCell>
                              <TableCell align="center">
                                <Chip
                                  label={log.found ? 'MATCHED' : 'NOT FOUND'}
                                  size="small"
                                  sx={{
                                    fontWeight: 700,
                                    fontSize: '0.75rem',
                                    bgcolor: log.found ? alpha('#10b981', 0.12) : alpha('#64748b', 0.12),
                                    color: log.found ? '#059669' : '#475569',
                                  }}
                                />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </Paper>
                )}
              </>
            )}

            {/* TAB 2: STOCK RECONCILIATION & VARIANCE */}
            {currentTab === 'reconcile' && (
              <StockReconciliationView
                masterItems={masterItems}
                onRefreshData={loadDataFromSupabase}
                isLoading={loadingMaster}
              />
            )}

            {/* TAB 2.5: MAIN SYSTEM STOCK */}
            {currentTab === 'main_stock' && (
              <MainSystemStockView
                masterItems={masterItems}
                onRefreshData={loadDataFromSupabase}
                isLoading={loadingMaster}
                currentUser={currentUser}
              />
            )}

            {/* TAB 3: SUPABASE MASTER DATA */}
            {currentTab === 'master' && (
              <MasterDataView
                masterItems={masterItems}
                onRefreshFromSupabase={loadDataFromSupabase}
                isLoading={loadingMaster}
                currentUser={currentUser}
              />
            )}

            {/* TAB 4: SCAN HISTORY */}
            {currentTab === 'history' && (
              <Paper
                elevation={0}
                sx={{
                  borderRadius: 0,
                  border: '1px solid rgba(226, 232, 240, 0.8)',
                  bgcolor: '#ffffff',
                  p: { xs: 2, sm: 3 },
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: { xs: 'flex-start', sm: 'center' },
                    flexDirection: { xs: 'column', sm: 'row' },
                    flexWrap: 'wrap',
                    gap: 2,
                    mb: 3,
                  }}
                >
                  <Box>
                    <Typography variant="h5" sx={{ fontWeight: 800 }}>
                      Scan Verification Audit Logs
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      ประวัติการยิง Barcode สินค้าเปรียบเทียบกับข้อมูลบน Supabase Database ทั้งหมด ({scanHistory.length} รายการ)
                    </Typography>
                  </Box>

                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                      {historySubTab === 'scans' ? (
                        <>
                          <Button
                            variant="contained"
                            color="success"
                            startIcon={<FileDownloadRoundedIcon />}
                            disabled={defaultExportLatestCount === 0}
                            onClick={handleQuickExportDefault}
                            sx={{
                              borderRadius: '10px',
                              fontWeight: 700,
                              boxShadow: '0 4px 14px rgba(16, 185, 129, 0.25)',
                            }}
                          >
                            Export Excel (ยอดล่าสุด {defaultExportLatestCount.toLocaleString()})
                          </Button>
                          <Button
                            variant="outlined"
                            color="success"
                            startIcon={<TuneRoundedIcon />}
                            disabled={scanHistory.length === 0}
                            onClick={() => setExportDialogOpen(true)}
                            sx={{
                              borderRadius: '10px',
                              fontWeight: 700,
                            }}
                          >
                            ตัวเลือก Export
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="contained"
                          color="success"
                          startIcon={<FileDownloadRoundedIcon />}
                          disabled={historyClearLogs.length === 0}
                          onClick={() => {
                            if (exportHistoryClearLogsToExcel(historyClearLogs)) {
                              setToast({
                                open: true,
                                message: `ส่งออก Log การล้างประวัติ ${historyClearLogs.length} รายการเป็นไฟล์ Excel เรียบร้อยแล้ว`,
                                severity: 'success',
                              });
                            }
                          }}
                          sx={{
                            borderRadius: 1.5,
                            fontWeight: 700,
                            boxShadow: '0 4px 14px rgba(16, 185, 129, 0.25)',
                          }}
                        >
                          Export Log การล้างประวัติ ({historyClearLogs.length})
                        </Button>
                      )}

                      <Button
                        variant="outlined"
                        startIcon={<RefreshRoundedIcon />}
                        onClick={loadDataFromSupabase}
                        disabled={loadingMaster}
                        sx={{ borderRadius: 1.5 }}
                      >
                        รีเฟรช
                      </Button>

                      {canClearHistory &&
                        (scanHistory.length > 0 || masterItems.some((m) => m.lastScannedQty !== undefined)) && (
                          <Button
                            variant="outlined"
                            color="error"
                            startIcon={<DeleteForeverRoundedIcon />}
                            onClick={handleOpenClearHistoryDialog}
                            disabled={clearingHistory}
                            sx={{ borderRadius: 1.5, fontWeight: 700 }}
                          >
                            {clearingHistory ? 'กำลังล้างข้อมูล...' : 'ล้างประวัติการสแกน'}
                          </Button>
                        )}
                    </Box>
                  </Box>

                  {/* แถบสลับระหว่างประวัติการสแกน vs Log การล้างประวัติ */}
                  <Box sx={{ borderBottom: '1px solid #e2e8f0', mb: 2.5 }}>
                    <Tabs
                      value={historySubTab}
                      onChange={(_, val: 'scans' | 'clear_logs') => setHistorySubTab(val)}
                      sx={{ minHeight: 42 }}
                    >
                      <Tab
                        value="scans"
                        icon={<HistoryRoundedIcon fontSize="small" />}
                        iconPosition="start"
                        label={`ประวัติการสแกน (${scanHistory.length.toLocaleString()})`}
                        sx={{ fontWeight: 700, textTransform: 'none', minHeight: 42 }}
                      />
                      <Tab
                        value="clear_logs"
                        icon={<ReceiptLongRoundedIcon fontSize="small" />}
                        iconPosition="start"
                        label={`Log การล้างประวัติ (${historyClearLogs.length.toLocaleString()})`}
                        sx={{ fontWeight: 700, textTransform: 'none', minHeight: 42 }}
                      />
                    </Tabs>
                  </Box>

                  {historySubTab === 'scans' ? (
                    <Box>
                      {/* แถบค้นหาและฟิลเตอร์สำหรับหน้า Scan History */}
                      <Box
                        sx={{
                          p: 2,
                          mb: 2,
                          bgcolor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 1.5,
                        }}
                      >
                        <Box
                          sx={{
                            display: 'grid',
                            gridTemplateColumns: {
                              xs: '1fr',
                              sm: '1fr 1fr',
                              lg: '2fr 1.2fr 1fr 1.15fr 1.15fr',
                            },
                            gap: 1.5,
                            alignItems: 'center',
                          }}
                        >
                          <TextField
                            size="small"
                            fullWidth
                            placeholder="ค้นหา Barcode, Code, ชื่อยา/เวชภัณฑ์, Location, ผู้บันทึก หรือหมายเหตุ..."
                            value={historySearch}
                            onChange={(e) => setHistorySearch(e.target.value)}
                            slotProps={{
                              input: {
                                startAdornment: (
                                  <InputAdornment position="start">
                                    <SearchRoundedIcon fontSize="small" color="action" />
                                  </InputAdornment>
                                ),
                                endAdornment: historySearch ? (
                                  <InputAdornment position="end">
                                    <IconButton size="small" onClick={() => setHistorySearch('')}>
                                      <CloseRoundedIcon fontSize="small" />
                                    </IconButton>
                                  </InputAdornment>
                                ) : undefined,
                                sx: { bgcolor: '#ffffff', borderRadius: '8px' },
                              },
                            }}
                          />

                          <FormControl size="small" fullWidth>
                            <InputLabel>โหมดแสดงรายการ</InputLabel>
                            <Select
                              value={historyViewMode}
                              label="โหมดแสดงรายการ"
                              onChange={(e) => setHistoryViewMode(e.target.value as 'all' | 'latest')}
                              sx={{ bgcolor: '#ffffff', borderRadius: '8px' }}
                            >
                              <MenuItem value="all">แสดงทั้งหมดทุกรอบ ({baseFilteredScanHistory.length})</MenuItem>
                              <MenuItem value="latest">เฉพาะยอดล่าสุดของแต่ละ Code ({defaultExportLatestCount})</MenuItem>
                            </Select>
                          </FormControl>

                          <FormControl size="small" fullWidth>
                            <InputLabel>สถานะ</InputLabel>
                            <Select
                              value={historyStatusFilter}
                              label="สถานะ"
                              onChange={(e) => setHistoryStatusFilter(e.target.value as 'all' | 'matched' | 'not_found')}
                              sx={{ bgcolor: '#ffffff', borderRadius: '8px' }}
                            >
                              <MenuItem value="all">ทุกสถานะ</MenuItem>
                              <MenuItem value="matched">MATCHED (พบข้อมูล)</MenuItem>
                              <MenuItem value="not_found">NOT FOUND (ไม่พบ)</MenuItem>
                            </Select>
                          </FormControl>

                          <FormControl size="small" fullWidth>
                            <InputLabel>ผู้บันทึก</InputLabel>
                            <Select
                              value={historyVerifierFilter}
                              label="ผู้บันทึก"
                              onChange={(e) => setHistoryVerifierFilter(e.target.value)}
                              sx={{ bgcolor: '#ffffff', borderRadius: '8px' }}
                            >
                              <MenuItem value="all">ผู้บันทึกทุกคน ({historyVerifierOptions.length})</MenuItem>
                              {historyVerifierOptions.map((v) => (
                                <MenuItem key={v} value={v}>
                                  {v}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>

                          <FormControl size="small" fullWidth>
                            <InputLabel>Location</InputLabel>
                            <Select
                              value={historyLocationFilter}
                              label="Location"
                              onChange={(e) => setHistoryLocationFilter(e.target.value)}
                              sx={{ bgcolor: '#ffffff', borderRadius: '8px' }}
                            >
                              <MenuItem value="all">ทุก Location ({historyLocationOptions.length})</MenuItem>
                              {historyLocationOptions.map((loc) => (
                                <MenuItem key={loc} value={loc}>
                                  {loc}
                                </MenuItem>
                              ))}
                            </Select>
                          </FormControl>
                        </Box>

                        {/* แถวกรองวันที่: เลือกช่วงวันที่ (ตั้งแต่-ถึง) และ/หรือ เพิ่มเลือกได้หลายวัน */}
                        <Box
                          sx={{
                            pt: 1.25,
                            borderTop: '1px dashed #cbd5e1',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 1.25,
                          }}
                        >
                          <Box
                            sx={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              gap: 1.25,
                            }}
                          >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: '#334155' }}>
                              <CalendarMonthRoundedIcon fontSize="small" color="primary" />
                              <Typography variant="caption" sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>
                                กรองวันที่บันทึก:
                              </Typography>
                            </Box>

                            <TextField
                              size="small"
                              type="date"
                              label="ตั้งแต่วันที่"
                              value={historyDateFrom}
                              onChange={(e) => setHistoryDateFrom(e.target.value)}
                              slotProps={{ inputLabel: { shrink: true } }}
                              sx={{
                                width: { xs: '100%', sm: 165 },
                                '& .MuiOutlinedInput-root': { bgcolor: '#ffffff', borderRadius: '8px' },
                              }}
                            />

                            <TextField
                              size="small"
                              type="date"
                              label="ถึงวันที่"
                              value={historyDateTo}
                              onChange={(e) => setHistoryDateTo(e.target.value)}
                              slotProps={{ inputLabel: { shrink: true } }}
                              sx={{
                                width: { xs: '100%', sm: 165 },
                                '& .MuiOutlinedInput-root': { bgcolor: '#ffffff', borderRadius: '8px' },
                              }}
                            />

                            <Divider orientation="vertical" flexItem sx={{ display: { xs: 'none', md: 'block' }, my: 0.5 }} />

                            {/* เพิ่มวันที่เฉพาะเจาะจงได้หลายวัน */}
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                              <TextField
                                size="small"
                                type="date"
                                label="เลือกเพิ่มหลายวัน"
                                value={historyDateToAdd}
                                onChange={(e) => setHistoryDateToAdd(e.target.value)}
                                slotProps={{ inputLabel: { shrink: true } }}
                                sx={{
                                  width: 165,
                                  '& .MuiOutlinedInput-root': { bgcolor: '#ffffff', borderRadius: '8px' },
                                }}
                              />
                              <Button
                                size="small"
                                variant="contained"
                                color="primary"
                                startIcon={<AddRoundedIcon />}
                                disabled={!historyDateToAdd}
                                onClick={() => handleAddHistoryDate()}
                                sx={{ borderRadius: '8px', height: 40, fontWeight: 700, whiteSpace: 'nowrap' }}
                              >
                                เพิ่มวัน
                              </Button>
                            </Box>

                            {/* ปุ่มด่วนเลือกวัน */}
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                              <Button
                                size="small"
                                variant="outlined"
                                onClick={() => {
                                  const today = new Date().toISOString().split('T')[0];
                                  handleAddHistoryDate(today);
                                }}
                                sx={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.75rem', py: 0.5 }}
                              >
                                + วันนี้
                              </Button>
                              <Button
                                size="small"
                                variant="outlined"
                                onClick={() => {
                                  const end = new Date();
                                  const start = new Date();
                                  start.setDate(end.getDate() - 6);
                                  setHistoryDateFrom(start.toISOString().split('T')[0]);
                                  setHistoryDateTo(end.toISOString().split('T')[0]);
                                }}
                                sx={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.75rem', py: 0.5 }}
                              >
                                7 วันล่าสุด
                              </Button>
                              {(historyDateFrom || historyDateTo || historySelectedDates.length > 0) && (
                                <Button
                                  size="small"
                                  color="inherit"
                                  onClick={() => {
                                    setHistoryDateFrom('');
                                    setHistoryDateTo('');
                                    setHistorySelectedDates([]);
                                  }}
                                  sx={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.75rem', color: '#64748b' }}
                                >
                                  ล้างวันที่
                                </Button>
                              )}
                            </Box>
                          </Box>

                          {/* แสดงวันที่มีประวัติอยู่แล้ว (คลิกเพิ่ม/เอาออกได้ทันที) + วันที่เพิ่มเข้ามา */}
                          {(historySelectedDates.length > 0 || historyDateOptions.length > 0) && (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                              {historySelectedDates.length > 0 && (
                                <>
                                  <Typography variant="caption" sx={{ fontWeight: 700, color: '#0369a1' }}>
                                    วันที่เลือกไว้ ({historySelectedDates.length}):
                                  </Typography>
                                  {historySelectedDates.map((d) => (
                                    <Chip
                                      key={`sel-${d}`}
                                      size="small"
                                      color="primary"
                                      label={d}
                                      onDelete={() => handleToggleHistoryDate(d)}
                                      sx={{ fontWeight: 700, fontFamily: 'monospace' }}
                                    />
                                  ))}
                                </>
                              )}

                              {historyDateOptions.filter((d) => !historySelectedDates.includes(d)).length > 0 && (
                                <>
                                  <Typography variant="caption" sx={{ fontWeight: 600, color: '#64748b', ml: historySelectedDates.length > 0 ? 1 : 0 }}>
                                    วันที่มีข้อมูลในระบบ (คลิกเพื่อเพิ่ม):
                                  </Typography>
                                  {historyDateOptions
                                    .filter((d) => !historySelectedDates.includes(d))
                                    .slice(0, 7)
                                    .map((d) => (
                                      <Chip
                                        key={`avail-${d}`}
                                        size="small"
                                        variant="outlined"
                                        icon={<AddRoundedIcon sx={{ fontSize: 15 }} />}
                                        label={d}
                                        onClick={() => handleAddHistoryDate(d)}
                                        sx={{
                                          fontWeight: 600,
                                          fontFamily: 'monospace',
                                          bgcolor: '#ffffff',
                                          cursor: 'pointer',
                                        }}
                                      />
                                    ))}
                                </>
                              )}
                            </Box>
                          )}
                        </Box>

                        {/* แถวจำนวนการแสดงผล & ปุ่มล้างตัวกรอง */}
                        <Box
                          sx={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 1,
                          }}
                        >
                          <Typography variant="caption" sx={{ color: '#475569', fontWeight: 600 }}>
                            กำลังแสดง <strong>{displayedScanHistory.length.toLocaleString()}</strong> จาก{' '}
                            <strong>{totalMatchingHistoryCount.toLocaleString()}</strong> รายการ
                            {historyViewMode === 'latest' ? ' (เฉพาะยอดล่าสุดของแต่ละ Code)' : ' (รวมประวัติทุกรอบ)'}
                          </Typography>

                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b' }}>
                              แสดง:
                            </Typography>
                            {([10, 50, 'all'] as const).map((limitOpt) => (
                              <Button
                                key={String(limitOpt)}
                                size="small"
                                variant={historyDisplayLimit === limitOpt ? 'contained' : 'outlined'}
                                onClick={() => setHistoryDisplayLimit(limitOpt)}
                                sx={{
                                  borderRadius: '8px',
                                  minWidth: 0,
                                  px: 1.25,
                                  py: 0.3,
                                  fontWeight: 700,
                                  fontSize: '0.75rem',
                                }}
                              >
                                {limitOpt === 'all' ? 'ทั้งหมด' : `${limitOpt} รายการแรก`}
                              </Button>
                            ))}

                            {hasActiveHistoryFilter && (
                              <Button
                                size="small"
                                variant="outlined"
                                color="warning"
                                startIcon={<FilterAltOffRoundedIcon fontSize="small" />}
                                onClick={handleResetHistoryFilters}
                                sx={{ borderRadius: '8px', fontWeight: 700, fontSize: '0.75rem', py: 0.3 }}
                              >
                                ล้างตัวกรอง
                              </Button>
                            )}
                          </Box>
                        </Box>
                      </Box>

                      <TableContainer sx={{ borderRadius: 0, border: '1px solid #e2e8f0' }}>
                        <Table>
                          <TableHead sx={{ bgcolor: '#f8fafc' }}>
                            <TableRow>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Time Stamp (เวลาบันทึก)</TableCell>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>BARCODE ที่สแกน</TableCell>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Code (รหัส)</TableCell>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Name (ชื่อยา / เวชภัณฑ์)</TableCell>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>Location</TableCell>
                              <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>จำนวน</TableCell>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ผู้บันทึก</TableCell>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>คอมเมนต์ / หมายเหตุ</TableCell>
                              <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>สถานะ</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {displayedScanHistory.length === 0 ? (
                              <TableRow>
                                <TableCell colSpan={9} align="center" sx={{ py: 6 }}>
                                  <Typography variant="body1" color="text.secondary">
                                    {scanHistory.length === 0
                                      ? 'ยังไม่มีประวัติการสแกน — เปิดแท็บ "iPad Scan Check" เพื่อเริ่มสแกน Barcode'
                                      : 'ไม่พบประวัติการสแกนที่ตรงกับคำค้นหาหรือตัวกรองที่เลือก'}
                                  </Typography>
                                </TableCell>
                              </TableRow>
                            ) : (
                              displayedScanHistory.map((item, idx) => (
                                <TableRow key={`${item.scannedCode}-${item.savedAt || idx}-${idx}`} hover>
                                  <TableCell sx={{ color: '#0284c7', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                    {item.savedAt || item.scanTimestamp}
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 800, fontFamily: 'monospace', color: item.scannedCode ? 'primary.main' : '#94a3b8' }}>
                                    {item.scannedCode || '-'}
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace' }}>
                                    {item.item?.itemCode || '-'}
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 600 }}>
                                    {item.item ? item.item.itemName : '(ไม่พบข้อมูลใน Supabase)'}
                                  </TableCell>
                                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                                    {getHistoryItemLocation(item) ? (
                                      <Chip
                                        label={getHistoryItemLocation(item)}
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
                                    <Chip
                                      label={`${item.quantity !== undefined ? item.quantity : 1} ${item.item?.unitName || ''}`}
                                      size="small"
                                      color="primary"
                                      sx={{ fontWeight: 700 }}
                                    />
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 600, color: item.verifiedBy ? '#0369a1' : '#94a3b8', whiteSpace: 'nowrap' }}>
                                    {item.verifiedBy || '-'}
                                  </TableCell>
                                  <TableCell sx={{ color: item.comment ? '#334155' : '#94a3b8' }}>
                                    {item.comment || '-'}
                                  </TableCell>
                                  <TableCell align="center">
                                    <Chip
                                      label={item.found ? 'MATCHED' : 'NOT FOUND'}
                                      size="small"
                                      sx={{
                                        fontWeight: 700,
                                        fontSize: '0.75rem',
                                        bgcolor: item.found ? alpha('#10b981', 0.12) : alpha('#64748b', 0.12),
                                        color: item.found ? '#059669' : '#475569',
                                      }}
                                    />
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
                      {clearLogTableMissing && (
                        <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>
                            ยังไม่พบตาราง <code>history_clear_logs</code> ใน Supabase — กรุณารันคำสั่ง SQL ด้านล่างใน Supabase SQL Editor 1 ครั้ง เพื่อเปิดระบบเก็บ Log การล้างประวัติและสิทธิ์ล้าง History
                          </Typography>
                          <Box
                            component="pre"
                            sx={{
                              mt: 1,
                              p: 1.5,
                              bgcolor: '#0f172a',
                              color: '#e2e8f0',
                              borderRadius: 2,
                              fontSize: '0.76rem',
                              overflowX: 'auto',
                              m: 0,
                            }}
                          >
                            {SUPABASE_HISTORY_PERMISSION_LOG_SQL}
                          </Box>
                          <Button
                            size="small"
                            variant="contained"
                            onClick={() => {
                              navigator.clipboard?.writeText(SUPABASE_HISTORY_PERMISSION_LOG_SQL);
                              setCopiedClearSql(true);
                              setTimeout(() => setCopiedClearSql(false), 2500);
                            }}
                            sx={{ mt: 1, borderRadius: 2, fontWeight: 700 }}
                          >
                            {copiedClearSql ? 'คัดลอก SQL แล้ว!' : 'คัดลอกคำสั่ง SQL'}
                          </Button>
                        </Alert>
                      )}

                      <TableContainer sx={{ borderRadius: 0, border: '1px solid #e2e8f0' }}>
                        <Table>
                          <TableHead sx={{ bgcolor: '#f8fafc' }}>
                            <TableRow>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>วัน-เวลาที่ล้างประวัติ</TableCell>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>รหัสพนักงาน</TableCell>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ชื่อผู้ดำเนินการ</TableCell>
                              <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>สิทธิ์</TableCell>
                              <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>จำนวนที่ถูกลบ</TableCell>
                              <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>เหตุผล / หมายเหตุ</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {historyClearLogs.length === 0 ? (
                              <TableRow>
                                <TableCell colSpan={6} align="center" sx={{ py: 6 }}>
                                  <Typography variant="body1" color="text.secondary">
                                    ยังไม่มีประวัติการกดล้างข้อมูล Scan History
                                  </Typography>
                                </TableCell>
                              </TableRow>
                            ) : (
                              historyClearLogs.map((log) => (
                                <TableRow key={log.id} hover>
                                  <TableCell sx={{ color: '#b45309', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                    {log.clearedAt ? new Date(log.clearedAt).toLocaleString('th-TH') : '-'}
                                  </TableCell>
                                  <TableCell sx={{ fontFamily: 'monospace', fontWeight: 800, color: 'primary.main' }}>
                                    {log.clearedByEmployeeId}
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 700, color: '#0f172a' }}>
                                    {log.clearedByName}
                                  </TableCell>
                                  <TableCell align="center">
                                    <Chip
                                      size="small"
                                      label={log.clearedByRole === 'admin' ? 'Admin' : 'User ปกติ'}
                                      color={log.clearedByRole === 'admin' ? 'primary' : 'default'}
                                      variant={log.clearedByRole === 'admin' ? 'filled' : 'outlined'}
                                      sx={{ fontWeight: 700, fontSize: '0.72rem' }}
                                    />
                                  </TableCell>
                                  <TableCell align="center">
                                    <Chip
                                      size="small"
                                      color="error"
                                      variant="outlined"
                                      label={`${log.deletedCount.toLocaleString()} รายการ`}
                                      sx={{ fontWeight: 700 }}
                                    />
                                  </TableCell>
                                  <TableCell sx={{ color: '#334155' }}>
                                    {log.reason || '-'}
                                  </TableCell>
                                </TableRow>
                              ))
                            )}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    </Box>
                  )}
                </Paper>
              )}

              {/* TAB 4.5: USER GUIDE (ALL USERS) */}
              {currentTab === 'guide' && (
                <UserGuideView onGoToScan={() => handleSelectTab('scan')} />
              )}

              {/* TAB 5: USER MANAGEMENT (ADMIN ONLY) */}
              {currentTab === 'users' && isAdmin && (
                <UserManagementView
                  currentUser={currentUser}
                  onCurrentUserUpdated={handleCurrentUserUpdated}
                />
              )}

          </Container>
        </Box>
      </Box>

      {/* Dialog ตัวเลือกการ Export ประวัติการสแกนเป็น Excel */}
      <Dialog
        open={exportDialogOpen}
        onClose={() => setExportDialogOpen(false)}
        maxWidth="xs"
        fullWidth
        slotProps={{
          paper: { sx: { borderRadius: 3 } },
        }}
      >
        <DialogTitle sx={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 1 }}>
          <TuneRoundedIcon color="success" />
          ตัวเลือกการ Export ประวัติการสแกน
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 0.75, color: '#0f172a' }}>
            รูปแบบข้อมูลที่ต้องการส่งออก
          </Typography>
          <RadioGroup
            value={exportLatestOnly ? 'latest' : 'all'}
            onChange={(e) => setExportLatestOnly(e.target.value === 'latest')}
          >
            <FormControlLabel
              value="latest"
              control={<Radio color="success" size="small" />}
              label={
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    เฉพาะยอดล่าสุดของแต่ละ Code (ค่าเริ่มต้น)
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    หากมีการนับซ้ำรหัสเดิม จะส่งออกเฉพาะยอดที่บันทึกล่าสุด 1 แถวต่อ 1 Code
                  </Typography>
                </Box>
              }
              sx={{ alignItems: 'flex-start', mb: 1 }}
            />
            <FormControlLabel
              value="all"
              control={<Radio color="primary" size="small" />}
              label={
                <Box>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    ประวัติทั้งหมดทุกรอบการสแกน (All Audit Logs)
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    ส่งออกทุกครั้งที่สแกน รวมถึงประวัติก่อนหน้าที่มีการแก้ไขยอด
                  </Typography>
                </Box>
              }
              sx={{ alignItems: 'flex-start' }}
            />
          </RadioGroup>

          <Divider sx={{ my: 2 }} />

          <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 0.5, color: '#0f172a' }}>
            ขอบเขตและคอลัมน์เพิ่มเติม
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column' }}>
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={exportUseFiltered}
                  onChange={(e) => setExportUseFiltered(e.target.checked)}
                />
              }
              label={
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  อิงตามคำค้นหาและฟิลเตอร์ที่เลือกอยู่ ({baseFilteredScanHistory.length} แถว)
                </Typography>
              }
            />
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={exportIncludeSystemDiff}
                  onChange={(e) => setExportIncludeSystemDiff(e.target.checked)}
                />
              }
              label={<Typography variant="body2">รวมคอลัมน์ยอดระบบหลัก & ผลต่าง (System / Diff)</Typography>}
            />
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={exportIncludeVerifier}
                  onChange={(e) => setExportIncludeVerifier(e.target.checked)}
                />
              }
              label={<Typography variant="body2">รวมคอลัมน์ผู้บันทึก (Verified By)</Typography>}
            />
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={exportIncludeComment}
                  onChange={(e) => setExportIncludeComment(e.target.checked)}
                />
              }
              label={<Typography variant="body2">รวมคอลัมน์คอมเมนต์ / หมายเหตุ</Typography>}
            />
          </Box>

          <Alert severity="info" sx={{ mt: 2, borderRadius: 2, py: 0.5 }}>
            จำนวนที่จะส่งออกจริง: <strong>{exportPreviewCount.toLocaleString()} รายการ</strong>
          </Alert>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button
            variant="outlined"
            onClick={() => setExportDialogOpen(false)}
            sx={{ borderRadius: '8px', fontWeight: 700 }}
          >
            ยกเลิก
          </Button>
          <Button
            variant="contained"
            color="success"
            startIcon={<FileDownloadRoundedIcon />}
            disabled={exportPreviewCount === 0}
            onClick={handleConfirmCustomExport}
            sx={{ borderRadius: '8px', fontWeight: 800 }}
          >
            ดาวน์โหลด Excel ({exportPreviewCount.toLocaleString()})
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dialog ยืนยันการล้างประวัติการสแกนพร้อมระบุเหตุผลเพื่อเก็บ Audit Log */}
      <Dialog
        open={clearDialogOpen}
        onClose={() => !clearingHistory && setClearDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        slotProps={{
          paper: { sx: { borderRadius: 3 } },
        }}
      >
        <DialogTitle sx={{ fontWeight: 800, color: 'error.main', display: 'flex', alignItems: 'center', gap: 1 }}>
          <DeleteForeverRoundedIcon />
          ยืนยันการล้างประวัติการสแกน (Scan History)
        </DialogTitle>
        <DialogContent dividers>
          <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
            การล้างประวัติจะลบรายการสแกนทั้งหมด <strong>{scanHistory.length.toLocaleString()} รายการ</strong> ออกจาก Supabase และรีเซ็ตยอดนับจริงในหน้า Stock Reconciliation — ระบบจะบันทึก Log ผู้ดำเนินการ วัน-เวลา และเหตุผลไว้ถาวร
          </Alert>

          <Box
            sx={{
              p: 1.5,
              mb: 2,
              bgcolor: '#f8fafc',
              borderRadius: 2,
              border: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1,
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 700, color: '#334155' }}>
              ผู้ดำเนินการ: {currentUser?.employeeId} - {currentUser?.fullName}
            </Typography>
            <Chip
              size="small"
              color={isAdmin ? 'primary' : 'default'}
              label={isAdmin ? 'Admin' : 'User ปกติ (ได้รับสิทธิ์)'}
              sx={{ fontWeight: 700 }}
            />
          </Box>

          <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569', display: 'block', mb: 1 }}>
            เลือกเหตุผลด่วน หรือพิมพ์ระบุเอง:
          </Typography>
          <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 1.5 }}>
            {['จบการตรวจนับประจำรอบ', 'เริ่มรอบตรวจนับสต็อกใหม่', 'ล้างข้อมูลทดสอบระบบ'].map((preset) => (
              <Chip
                key={preset}
                label={preset}
                size="small"
                variant={clearReason === preset ? 'filled' : 'outlined'}
                color={clearReason === preset ? 'primary' : 'default'}
                onClick={() => setClearReason(preset)}
                sx={{ fontWeight: 600, cursor: 'pointer' }}
              />
            ))}
          </Box>

          <TextField
            fullWidth
            multiline
            minRows={2}
            size="small"
            label="เหตุผล / หมายเหตุในการล้างประวัติ"
            placeholder="เช่น จบการตรวจนับสต็อกประจำเดือนธันวาคม..."
            value={clearReason}
            onChange={(e) => setClearReason(e.target.value)}
            disabled={clearingHistory}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button
            variant="outlined"
            onClick={() => setClearDialogOpen(false)}
            disabled={clearingHistory}
            sx={{ borderRadius: 2, fontWeight: 700 }}
          >
            ยกเลิก
          </Button>
          <Button
            variant="contained"
            color="error"
            startIcon={<DeleteForeverRoundedIcon />}
            onClick={handleConfirmClearHistory}
            disabled={clearingHistory}
            sx={{ borderRadius: 2, fontWeight: 800 }}
          >
            {clearingHistory ? 'กำลังล้างข้อมูล...' : 'ยืนยันล้างประวัติและบันทึก Log'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Verification Feedback Modern Toast */}
      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
          severity={toast.severity}
          variant="filled"
          sx={{
            width: '100%',
            borderRadius: 3,
            boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
            fontWeight: 600,
          }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </ThemeProvider>
  );
}
