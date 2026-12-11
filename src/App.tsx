import { useState, useEffect, useCallback } from 'react';
import {
  AppBar,
  Box,
  Container,
  CssBaseline,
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
} from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import MenuOpenRoundedIcon from '@mui/icons-material/MenuOpenRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import StorageRoundedIcon from '@mui/icons-material/StorageRounded';
import TabletMacRoundedIcon from '@mui/icons-material/TabletMacRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import MedicationRoundedIcon from '@mui/icons-material/MedicationRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';
import AccountCircleRoundedIcon from '@mui/icons-material/AccountCircleRounded';
import ManageAccountsRoundedIcon from '@mui/icons-material/ManageAccountsRounded';
import Inventory2RoundedIcon from '@mui/icons-material/Inventory2Rounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';

import { theme } from './theme';
import type { MasterItem, ScanVerificationResult, EmployeeUser } from './types';
import { IPadScanner } from './components/IPadScanner';
import { MasterDataView } from './components/MasterDataView';
import { StockReconciliationView } from './components/StockReconciliationView';
import { MainSystemStockView } from './components/MainSystemStockView';
import { UserManagementView } from './components/UserManagementView';
import { LoginScreen } from './components/LoginScreen';
import {
  fetchMasterItemsFromSupabase,
  fetchScanHistoryFromSupabase,
  clearSupabaseScanLogs,
} from './lib/supabaseService';
import { isSupabaseConfigured } from './lib/supabaseClient';
import { exportScanHistoryToExcel } from './utils/excelParser';

const drawerWidth = 260;

type MenuTab = 'scan' | 'reconcile' | 'main_stock' | 'master' | 'history' | 'users';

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
  const [clearingHistory, setClearingHistory] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; message: string; severity: 'success' | 'warning' | 'error' | 'info' }>({
    open: false,
    message: '',
    severity: 'info',
  });

  // ฟังก์ชันดึงข้อมูล Master Data และประวัติการสแกนจาก Supabase
  const loadDataFromSupabase = useCallback(async () => {
    if (!isSupabaseConfigured) return;

    setLoadingMaster(true);
    try {
      const [items, logs] = await Promise.all([
        fetchMasterItemsFromSupabase(),
        fetchScanHistoryFromSupabase(),
      ]);
      setMasterItems(items);
      setScanHistory(logs);
    } catch (err: unknown) {
      console.warn('Could not fetch from Supabase on init:', err);
    } finally {
      setLoadingMaster(false);
    }
  }, []);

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
        const matchByBarcode = m.barcode && m.barcode.toLowerCase() === result.scannedCode.toLowerCase();
        const matchByCode =
          result.item?.itemCode &&
          m.itemCode &&
          m.itemCode.toLowerCase() === result.item.itemCode.toLowerCase();
        if (matchByBarcode || matchByCode) {
          return {
            ...m,
            lastScannedQty: result.quantity ?? 1,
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

  const handleClearHistory = async () => {
    if (
      !window.confirm(
        'คุณต้องการล้างประวัติการสแกนทั้งหมดออกจาก Supabase ใช่หรือไม่? (ยอดนับจริงทั้งหมดในหน้า Stock Reconciliation จะถูกรีเซ็ตด้วย)'
      )
    ) {
      return;
    }

    setClearingHistory(true);
    try {
      await clearSupabaseScanLogs();
      setScanHistory([]);
      // ล้างค่า lastScannedQty / lastScannedAt ออกจาก state ทันทีและรีเฟรชจาก Supabase
      setMasterItems((prev) =>
        prev.map((m) => ({
          ...m,
          lastScannedQty: undefined,
          lastScannedAt: undefined,
          lastComment: undefined,
          lastVerifiedBy: undefined,
        }))
      );
      await loadDataFromSupabase();
      setToast({
        open: true,
        message: 'ล้างประวัติการสแกนและยอดนับจริงบน Supabase เรียบร้อยแล้ว',
        severity: 'success',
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

  const isAdmin = currentUser?.role?.toLowerCase() === 'admin';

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
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1, py: 2, mb: 1.5 }}>
        <Avatar
          sx={{
            width: 44,
            height: 44,
            bgcolor: 'primary.main',
            boxShadow: '0 4px 14px rgba(2, 132, 199, 0.35)',
            background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
          }}
        >
          <MedicationRoundedIcon />
        </Avatar>
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 800, lineHeight: 1.2, letterSpacing: '-0.02em' }}>
            Hospital Verify
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
            iPad Barcode Matcher
          </Typography>
        </Box>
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
        {/* Top AppBar */}
        <AppBar
          position="fixed"
          elevation={0}
          sx={{
            zIndex: (th) => th.zIndex.drawer + 1,
            bgcolor: 'rgba(255, 255, 255, 0.85)',
            backdropFilter: 'blur(16px)',
            borderBottom: '1px solid rgba(226, 232, 240, 0.8)',
            color: '#0f172a',
          }}
        >
          <Toolbar sx={{ px: { xs: 1.5, sm: 2.5 } }}>
            <Tooltip title="เปิด/ปิด เมนูนำทาง">
              <IconButton
                color="inherit"
                edge="start"
                onClick={handleDrawerToggle}
                sx={{
                  mr: { xs: 1, sm: 2 },
                  borderRadius: 2.5,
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

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexGrow: 1, minWidth: 0 }}>
              <MedicationRoundedIcon sx={{ color: 'primary.main', fontSize: { xs: 22, sm: 26 }, flexShrink: 0 }} />
              <Typography
                variant="h6"
                noWrap
                sx={{
                  fontWeight: 800,
                  letterSpacing: '-0.02em',
                  display: { xs: 'none', sm: 'block' },
                  fontSize: { sm: '1rem', md: '1.2rem' }
                }}
              >
                Medicine & Supply Verification
              </Typography>
              <Typography
                variant="subtitle2"
                noWrap
                sx={{
                  fontWeight: 800,
                  display: { xs: 'block', sm: 'none' },
                  fontSize: '0.95rem'
                }}
              >
                CSTD Verify
              </Typography>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
              <Tooltip title="จำนวน Master Data บน Supabase Cloud">
                <Chip
                  label={`DB: ${masterItems.length}`}
                  color="primary"
                  size="small"
                  sx={{ fontWeight: 700, fontSize: { xs: '0.72rem', sm: '0.8rem' } }}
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
                    borderRadius: 2,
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
            p: { xs: 1.5, sm: 2.5, md: 3.5 },
            width: { md: desktopOpen ? `calc(100% - ${drawerWidth}px)` : '100%' },
            transition: 'width 0.25s cubic-bezier(0.4, 0, 0.2, 1), margin 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
            mt: { xs: 7, sm: 8 },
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
                              <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace' }}>
                                {log.scannedCode}
                              </TableCell>
                              <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace' }}>
                                {log.item?.itemCode || '-'}
                              </TableCell>
                              <TableCell sx={{ fontWeight: 600 }}>
                                {log.item ? log.item.itemName : '(ไม่พบใน Supabase)'}
                              </TableCell>
                              <TableCell align="center">
                                <Chip
                                  label={`${log.quantity || 1} ${log.item?.unitName || ''}`}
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
                    <Button
                      variant="contained"
                      color="success"
                      startIcon={<FileDownloadRoundedIcon />}
                      disabled={scanHistory.length === 0}
                      onClick={() => {
                        if (exportScanHistoryToExcel(scanHistory, masterItems)) {
                          setToast({
                            open: true,
                            message: `ส่งออกประวัติการสแกน ${scanHistory.length} รายการเป็นไฟล์ Excel เรียบร้อยแล้ว`,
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
                      Export ประวัติการสแกนเป็น Excel ({scanHistory.length})
                    </Button>

                    <Button
                      variant="outlined"
                      startIcon={<RefreshRoundedIcon />}
                      onClick={loadDataFromSupabase}
                      disabled={loadingMaster}
                      sx={{ borderRadius: 1.5 }}
                    >
                      รีเฟรช
                    </Button>

                    {(scanHistory.length > 0 || masterItems.some((m) => m.lastScannedQty !== undefined)) && (
                      <Button
                        variant="outlined"
                        color="error"
                        onClick={handleClearHistory}
                        disabled={clearingHistory}
                        sx={{ borderRadius: 1.5 }}
                      >
                        {clearingHistory ? 'กำลังล้างข้อมูล...' : 'ล้างประวัติการสแกน'}
                      </Button>
                    )}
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
                        <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>จำนวน</TableCell>
                        <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ผู้บันทึก</TableCell>
                        <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>คอมเมนต์ / หมายเหตุ</TableCell>
                        <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>สถานะ</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {scanHistory.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                            <Typography variant="body1" color="text.secondary">
                              ยังไม่มีประวัติการสแกน — เปิดแท็บ "iPad Scan Check" เพื่อเริ่มสแกน Barcode
                            </Typography>
                          </TableCell>
                        </TableRow>
                      ) : (
                        scanHistory.map((item, idx) => (
                          <TableRow key={idx} hover>
                            <TableCell sx={{ color: '#0284c7', fontWeight: 700, whiteSpace: 'nowrap' }}>
                              {item.savedAt || item.scanTimestamp}
                            </TableCell>
                            <TableCell sx={{ fontWeight: 800, fontFamily: 'monospace', color: 'primary.main' }}>
                              {item.scannedCode}
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace' }}>
                              {item.item?.itemCode || '-'}
                            </TableCell>
                            <TableCell sx={{ fontWeight: 600 }}>
                              {item.item ? item.item.itemName : '(ไม่พบข้อมูลใน Supabase)'}
                            </TableCell>
                            <TableCell align="center">
                              <Chip
                                label={`${item.quantity || 1} ${item.item?.unitName || ''}`}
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
              </Paper>
            )}

            {/* TAB 5: USER MANAGEMENT (ADMIN ONLY) */}
            {currentTab === 'users' && isAdmin && (
              <UserManagementView currentUser={currentUser} />
            )}

          </Container>
        </Box>
      </Box>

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
