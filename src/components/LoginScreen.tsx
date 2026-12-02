import React, { useState, useRef, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Alert,
  CircularProgress,
  InputAdornment,
  Avatar,
  Paper,
  Stack,
  alpha,
  Chip,
} from '@mui/material';
import BadgeRoundedIcon from '@mui/icons-material/BadgeRounded';
import LoginRoundedIcon from '@mui/icons-material/LoginRounded';
import MedicationRoundedIcon from '@mui/icons-material/MedicationRounded';
import QrCodeScannerRoundedIcon from '@mui/icons-material/QrCodeScannerRounded';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';

import type { EmployeeUser } from '../types';
import { verifyEmployeeLogin } from '../lib/supabaseService';

interface LoginScreenProps {
  onLoginSuccess: (user: EmployeeUser) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [employeeId, setEmployeeId] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    // โฟกัสช่องกรอกรหัสพนักงานอัตโนมัติ เพื่อให้ยิงบาร์โค้ดบัตรพนักงานหรือพิมพ์ได้ทันที
    inputRef.current?.focus();
  }, []);

  const handleLogin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanId = employeeId.trim();
    if (!cleanId) {
      setErrorMsg('กรุณากรอกหรือยิงสแกนรหัสพนักงาน');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await verifyEmployeeLogin(cleanId);
      if (res.success && res.user) {
        onLoginSuccess(res.user);
      } else {
        setErrorMsg(res.message);
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMsg(`เกิดข้อผิดพลาด: ${msg}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: { xs: 2, sm: 3 },
        background: 'radial-gradient(at 0% 0%, rgba(2, 132, 199, 0.12) 0px, transparent 50%), radial-gradient(at 100% 100%, rgba(13, 148, 136, 0.12) 0px, transparent 50%), #f8fafc',
      }}
    >
      <Card
        elevation={0}
        sx={{
          width: '100%',
          maxWidth: 440,
          borderRadius: 4,
          border: '1px solid rgba(226, 232, 240, 0.9)',
          boxShadow: '0 20px 45px rgba(15, 23, 42, 0.08)',
          bgcolor: '#ffffff',
          overflow: 'hidden',
        }}
      >
        {/* Brand Banner */}
        <Box
          sx={{
            py: 3.5,
            px: 3,
            background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
            color: '#ffffff',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 1.2,
          }}
        >
          <Avatar
            sx={{
              width: 56,
              height: 56,
              bgcolor: 'rgba(255, 255, 255, 0.2)',
              backdropFilter: 'blur(8px)',
              boxShadow: '0 8px 20px rgba(0,0,0,0.15)',
            }}
          >
            <MedicationRoundedIcon sx={{ fontSize: 32, color: '#ffffff' }} />
          </Avatar>
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: '-0.02em', color: '#ffffff' }}>
              Hospital Barcode Verify
            </Typography>
            <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.85)', fontWeight: 500, mt: 0.3 }}>
              ระบบตรวจสอบยาและกระทบยอดเวชภัณฑ์
            </Typography>
          </Box>
        </Box>

        <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
          <Box sx={{ mb: 3, textAlign: 'center' }}>
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.8,
                px: 1.8,
                py: 0.5,
                borderRadius: 2,
                bgcolor: alpha('#0284c7', 0.08),
                color: 'primary.main',
                mb: 1,
              }}
            >
              <LockOutlinedIcon sx={{ fontSize: 16 }} />
              <Typography variant="caption" sx={{ fontWeight: 800 }}>
                AUTHENTICATION REQUIRED
              </Typography>
            </Box>
            <Typography variant="h6" sx={{ fontWeight: 800, color: '#0f172a' }}>
              เข้าสู่ระบบด้วยรหัสพนักงาน
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              กรุณากรอกหรือยิงสแกนบาร์โค้ดบัตรประจำตัว เพื่อบันทึกผู้ปฏิบัติงาน
            </Typography>
          </Box>

          {errorMsg && (
            <Alert severity="error" sx={{ mb: 2.5, borderRadius: 2.5, fontWeight: 600 }}>
              {errorMsg}
            </Alert>
          )}

          <form onSubmit={handleLogin}>
            <Stack spacing={2.5}>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 700, mb: 1, color: '#334155' }}>
                  รหัสพนักงาน (Employee ID)
                </Typography>
                <TextField
                  fullWidth
                  inputRef={inputRef}
                  placeholder="เช่น EMP001, EMP002 หรือ ADMIN"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  disabled={loading}
                  slotProps={{
                    input: {
                      startAdornment: (
                        <InputAdornment position="start">
                          <BadgeRoundedIcon sx={{ color: 'primary.main', fontSize: 24 }} />
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <InputAdornment position="end">
                          <QrCodeScannerRoundedIcon sx={{ color: '#94a3b8', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                      sx: {
                        borderRadius: 2.5,
                        height: 52,
                        fontSize: '1.05rem',
                        fontWeight: 700,
                        bgcolor: '#f8fafc',
                      },
                    },
                  }}
                />
              </Box>

              <Button
                type="submit"
                fullWidth
                variant="contained"
                size="large"
                disabled={loading || !employeeId.trim()}
                startIcon={loading ? <CircularProgress size={20} color="inherit" /> : <LoginRoundedIcon />}
                sx={{
                  py: 1.5,
                  borderRadius: 2.5,
                  fontWeight: 800,
                  fontSize: '1rem',
                  minHeight: 50,
                  boxShadow: '0 6px 18px rgba(2, 132, 199, 0.35)',
                }}
              >
                {loading ? 'กำลังตรวจสอบสิทธิ์...' : 'เข้าสู่ระบบ (Sign In)'}
              </Button>
            </Stack>
          </form>

          {/* Demo Hint Helper */}
          <Paper
            elevation={0}
            sx={{
              p: 2,
              mt: 3,
              borderRadius: 2.5,
              bgcolor: '#f1f5f9',
              border: '1px dashed #cbd5e1',
            }}
          >
            <Typography variant="caption" sx={{ fontWeight: 800, color: '#475569', display: 'block', mb: 0.8 }}>
              💡 รหัสพนักงานสำหรับทดสอบในระบบ:
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              {['EMP001', 'EMP002', 'ADMIN'].map((code) => (
                <Chip
                  key={code}
                  label={code}
                  size="small"
                  onClick={() => setEmployeeId(code)}
                  sx={{
                    fontWeight: 700,
                    cursor: 'pointer',
                    bgcolor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    '&:hover': { bgcolor: alpha('#0284c7', 0.1) },
                  }}
                />
              ))}
            </Box>
            <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 1, fontSize: '0.72rem' }}>
              คลิกเพื่อเติมรหัสอัตโนมัติ หรือตรวจสอบในตาราง <code>employees</code> บน Supabase
            </Typography>
          </Paper>
        </CardContent>
      </Card>
    </Box>
  );
};
