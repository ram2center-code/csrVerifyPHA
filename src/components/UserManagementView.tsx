import React, { useState, useEffect, useCallback } from 'react';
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
  Switch,
  FormControlLabel,
  IconButton,
  Tooltip,
  Avatar,
} from '@mui/material';
import ManageAccountsRoundedIcon from '@mui/icons-material/ManageAccountsRounded';
import PersonAddRoundedIcon from '@mui/icons-material/PersonAddRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import AdminPanelSettingsRoundedIcon from '@mui/icons-material/AdminPanelSettingsRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import VisibilityOffRoundedIcon from '@mui/icons-material/VisibilityOffRounded';

import type { EmployeeUser } from '../types';
import {
  fetchEmployeesFromSupabase,
  createEmployeeInSupabase,
  updateEmployeeInSupabase,
  deleteEmployeeInSupabase,
  SUPABASE_HISTORY_PERMISSION_LOG_SQL,
} from '../lib/supabaseService';

interface UserManagementViewProps {
  currentUser: EmployeeUser | null;
  onCurrentUserUpdated?: (updatedUser: EmployeeUser) => void;
}

interface EmployeeFormState {
  employeeId: string;
  password: string;
  fullName: string;
  department: string;
  role: 'admin' | 'operator';
  canClearHistory: boolean;
  isActive: boolean;
}

const emptyForm: EmployeeFormState = {
  employeeId: '',
  password: '',
  fullName: '',
  department: '',
  role: 'operator',
  canClearHistory: false,
  isActive: true,
};

export const UserManagementView: React.FC<UserManagementViewProps> = ({
  currentUser,
  onCurrentUserUpdated,
}) => {
  const [employees, setEmployees] = useState<EmployeeUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'operator' | 'inactive'>('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string; showSql?: boolean } | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  // Add/Edit Dialog State
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<EmployeeUser | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(emptyForm);
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchEmployeesFromSupabase();
      setEmployees(list);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({ type: 'error', message: msg });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  // KPI Stats
  const totalCount = employees.length;
  const activeCount = employees.filter((e) => e.isActive !== false).length;
  const adminCount = employees.filter((e) => e.role === 'admin').length;
  const inactiveCount = employees.filter((e) => e.isActive === false).length;

  const openAddDialog = () => {
    setEditingUser(null);
    setForm(emptyForm);
    setShowFormPassword(false);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEditDialog = (emp: EmployeeUser) => {
    setEditingUser(emp);
    const isEmpAdmin = emp.role === 'admin';
    setForm({
      employeeId: emp.employeeId,
      password: '',
      fullName: emp.fullName,
      department: emp.department || '',
      role: isEmpAdmin ? 'admin' : 'operator',
      canClearHistory: emp.canClearHistory !== undefined ? emp.canClearHistory : isEmpAdmin,
      isActive: emp.isActive !== false,
    });
    setShowFormPassword(false);
    setFormError(null);
    setDialogOpen(true);
  };

  const isSelf = (emp: EmployeeUser) =>
    Boolean(
      currentUser &&
        (currentUser.id === emp.id ||
          currentUser.employeeId.toLowerCase() === emp.employeeId.toLowerCase())
    );

  const handleSaveEmployee = async () => {
    if (!form.employeeId.trim()) {
      setFormError('กรุณากรอกรหัสพนักงาน (Employee ID)');
      return;
    }
    if (!editingUser && !form.password.trim()) {
      setFormError('กรุณาตั้งรหัสผ่านสำหรับพนักงานใหม่');
      return;
    }
    if (!form.fullName.trim()) {
      setFormError('กรุณากรอกชื่อ-นามสกุลพนักงาน');
      return;
    }

    if (editingUser && isSelf(editingUser) && !form.isActive) {
      setFormError('ไม่สามารถระงับการใช้งานบัญชีของตนเองที่กำลังเข้าสู่ระบบอยู่ได้');
      return;
    }

    setSaving(true);
    setFormError(null);
    setFeedback(null);

    try {
      if (editingUser) {
        const updated = await updateEmployeeInSupabase(editingUser.id, form);
        if (isSelf(editingUser) && onCurrentUserUpdated) {
          onCurrentUserUpdated(updated);
        }
        setFeedback({
          type: 'success',
          message: `อัปเดตข้อมูลพนักงาน "${form.fullName.trim()}" (${form.employeeId.trim()}) เรียบร้อยแล้ว`,
        });
      } else {
        await createEmployeeInSupabase(form);
        setFeedback({
          type: 'success',
          message: `เพิ่มพนักงาน "${form.fullName.trim()}" (${form.employeeId.trim()}) เข้าระบบเรียบร้อยแล้ว`,
        });
      }
      setDialogOpen(false);
      await loadEmployees();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFormError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (emp: EmployeeUser) => {
    if (isSelf(emp)) {
      setFeedback({
        type: 'error',
        message: 'ไม่สามารถปิดการใช้งานบัญชีของตนเองที่กำลังเข้าสู่ระบบอยู่ได้',
      });
      return;
    }

    setFeedback(null);
    try {
      const nextActive = emp.isActive === false;
      const empRole = emp.role === 'admin' ? 'admin' : 'operator';
      const empCanClear = emp.canClearHistory !== undefined ? emp.canClearHistory : empRole === 'admin';
      await updateEmployeeInSupabase(emp.id, {
        employeeId: emp.employeeId,
        fullName: emp.fullName,
        department: emp.department || '',
        role: empRole,
        canClearHistory: empCanClear,
        isActive: nextActive,
      });
      setEmployees((prev) =>
        prev.map((item) => (item.id === emp.id ? { ...item, isActive: nextActive } : item))
      );
      setFeedback({
        type: 'success',
        message: `${nextActive ? 'เปิดใช้งาน' : 'ระงับการใช้งาน'}รหัส ${emp.employeeId} เรียบร้อยแล้ว`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({ type: 'error', message: msg, showSql: msg.includes('can_clear_history') });
    }
  };

  const handleToggleCanClearHistory = async (emp: EmployeeUser) => {
    setFeedback(null);
    try {
      const empRole = emp.role === 'admin' ? 'admin' : 'operator';
      const currentVal = emp.canClearHistory !== undefined ? emp.canClearHistory : empRole === 'admin';
      const nextVal = !currentVal;
      const updated = await updateEmployeeInSupabase(emp.id, {
        employeeId: emp.employeeId,
        fullName: emp.fullName,
        department: emp.department || '',
        role: empRole,
        canClearHistory: nextVal,
        isActive: emp.isActive !== false,
      });
      setEmployees((prev) =>
        prev.map((item) => (item.id === emp.id ? { ...item, canClearHistory: nextVal } : item))
      );
      if (isSelf(emp) && onCurrentUserUpdated) {
        onCurrentUserUpdated(updated);
      }
      setFeedback({
        type: 'success',
        message: `${nextVal ? 'อนุญาต' : 'ยกเลิก'}สิทธิ์ล้างประวัติการสแกน (Scan History) สำหรับ ${emp.employeeId} (${emp.fullName}) เรียบร้อยแล้ว`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({ type: 'error', message: msg, showSql: msg.includes('can_clear_history') });
    }
  };

  const handleDeleteEmployee = async (emp: EmployeeUser) => {
    if (isSelf(emp)) {
      setFeedback({
        type: 'error',
        message: 'ไม่สามารถลบบัญชีของตนเองที่กำลังเข้าสู่ระบบอยู่ได้',
      });
      return;
    }

    if (
      !window.confirm(
        `คุณต้องการลบพนักงาน "${emp.fullName}" (รหัส: ${emp.employeeId}) ออกจากระบบใช่หรือไม่?`
      )
    ) {
      return;
    }

    setFeedback(null);
    try {
      await deleteEmployeeInSupabase(emp.id);
      setEmployees((prev) => prev.filter((item) => item.id !== emp.id));
      setFeedback({
        type: 'success',
        message: `ลบพนักงาน "${emp.fullName}" (${emp.employeeId}) ออกจากระบบเรียบร้อยแล้ว`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setFeedback({ type: 'error', message: msg });
    }
  };

  const filteredEmployees = employees.filter((emp) => {
    const q = searchFilter.toLowerCase();
    const matchText =
      emp.employeeId.toLowerCase().includes(q) ||
      emp.fullName.toLowerCase().includes(q) ||
      (emp.department && emp.department.toLowerCase().includes(q));

    if (!matchText) return false;
    if (roleFilter === 'admin') return emp.role === 'admin';
    if (roleFilter === 'operator') return emp.role !== 'admin';
    if (roleFilter === 'inactive') return emp.isActive === false;
    return true;
  });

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
                  bgcolor: alpha('#0284c7', 0.1),
                  color: 'primary.main',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ManageAccountsRoundedIcon sx={{ fontSize: 32 }} />
              </Box>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800 }}>
                  User Management
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  จัดการรายชื่อพนักงาน สิทธิ์การใช้งาน (Admin / User ปกติ) และสถานะการเข้าสู่ระบบบน Supabase
                </Typography>
              </Box>
            </Box>

            <Stack sx={{ flexDirection: 'row', gap: 1.5, flexWrap: 'wrap' }}>
              <Button
                variant="contained"
                color="primary"
                startIcon={<PersonAddRoundedIcon />}
                onClick={openAddDialog}
                sx={{
                  borderRadius: 2.5,
                  px: 2.5,
                  fontWeight: 700,
                  background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
                }}
              >
                เพิ่มพนักงานใหม่
              </Button>

              <Button
                variant="outlined"
                startIcon={loading ? <CircularProgress size={16} /> : <RefreshRoundedIcon />}
                onClick={loadEmployees}
                disabled={loading}
                sx={{ borderRadius: 2.5 }}
              >
                รีเฟรช
              </Button>
            </Stack>
          </Stack>

          {feedback && (
            <Alert
              severity={feedback.type}
              onClose={() => setFeedback(null)}
              sx={{ mt: 2.5, borderRadius: 2.5, fontWeight: 600 }}
            >
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {feedback.message}
              </Typography>
              {feedback.showSql && (
                <Box sx={{ mt: 1.5 }}>
                  <Box
                    component="pre"
                    sx={{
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
                      setCopiedSql(true);
                      setTimeout(() => setCopiedSql(false), 2500);
                    }}
                    sx={{ mt: 1, borderRadius: 2, fontWeight: 700 }}
                  >
                    {copiedSql ? 'คัดลอก SQL แล้ว!' : 'คัดลอกคำสั่ง SQL เพื่อรันใน Supabase SQL Editor'}
                  </Button>
                </Box>
              )}
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Summary KPI Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setRoleFilter('all')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: roleFilter === 'all' ? 'primary.main' : '#e2e8f0',
              bgcolor: '#ffffff',
            }}
          >
            <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700 }}>
              พนักงานทั้งหมด
            </Typography>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#0f172a', mt: 0.5 }}>
              {totalCount}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              เปิดใช้งาน {activeCount} คน
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setRoleFilter('admin')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: roleFilter === 'admin' ? '#0284c7' : '#e2e8f0',
              bgcolor: '#f0f9ff',
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="caption" sx={{ color: '#0369a1', fontWeight: 700 }}>
                ผู้ดูแลระบบ (Admin)
              </Typography>
              <AdminPanelSettingsRoundedIcon sx={{ color: '#0284c7', fontSize: 20 }} />
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#0c4a6e', mt: 0.5 }}>
              {adminCount}
            </Typography>
            <Typography variant="caption" sx={{ color: '#0369a1' }}>
              Import / ลบข้อมูล / จัดการผู้ใช้
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setRoleFilter('operator')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: roleFilter === 'operator' ? '#0d9488' : '#e2e8f0',
              bgcolor: '#f0fdfa',
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="caption" sx={{ color: '#0f766e', fontWeight: 700 }}>
                พนักงานทั่วไป (User)
              </Typography>
              <PersonRoundedIcon sx={{ color: '#0d9488', fontSize: 20 }} />
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#115e59', mt: 0.5 }}>
              {totalCount - adminCount}
            </Typography>
            <Typography variant="caption" sx={{ color: '#0f766e' }}>
              สแกนตรวจนับและ Export
            </Typography>
          </Paper>
        </Grid>

        <Grid size={{ xs: 6, sm: 3 }}>
          <Paper
            elevation={0}
            onClick={() => setRoleFilter('inactive')}
            sx={{
              p: 2,
              borderRadius: 3,
              cursor: 'pointer',
              border: '1.5px solid',
              borderColor: roleFilter === 'inactive' ? '#ef4444' : '#e2e8f0',
              bgcolor: '#fef2f2',
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="caption" sx={{ color: '#b91c1c', fontWeight: 700 }}>
                ระงับการใช้งาน
              </Typography>
              <BlockRoundedIcon sx={{ color: '#ef4444', fontSize: 20 }} />
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 800, color: '#991b1b', mt: 0.5 }}>
              {inactiveCount}
            </Typography>
            <Typography variant="caption" sx={{ color: '#b91c1c' }}>
              ไม่สามารถ Login ได้
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* Employees Table Card (Sharp Corners matching all tables) */}
      <Card
        elevation={0}
        sx={{
          borderRadius: 0,
          border: '1px solid rgba(226, 232, 240, 0.8)',
          bgcolor: '#ffffff',
        }}
      >
        <Box
          sx={{
            p: 2.5,
            borderBottom: '1px solid #f1f5f9',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 2,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Typography variant="h6" sx={{ fontWeight: 800 }}>
              รายชื่อผู้ใช้งานในระบบ ({filteredEmployees.length} คน)
            </Typography>
            {roleFilter !== 'all' && (
              <Chip
                label={`ฟิลเตอร์: ${
                  roleFilter === 'admin'
                    ? 'Admin'
                    : roleFilter === 'operator'
                    ? 'User ปกติ'
                    : 'ระงับการใช้งาน'
                }`}
                onDelete={() => setRoleFilter('all')}
                size="small"
                color="primary"
              />
            )}
          </Box>

          <TextField
            size="small"
            placeholder="ค้นหารหัสพนักงาน, ชื่อ-นามสกุล หรือแผนก..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            sx={{ width: { xs: '100%', sm: 340 } }}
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

        <TableContainer sx={{ maxHeight: 540, borderRadius: 0 }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>รหัสพนักงาน (Employee ID)</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>ชื่อ-นามสกุล</TableCell>
                <TableCell sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>แผนก / หน่วยงาน</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>สิทธิ์การใช้งาน</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>สิทธิ์ล้าง History</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>สถานะ</TableCell>
                <TableCell align="center" sx={{ fontWeight: 700, bgcolor: '#f8fafc' }}>จัดการ</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 6 }}>
                    <CircularProgress size={30} />
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                      กำลังโหลดรายชื่อพนักงานจาก Supabase...
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : filteredEmployees.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 6 }}>
                    <Typography variant="body1" color="text.secondary">
                      ไม่พบรายชื่อพนักงานที่ตรงกับเงื่อนไข
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filteredEmployees.map((emp) => {
                  const self = isSelf(emp);
                  const isActive = emp.isActive !== false;
                  const isAdmin = emp.role === 'admin';
                  const canClearHistory =
                    emp.canClearHistory !== undefined ? emp.canClearHistory : isAdmin;
                  return (
                    <TableRow key={emp.id} hover>
                      <TableCell sx={{ fontFamily: 'monospace', fontWeight: 800, color: 'primary.main' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          {emp.employeeId}
                          {self && (
                            <Chip
                              label="คุณ"
                              size="small"
                              color="secondary"
                              sx={{ height: 20, fontSize: '0.7rem', fontWeight: 700 }}
                            />
                          )}
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
                          <Avatar
                            sx={{
                              width: 30,
                              height: 30,
                              fontSize: '0.85rem',
                              fontWeight: 700,
                              bgcolor: isAdmin ? 'primary.main' : 'secondary.main',
                            }}
                          >
                            {emp.fullName.charAt(0)}
                          </Avatar>
                          <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                            {emp.fullName}
                          </Typography>
                        </Box>
                      </TableCell>
                      <TableCell sx={{ color: emp.department ? '#334155' : '#94a3b8' }}>
                        {emp.department || '-'}
                      </TableCell>
                      <TableCell align="center">
                        <Chip
                          icon={isAdmin ? <AdminPanelSettingsRoundedIcon /> : <PersonRoundedIcon />}
                          label={isAdmin ? 'Admin' : 'User ปกติ'}
                          size="small"
                          color={isAdmin ? 'primary' : 'default'}
                          variant={isAdmin ? 'filled' : 'outlined'}
                          sx={{ fontWeight: 700 }}
                        />
                      </TableCell>
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                        <Tooltip
                          title={
                            canClearHistory
                              ? 'อนุญาตให้ล้างประวัติการสแกน (คลิกเพื่อปิดสิทธิ์)'
                              : 'ไม่อนุญาตให้ล้างประวัติการสแกน (คลิกเพื่อเปิดสิทธิ์)'
                          }
                        >
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}>
                            <Switch
                              size="small"
                              color="warning"
                              checked={canClearHistory}
                              onChange={() => handleToggleCanClearHistory(emp)}
                            />
                            <Chip
                              label={canClearHistory ? 'อนุญาต' : 'ไม่อนุญาต'}
                              size="small"
                              color={canClearHistory ? 'warning' : 'default'}
                              variant={canClearHistory ? 'filled' : 'outlined'}
                              sx={{ fontWeight: 700, fontSize: '0.72rem', height: 22 }}
                            />
                          </Box>
                        </Tooltip>
                      </TableCell>
                      <TableCell align="center">
                        <Tooltip title={self ? 'บัญชีปัจจุบัน' : isActive ? 'คลิกเพื่อระงับการใช้งาน' : 'คลิกเพื่อเปิดใช้งาน'}>
                          <span>
                            <Chip
                              icon={isActive ? <CheckCircleRoundedIcon /> : <BlockRoundedIcon />}
                              label={isActive ? 'เปิดใช้งาน' : 'ระงับสิทธิ์'}
                              size="small"
                              color={isActive ? 'success' : 'error'}
                              variant={isActive ? 'filled' : 'outlined'}
                              onClick={self ? undefined : () => handleToggleActive(emp)}
                              sx={{
                                fontWeight: 700,
                                cursor: self ? 'default' : 'pointer',
                              }}
                            />
                          </span>
                        </Tooltip>
                      </TableCell>
                      <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                        <Tooltip title="แก้ไขข้อมูลพนักงาน">
                          <IconButton
                            size="small"
                            color="primary"
                            onClick={() => openEditDialog(emp)}
                          >
                            <EditRoundedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title={self ? 'ไม่สามารถลบบัญชีตนเองได้' : 'ลบพนักงาน'}>
                          <span>
                            <IconButton
                              size="small"
                              color="error"
                              disabled={self}
                              onClick={() => handleDeleteEmployee(emp)}
                            >
                              <DeleteOutlineRoundedIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      {/* Add / Edit Employee Dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => !saving && setDialogOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800 }}>
          {editingUser ? 'แก้ไขข้อมูลพนักงาน' : 'เพิ่มพนักงานใหม่'}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2.2} sx={{ pt: 0.5 }}>
            {formError && (
              <Alert severity="error" sx={{ borderRadius: 2 }}>
                {formError}
              </Alert>
            )}

            <TextField
              fullWidth
              required
              size="small"
              label="รหัสพนักงาน (Employee ID)"
              placeholder="เช่น EMP003 หรือ 10045"
              value={form.employeeId}
              onChange={(e) => setForm((prev) => ({ ...prev, employeeId: e.target.value }))}
              disabled={saving}
            />

            <TextField
              fullWidth
              required={!editingUser}
              size="small"
              type={showFormPassword ? 'text' : 'password'}
              label={editingUser ? 'รหัสผ่านใหม่ (เว้นว่างหากไม่เปลี่ยน)' : 'รหัสผ่าน (Password)'}
              placeholder={editingUser ? 'กรอกเฉพาะกรณีต้องการเปลี่ยนรหัสผ่าน' : 'ตั้งรหัสผ่านสำหรับเข้าสู่ระบบ'}
              value={form.password}
              onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
              disabled={saving}
              slotProps={{
                input: {
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        edge="end"
                        size="small"
                        onClick={() => setShowFormPassword((prev) => !prev)}
                      >
                        {showFormPassword ? (
                          <VisibilityOffRoundedIcon fontSize="small" />
                        ) : (
                          <VisibilityRoundedIcon fontSize="small" />
                        )}
                      </IconButton>
                    </InputAdornment>
                  ),
                },
              }}
            />

            <TextField
              fullWidth
              required
              size="small"
              label="ชื่อ-นามสกุล"
              placeholder="เช่น นางสาวสมหญิง ใจดี"
              value={form.fullName}
              onChange={(e) => setForm((prev) => ({ ...prev, fullName: e.target.value }))}
              disabled={saving}
            />

            <TextField
              fullWidth
              size="small"
              label="แผนก / หน่วยงาน"
              placeholder="เช่น คลังยาหลัก, ห้องยาผู้ป่วยนอก"
              value={form.department}
              onChange={(e) => setForm((prev) => ({ ...prev, department: e.target.value }))}
              disabled={saving}
            />

            <FormControl fullWidth size="small">
              <InputLabel>สิทธิ์การใช้งาน (Role)</InputLabel>
              <Select
                value={form.role}
                label="สิทธิ์การใช้งาน (Role)"
                onChange={(e) => {
                  const nextRole = e.target.value as 'admin' | 'operator';
                  setForm((prev) => ({
                    ...prev,
                    role: nextRole,
                    // หากกำลังเพิ่มพนักงานใหม่ ให้ตั้งค่าเริ่มต้นสิทธิ์ล้าง History ตาม Role (ปรับเองได้)
                    canClearHistory: !editingUser ? nextRole === 'admin' : prev.canClearHistory,
                  }));
                }}
                disabled={saving}
              >
                <MenuItem value="operator">พนักงานทั่วไป (User / Operator)</MenuItem>
                <MenuItem value="admin">ผู้ดูแลระบบ (Admin)</MenuItem>
              </Select>
            </FormControl>

            <Box
              sx={{
                p: 1.5,
                borderRadius: 2,
                bgcolor: form.canClearHistory ? alpha('#f59e0b', 0.08) : '#f8fafc',
                border: '1px solid',
                borderColor: form.canClearHistory ? alpha('#f59e0b', 0.4) : '#e2e8f0',
              }}
            >
              <FormControlLabel
                control={
                  <Switch
                    checked={form.canClearHistory}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, canClearHistory: e.target.checked }))
                    }
                    disabled={saving}
                    color="warning"
                  />
                }
                label={
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      สิทธิ์ล้างประวัติการสแกน (Clear History)
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                      {form.canClearHistory
                        ? 'อนุญาตให้กดปุ่มล้างประวัติการสแกนได้ (ระบบจะเก็บ Log ทุกครั้ง)'
                        : 'ไม่อนุญาตให้ล้างประวัติการสแกน (ดูและ Export ได้เท่านั้น)'}
                    </Typography>
                  </Box>
                }
                sx={{ m: 0, alignItems: 'flex-start' }}
              />
            </Box>

            <FormControlLabel
              control={
                <Switch
                  checked={form.isActive}
                  onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                  disabled={saving || Boolean(editingUser && isSelf(editingUser))}
                  color="success"
                />
              }
              label={
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {form.isActive ? 'เปิดใช้งาน (สามารถ Login ได้)' : 'ระงับการใช้งาน (ห้าม Login)'}
                </Typography>
              }
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>
            ยกเลิก
          </Button>
          <Button
            variant="contained"
            onClick={handleSaveEmployee}
            disabled={saving}
            startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ fontWeight: 700, borderRadius: 2 }}
          >
            {saving ? 'กำลังบันทึก...' : editingUser ? 'บันทึกการแก้ไข' : 'เพิ่มพนักงาน'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};
