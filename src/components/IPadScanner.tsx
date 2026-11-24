import { useState, useRef, useEffect, type FC } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Typography,
  Alert,
  Stack,
  alpha,
  TextField,
  InputAdornment,
  Paper,
  Divider,
  Chip,
  CircularProgress,
  IconButton,
} from '@mui/material';
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner';
import StopCircleIcon from '@mui/icons-material/StopCircle';
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import HelpOutlineRoundedIcon from '@mui/icons-material/HelpOutlineRounded';
import CameraAltRoundedIcon from '@mui/icons-material/CameraAltRounded';
import FlashOnRoundedIcon from '@mui/icons-material/FlashOnRounded';
import VolumeUpRoundedIcon from '@mui/icons-material/VolumeUpRounded';
import MedicationRoundedIcon from '@mui/icons-material/MedicationRounded';
import CloudDoneRoundedIcon from '@mui/icons-material/CloudDoneRounded';
import SaveRoundedIcon from '@mui/icons-material/SaveRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import AccessTimeFilledRoundedIcon from '@mui/icons-material/AccessTimeFilledRounded';
import CommentRoundedIcon from '@mui/icons-material/CommentRounded';
import NumbersRoundedIcon from '@mui/icons-material/NumbersRounded';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

import type { MasterItem, ScanVerificationResult } from '../types';
import { queryBarcodeFromSupabase, saveScanLogToSupabase } from '../lib/supabaseService';
import { isSupabaseConfigured } from '../lib/supabaseClient';

interface IPadScannerProps {
  masterItems: MasterItem[];
  onScanResult: (result: ScanVerificationResult) => void;
}

export const IPadScanner: FC<IPadScannerProps> = ({ masterItems, onScanResult }) => {
  const [scanning, setScanning] = useState(false);
  const [searchingCloud, setSearchingCloud] = useState(false);
  const [savingRecord, setSavingRecord] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ScanVerificationResult | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // ข้อมูลสำหรับบันทึก (จำนวน + คอมเมนต์)
  const [quantity, setQuantity] = useState<number>(1);
  const [comment, setComment] = useState<string>('');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerId = 'ipad-scanner-viewport';
  const lastScannedTimeRef = useRef<number>(0);

  // Audio feedback helper for iPad/Web
  const playBeep = (type: 'success' | 'error') => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === 'success') {
        osc.frequency.setValueAtTime(880, audioCtx.currentTime); // High pleasant beep
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.15);
      } else {
        osc.frequency.setValueAtTime(300, audioCtx.currentTime); // Low warning/error beep
        gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.35);
      }
    } catch {
      // Audio might be muted
    }
  };

  // Matching algorithm: Search in Supabase Cloud
  const verifyScannedBarcode = async (code: string) => {
    const cleanCode = code.trim();
    if (!cleanCode) return;

    // Prevent duplicate scans within 1.5 seconds
    const now = Date.now();
    if (now - lastScannedTimeRef.current < 1500) {
      return;
    }
    lastScannedTimeRef.current = now;

    setSearchingCloud(true);
    setSaveSuccessMsg(null);
    let foundItem: MasterItem | null = null;

    try {
      // 1. ค้นหาจาก Supabase Database โดยตรงแบบ Real-time
      if (isSupabaseConfigured) {
        foundItem = await queryBarcodeFromSupabase(cleanCode);
      }

      // 2. ถ้าใน Supabase ไม่เจอ ให้ค้นจาก State Cache ที่โหลดไว้
      if (!foundItem && masterItems.length > 0) {
        foundItem = masterItems.find(
          (item) =>
            item.barcode.toLowerCase() === cleanCode.toLowerCase() ||
            item.itemCode.toLowerCase() === cleanCode.toLowerCase()
        ) || null;
      }

      let result: ScanVerificationResult;

      if (!foundItem) {
        playBeep('error');
        result = {
          scanTimestamp: new Date().toLocaleTimeString(),
          scannedCode: cleanCode,
          found: false,
          verificationStatus: 'NOT_FOUND',
          message: `ไม่พบข้อมูลบาร์โค้ด "${cleanCode}" ในฐานข้อมูล Supabase`,
        };
      } else {
        playBeep('success');
        result = {
          scanTimestamp: new Date().toLocaleTimeString(),
          scannedCode: cleanCode,
          found: true,
          item: foundItem,
          verificationStatus: 'VALID',
          message: `พบข้อมูล: [${foundItem.itemCode}] ${foundItem.itemName} (${foundItem.medicineType || 'ยา'})`,
        };
      }

      // ดึงประวัติจำนวนล่าสุดมาแสดง (ถ้ามี) หรือเริ่มต้นที่ 1
      const initialQty = foundItem?.lastScannedQty !== undefined ? foundItem.lastScannedQty : 1;
      setQuantity(initialQty);
      setComment('');
      setLastResult(result);
      setManualCode('');
    } catch (err: unknown) {
      console.error(err);
    } finally {
      setSearchingCloud(false);
    }
  };

  // ฟังก์ชันกดยืนยันบันทึกข้อมูล (พร้อมจำนวน, คอมเมนต์ และ Time stamp ตอนบันทึก)
  const handleConfirmSave = async () => {
    if (!lastResult) return;

    setSavingRecord(true);
    setSaveSuccessMsg(null);

    const now = new Date();
    const formattedSavedAt = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
      ' (' + now.toISOString().split('T')[0] + ')';

    try {
      // 1. บันทึกลง Supabase scan_audit_logs พร้อม Time stamp
      await saveScanLogToSupabase(
        lastResult.scannedCode,
        lastResult.item,
        quantity,
        comment,
        'iPad Station'
      );

      // 2. อัปเดตข้อมูลให้กับ App ประวัติการสแกน
      const finalizedResult: ScanVerificationResult = {
        ...lastResult,
        quantity: quantity,
        comment: comment.trim(),
        savedAt: formattedSavedAt,
      };

      onScanResult(finalizedResult);
      setSaveSuccessMsg(`บันทึกเรียบร้อย: ${lastResult.item ? lastResult.item.itemName : lastResult.scannedCode} จำนวน ${quantity} ${lastResult.item?.unitName || 'หน่วย'} (บันทึกเมื่อ: ${formattedSavedAt})`);
    } catch (err: unknown) {
      console.error('Error saving record:', err);
    } finally {
      setSavingRecord(false);
    }
  };

  const startScanner = async () => {
    setErrorMsg(null);
    try {
      if (!scannerRef.current) {
        scannerRef.current = new Html5Qrcode(containerId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
          ],
          verbose: false,
        });
      }

      // ตรวจสอบว่ากล้องกำลังรันอยู่หรือไม่ก่อน start ซ้ำ
      if (scannerRef.current.isScanning) {
        setScanning(true);
        return;
      }

      await scannerRef.current.start(
        { facingMode: 'environment' },
        {
          fps: 20,
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
            return {
              width: Math.floor(minEdge * 0.9),
              height: Math.floor(minEdge * 0.5),
            };
          },
        },
        (decodedText) => {
          verifyScannedBarcode(decodedText);
        },
        () => {
          // Tracking frame
        }
      );
      setScanning(true);
    } catch (err: unknown) {
      setScanning(false);
      const message = err instanceof Error ? err.message : String(err);
      setErrorMsg(`ไม่สามารถเปิดกล้องได้: ${message} (กรุณากด Allow กล้องบน iPad)`);
    }
  };

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
      } catch (err) {
        console.warn('Error stopping scanner:', err);
      } finally {
        setScanning(false);
      }
    } else {
      setScanning(false);
    }
  };

  useEffect(() => {
    return () => {
      if (scannerRef.current && scannerRef.current.isScanning) {
        scannerRef.current.stop().catch(() => {});
      }
    };
  }, []);

  return (
    <Box>
      <Card
        elevation={0}
        sx={{
          borderRadius: 4,
          mb: 3,
          border: '1px solid rgba(226, 232, 240, 0.8)',
          background: 'linear-gradient(180deg, #ffffff 0%, #fbfcfe 100%)',
        }}
      >
        <CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
          {/* Header */}
          <Stack
            sx={{
              flexDirection: { xs: 'column', sm: 'row' },
              justifyContent: 'space-between',
              alignItems: { xs: 'flex-start', sm: 'center' },
              gap: 2,
              mb: 2.5,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <Box
                sx={{
                  width: 48,
                  height: 48,
                  borderRadius: 3,
                  bgcolor: alpha('#0284c7', 0.1),
                  color: 'primary.main',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CenterFocusStrongIcon sx={{ fontSize: 28 }} />
              </Box>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  flexWrap: 'wrap',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography variant="h5" sx={{ fontWeight: 800, fontSize: { xs: '1.2rem', sm: '1.4rem' } }}>
                    iPad Barcode Scanner
                  </Typography>
                  <Chip
                    icon={<CloudDoneRoundedIcon />}
                    label="Supabase Cloud"
                    size="small"
                    color="primary"
                    sx={{ fontWeight: 700 }}
                  />
                </Box>
                <Typography variant="body2" color="text.secondary" sx={{ width: '100%' }}>
                  ยิงสแกน Barcode ➔ แสดงข้อมูลยา ➔ บันทึกจำนวน + คอมเมนต์ พร้อมประทับ Time stamp
                </Typography>
              </Box>
            </Box>

            {/* Action buttons */}
            <Stack sx={{ flexDirection: 'row', gap: 1.5, flexWrap: 'wrap', width: { xs: '100%', sm: 'auto' } }}>
              <Button
                variant={soundEnabled ? 'outlined' : 'text'}
                size="medium"
                startIcon={<VolumeUpRoundedIcon />}
                onClick={() => setSoundEnabled(!soundEnabled)}
                sx={{ borderRadius: 2.5, minHeight: 44 }}
              >
                {soundEnabled ? 'เสียงเปิด' : 'เสียงปิด'}
              </Button>

              {!scanning ? (
                <Button
                  variant="contained"
                  startIcon={<CameraAltRoundedIcon />}
                  onClick={startScanner}
                  sx={{
                    px: { xs: 2.5, sm: 3 },
                    py: 1.2,
                    borderRadius: 2.5,
                    fontSize: '0.95rem',
                    minHeight: 44,
                    flexGrow: { xs: 1, sm: 0 },
                  }}
                >
                  สแกน
                </Button>
              ) : (
                <Button
                  variant="outlined"
                  startIcon={<StopCircleIcon />}
                  onClick={stopScanner}
                  color="error"
                  sx={{
                    px: { xs: 2.5, sm: 3 },
                    py: 1.2,
                    borderRadius: 2.5,
                    borderWidth: 2,
                    fontWeight: 700,
                    minHeight: 44,
                    flexGrow: { xs: 1, sm: 0 },
                  }}
                >
                  หยุดสแกน
                </Button>
              )}
            </Stack>
          </Stack>

          {errorMsg && (
            <Alert severity="error" sx={{ mb: 2.5, borderRadius: 3 }}>
              {errorMsg}
            </Alert>
          )}

          {/* iPad Camera Viewport with Barcode Box */}
          <Box
            sx={{
              display: scanning ? 'block' : 'none',
              position: 'relative',
              width: '100%',
              maxWidth: 640,
              mx: 'auto',
              borderRadius: 4,
              overflow: 'hidden',
              boxShadow: '0 12px 40px rgba(15, 23, 42, 0.16)',
              border: '3px solid #0284c7',
              bgcolor: '#0f172a',
              mb: 3,
            }}
          >
            <Box
              id={containerId}
              sx={{
                width: '100%',
                minHeight: 360,
              }}
            />
            {scanning && (
              <Box
                sx={{
                  position: 'absolute',
                  bottom: 12,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  bgcolor: 'rgba(15, 23, 42, 0.75)',
                  backdropFilter: 'blur(8px)',
                  px: 2,
                  py: 0.5,
                  borderRadius: 2,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                }}
              >
                <FlashOnRoundedIcon sx={{ fontSize: 16, color: '#38bdf8' }} />
                <Typography variant="caption" sx={{ color: '#fff', fontWeight: 600 }}>
                  เล็งแถบบาร์โค้ดสินค้าให้อยู่ในกรอบ
                </Typography>
              </Box>
            )}
          </Box>

          {/* Manual / Bluetooth Scanner Input */}
          <Paper
            elevation={0}
            sx={{
              p: 2,
              borderRadius: 3,
              bgcolor: '#f8fafc',
              border: '1px solid #e2e8f0',
              mb: 3,
            }}
          >
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1, color: '#334155' }}>
              หรือ ยิงด้วยเครื่องยิง Barcode Bluetooth / พิมพ์รหัสเพื่อค้นหาใน Supabase
            </Typography>
            <Box sx={{ display: 'flex', gap: 1.5, flexDirection: { xs: 'column', sm: 'row' } }}>
              <TextField
                fullWidth
                size="small"
                placeholder="สแกนบาร์โค้ด หรือพิมพ์รหัส เช่น 8852629000372 หรือ AA00000291 แล้วกด Enter"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') verifyScannedBarcode(manualCode);
                }}
                disabled={searchingCloud}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <QrCodeScannerIcon sx={{ color: 'primary.main' }} />
                      </InputAdornment>
                    ),
                    sx: { bgcolor: '#ffffff', borderRadius: 2 },
                  },
                }}
              />
              <Button
                variant="contained"
                onClick={() => verifyScannedBarcode(manualCode)}
                disabled={searchingCloud}
                startIcon={searchingCloud ? <CircularProgress size={16} color="inherit" /> : null}
                sx={{ px: 3.5, borderRadius: 2, minWidth: 140 }}
              >
                {searchingCloud ? 'กำลังค้นหา...' : 'ค้นหาใน Cloud'}
              </Button>
            </Box>
          </Paper>

          {/* Alert Success Feedback when Record is Saved */}
          {saveSuccessMsg && (
            <Alert
              icon={<CheckCircleRoundedIcon />}
              severity="success"
              sx={{ mb: 3, borderRadius: 3, fontWeight: 600 }}
            >
              {saveSuccessMsg}
            </Alert>
          )}

          {/* Real-time Large Inspection & Logging Form for iPad */}
          {lastResult && (
            <Paper
              elevation={0}
              sx={{
                p: { xs: 2.5, sm: 3.5 },
                borderRadius: 4,
                border: '2px solid',
                borderColor: lastResult.found ? '#10b981' : '#94a3b8',
                background: lastResult.found
                  ? 'linear-gradient(135deg, #ffffff 0%, #ecfdf5 100%)'
                  : 'linear-gradient(135deg, #ffffff 0%, #f1f5f9 100%)',
                boxShadow: '0 8px 30px rgba(0,0,0,0.06)',
              }}
            >
              <Stack
                sx={{
                  flexDirection: { xs: 'column', sm: 'row' },
                  justifyContent: 'space-between',
                  alignItems: { xs: 'flex-start', sm: 'center' },
                  gap: 2,
                  mb: 2,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  {lastResult.found ? (
                    <CheckCircleRoundedIcon sx={{ fontSize: 48, color: '#10b981' }} />
                  ) : (
                    <HelpOutlineRoundedIcon sx={{ fontSize: 48, color: '#64748b' }} />
                  )}
                  <Box>
                    <Typography
                      variant="h5"
                      sx={{
                        fontWeight: 800,
                        color: lastResult.found ? '#065f46' : '#334155',
                      }}
                    >
                      {lastResult.found ? 'MATCHED — พบข้อมูลยาในระบบ' : 'NOT FOUND — ไม่พบข้อมูลสินค้านี้ใน Supabase'}
                    </Typography>
                    <Typography variant="body2" sx={{ color: '#475569', fontWeight: 600 }}>
                      รหัสที่สแกน: <span style={{ fontFamily: 'monospace', fontWeight: 800 }}>{lastResult.scannedCode}</span> | เวลาสแกน: {lastResult.scanTimestamp}
                    </Typography>
                  </Box>
                </Box>

                {lastResult.found && lastResult.item?.medicineType && (
                  <Chip
                    icon={<MedicationRoundedIcon />}
                    label={lastResult.item.medicineType}
                    color="primary"
                    sx={{ fontWeight: 700, fontSize: '0.9rem', py: 2, px: 1, borderRadius: 3 }}
                  />
                )}
              </Stack>

              <Divider sx={{ my: 2 }} />

              {/* Matched Medicine Details */}
              {lastResult.item ? (
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: {
                      xs: '1fr',
                      sm: 'repeat(2, 1fr)',
                      md: '1.6fr 1fr 1.2fr 0.8fr',
                    },
                    gap: 1.5,
                    mt: 2,
                    mb: 3,
                  }}
                >
                  <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: '#ffffff', border: '1px solid #e2e8f0', minWidth: 0 }}>
                    <Typography variant="caption" color="text.secondary">
                      Name (ชื่อยา / สินค้า)
                    </Typography>
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a', wordBreak: 'break-word' }}>
                      {lastResult.item.itemName}
                    </Typography>
                  </Paper>

                  <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: '#ffffff', border: '1px solid #e2e8f0', minWidth: 0 }}>
                    <Typography variant="caption" color="text.secondary">
                      Code (รหัสยา)
                    </Typography>
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, color: 'primary.main', fontFamily: 'monospace', wordBreak: 'break-all' }}>
                      {lastResult.item.itemCode}
                    </Typography>
                  </Paper>

                  <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: '#ffffff', border: '1px solid #e2e8f0', minWidth: 0 }}>
                    <Typography variant="caption" color="text.secondary">
                      BARCODE (บาร์โค้ดสินค้า)
                    </Typography>
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, fontFamily: 'monospace', wordBreak: 'break-all' }}>
                      {lastResult.item.barcode}
                    </Typography>
                  </Paper>

                  <Paper sx={{ p: 2, borderRadius: 2.5, bgcolor: '#ffffff', border: '1px solid #e2e8f0', minWidth: 0 }}>
                    <Typography variant="caption" color="text.secondary">
                      Unit Name (หน่วยนับ)
                    </Typography>
                    <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#059669' }}>
                      {lastResult.item.unitName || 'TAB'}
                    </Typography>
                  </Paper>
                </Box>
              ) : (
                <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
                  รหัสนี้ยังไม่ได้ถูกบันทึกในตาราง Supabase สามารถระบุจำนวนและบันทึกหมายเหตุได้เช่นกัน
                </Typography>
              )}

              {/* การ์ดแสดงประวัติจำนวนที่เคยสแกนล่าสุด (Last Scanned Record) */}
              {lastResult.item && lastResult.item.lastScannedQty !== undefined && (
                <Paper
                  elevation={0}
                  sx={{
                    p: 2,
                    mb: 2.5,
                    borderRadius: 2.5,
                    bgcolor: alpha('#0284c7', 0.06),
                    border: '1.5px dashed #0284c7',
                    display: 'flex',
                    flexDirection: { xs: 'column', sm: 'row' },
                    justifyContent: 'space-between',
                    alignItems: { xs: 'flex-start', sm: 'center' },
                    gap: 1.5,
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box
                      sx={{
                        width: 38,
                        height: 38,
                        borderRadius: 2,
                        bgcolor: 'primary.main',
                        color: '#fff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <NumbersRoundedIcon fontSize="small" />
                    </Box>
                    <Box>
                      <Typography variant="caption" sx={{ color: 'primary.dark', fontWeight: 700 }}>
                        ประวัติจำนวนล่าสุดที่สแกนบันทึกไว้
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 800, color: '#0f172a' }}>
                        จำนวนล่าสุด: <span style={{ color: '#0284c7', fontSize: '1.15rem' }}>{lastResult.item.lastScannedQty}</span> {lastResult.item.unitName || 'หน่วย'}
                        {lastResult.item.lastComment && (
                          <span style={{ fontWeight: 500, color: '#64748b', fontSize: '0.85rem', marginLeft: 8 }}>
                            (หมายเหตุ: {lastResult.item.lastComment})
                          </span>
                        )}
                      </Typography>
                    </Box>
                  </Box>

                  {lastResult.item.lastScannedAt && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, color: '#64748b' }}>
                      <AccessTimeFilledRoundedIcon sx={{ fontSize: 16 }} />
                      <Typography variant="caption" sx={{ fontWeight: 600 }}>
                        บันทึกล่าสุดเมื่อ: {new Date(lastResult.item.lastScannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({new Date(lastResult.item.lastScannedAt).toISOString().split('T')[0]})
                      </Typography>
                    </Box>
                  )}
                </Paper>
              )}

              {/* Form Input: จำนวน (Quantity) + ช่องคอมเมนต์ (Comment) + ปุ่มบันทึก */}
              <Paper
                elevation={0}
                sx={{
                  p: { xs: 2, sm: 2.5 },
                  borderRadius: 3,
                  bgcolor: '#ffffff',
                  border: '1.5px solid #cbd5e1',
                }}
              >
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#1e293b', mb: 2 }}>
                  📝 ระบุจำนวนและบันทึกข้อมูลการตรวจสอบ
                </Typography>

                <Stack spacing={2}>
                  <Stack
                    sx={{
                      flexDirection: { xs: 'column', md: 'row' },
                      alignItems: { xs: 'stretch', md: 'center' },
                      gap: 2,
                    }}
                  >
                    {/* Stepper ปรับจำนวน Quantity พร้อม Touch Targets สำหรับ iPad */}
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                        p: 0.5,
                        bgcolor: '#f8fafc',
                        borderRadius: 2.5,
                        border: '1px solid #e2e8f0',
                        width: 'fit-content',
                      }}
                    >
                      <Typography variant="body2" sx={{ fontWeight: 700, px: 1, color: '#475569' }}>
                        จำนวน:
                      </Typography>
                      <IconButton
                        size="medium"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        sx={{
                          bgcolor: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: 2,
                          width: 42,
                          height: 42,
                          '&:active': { transform: 'scale(0.95)' },
                        }}
                      >
                        <RemoveRoundedIcon />
                      </IconButton>
                      <TextField
                        size="small"
                        type="number"
                        value={quantity}
                        onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                        sx={{
                          width: 80,
                          '& input': { textAlign: 'center', fontWeight: 800, fontSize: '1.2rem', py: 0.8 },
                        }}
                      />
                      <IconButton
                        size="medium"
                        onClick={() => setQuantity((q) => q + 1)}
                        sx={{
                          bgcolor: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: 2,
                          width: 42,
                          height: 42,
                          '&:active': { transform: 'scale(0.95)' },
                        }}
                      >
                        <AddRoundedIcon />
                      </IconButton>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#059669', pr: 1.5 }}>
                        {lastResult.item?.unitName || 'หน่วย'}
                      </Typography>
                    </Box>

                    {/* ช่อง Comment */}
                    <TextField
                      fullWidth
                      size="small"
                      placeholder="ใส่คอมเมนต์ / หมายเหตุเพิ่มเติม (เช่น แตกหัก, เบิกด่วน, เช็คสต็อกรอบเช้า)"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      slotProps={{
                        input: {
                          startAdornment: (
                            <InputAdornment position="start">
                              <CommentRoundedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
                            </InputAdornment>
                          ),
                          sx: { borderRadius: 2.5, minHeight: 44 },
                        },
                      }}
                    />
                  </Stack>

                  {/* Actions Bar: Timestamp + Confirm Button */}
                  <Stack
                    sx={{
                      flexDirection: { xs: 'column', sm: 'row' },
                      justifyContent: 'space-between',
                      alignItems: { xs: 'stretch', sm: 'center' },
                      pt: 1.5,
                      borderTop: '1px dashed #e2e8f0',
                      gap: 2,
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, color: '#64748b' }}>
                      <AccessTimeFilledRoundedIcon sx={{ fontSize: 18, color: 'primary.main', flexShrink: 0 }} />
                      <Typography variant="caption" sx={{ fontWeight: 600 }}>
                        ระบบจะประทับ Time stamp (วัน-เวลาจริง) อัตโนมัติเมื่อกดบันทึก
                      </Typography>
                    </Box>

                    <Button
                      variant="contained"
                      color="success"
                      startIcon={savingRecord ? <CircularProgress size={18} color="inherit" /> : <SaveRoundedIcon />}
                      onClick={handleConfirmSave}
                      disabled={savingRecord}
                      sx={{
                        px: 3.5,
                        py: 1.2,
                        borderRadius: 2.5,
                        fontWeight: 700,
                        fontSize: '1rem',
                        minHeight: 48,
                        boxShadow: '0 4px 14px rgba(16, 185, 129, 0.3)',
                      }}
                    >
                      {savingRecord ? 'กำลังบันทึก...' : 'บันทึกข้อมูล (Save & Time Stamp)'}
                    </Button>
                  </Stack>
                </Stack>
              </Paper>
            </Paper>
          )}
        </CardContent>
      </Card>
    </Box>
  );
};
