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
  Grid,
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

import type { MasterItem, ScanVerificationResult, EmployeeUser } from '../types';
import { queryBarcodeFromSupabase, saveScanLogToSupabase } from '../lib/supabaseService';
import { isSupabaseConfigured } from '../lib/supabaseClient';

interface IPadScannerProps {
  masterItems: MasterItem[];
  onScanResult: (result: ScanVerificationResult) => void;
  currentUser?: EmployeeUser | null;
}

export const IPadScanner: FC<IPadScannerProps> = ({ masterItems, onScanResult, currentUser }) => {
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
  const [isSaved, setIsSaved] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerId = 'ipad-scanner-viewport';
  const lastScannedTimeRef = useRef<number>(0);
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const qtyInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-focus barcode input on mount or reset
  useEffect(() => {
    if (!scanning) {
      setTimeout(() => {
        barcodeInputRef.current?.focus();
      }, 300);
    }
  }, [scanning]);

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
  const verifyScannedBarcode = async (code: string, fromCamera: boolean = false) => {
    const cleanCode = code.trim();
    if (!cleanCode) return;

    // Prevent duplicate scans within 1.5 seconds
    const now = Date.now();
    if (now - lastScannedTimeRef.current < 1500) {
      return;
    }
    lastScannedTimeRef.current = now;

    // หยุดกล้องชั่วคราวทันทีเมื่อสแกนติด เพื่อไม่ให้สแกนซ้ำขณะกรอกจำนวน และให้หน้าจอบน iPad/Phone โฟกัสที่ฟอร์มได้เต็มที่
    if (fromCamera && scannerRef.current?.isScanning) {
      stopScanner();
    }

    setSearchingCloud(true);
    setSaveSuccessMsg(null);
    setIsSaved(false);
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
            (item.barcode && item.barcode.toLowerCase() === cleanCode.toLowerCase()) ||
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
          message: `พบข้อมูล: [${foundItem.itemCode}] ${foundItem.itemName} (${foundItem.medicineType || 'ยา/เวชภัณฑ์'})`,
        };
      }

      // ดึงประวัติจำนวนล่าสุดมาแสดง (ถ้ามี) หรือเริ่มต้นที่ 1
      const initialQty = foundItem?.lastScannedQty !== undefined ? foundItem.lastScannedQty : 1;
      setQuantity(initialQty);
      setComment('');
      setLastResult(result);
      setManualCode('');

      // Auto focus ช่องจำนวนทันที เพื่อให้พิมพ์หรือกดเปลี่ยนได้สะดวก
      setTimeout(() => {
        qtyInputRef.current?.focus();
        qtyInputRef.current?.select();
      }, 150);
    } catch (err: unknown) {
      console.error(err);
    } finally {
      setSearchingCloud(false);
    }
  };

  // กด "สแกนต่อ" -> เคลียร์รายการเดิมแล้วเปิดกล้องพร้อมสแกนตัวถัดไปทันที
  const handleScanNext = async () => {
    setLastResult(null);
    setIsSaved(false);
    setManualCode('');
    setComment('');
    setQuantity(1);
    lastScannedTimeRef.current = 0;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await startScanner();
  };

  // ฟังก์ชันกดยืนยันบันทึกข้อมูล (พร้อมจำนวน, คอมเมนต์ และ Time stamp ตอนบันทึก)
  const handleConfirmSave = async (scanNextAfter: boolean = false) => {
    if (!lastResult) return;

    setSavingRecord(true);
    setSaveSuccessMsg(null);

    const now = new Date();
    const formattedSavedAt = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
      ' (' + now.toISOString().split('T')[0] + ')';

    const systemStockQty = lastResult.item?.systemStockQty;
    const diffQty = systemStockQty !== undefined ? quantity - systemStockQty : undefined;
    const verifiedBy = currentUser
      ? `${currentUser.employeeId} - ${currentUser.fullName}`
      : 'iPad Station';

    try {
      // 1. บันทึกลง Supabase scan_audit_logs พร้อม Time stamp, ยอดระบบหลัก, ผลต่าง และรหัสพนักงาน
      await saveScanLogToSupabase(
        lastResult.scannedCode,
        lastResult.item,
        quantity,
        comment,
        verifiedBy,
        systemStockQty,
        diffQty
      );

      // 2. อัปเดตข้อมูลให้กับ App ประวัติการสแกน
      const finalizedResult: ScanVerificationResult = {
        ...lastResult,
        quantity: quantity,
        systemStockQty: systemStockQty,
        diffQty: diffQty,
        comment: comment.trim(),
        savedAt: formattedSavedAt,
        verifiedBy: verifiedBy,
      };

      onScanResult(finalizedResult);
      const diffText = diffQty !== undefined
        ? ` (ระบบหลัก: ${systemStockQty}, ผลต่าง: ${diffQty === 0 ? 'ตรงกันพอดี' : diffQty > 0 ? `+${diffQty} เกิน` : `${diffQty} ขาด`})`
        : '';
      setSaveSuccessMsg(`บันทึกเรียบร้อย: ${lastResult.item ? lastResult.item.itemName : lastResult.scannedCode} จำนวน ${quantity} ${lastResult.item?.unitName || 'หน่วย'}${diffText}`);
      setIsSaved(true);

      if (scanNextAfter) {
        await handleScanNext();
      } else {
        // Auto-focus กลับมาที่ช่องยิงบาร์โค้ดเพื่อเตรียมสแกนตัวถัดไป
        setTimeout(() => {
          barcodeInputRef.current?.focus();
        }, 300);
      }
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
          verifyScannedBarcode(decodedText, true);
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
          borderRadius: { xs: 3, sm: 4 },
          mb: 3,
          border: '1px solid rgba(226, 232, 240, 0.8)',
          background: 'linear-gradient(180deg, #ffffff 0%, #fbfcfe 100%)',
        }}
      >
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          {/* Header Bar - Compact & Clean */}
          <Box
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', sm: 'row' },
              justifyContent: 'space-between',
              alignItems: { xs: 'stretch', sm: 'center' },
              gap: 1.5,
              mb: 2,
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
                <CenterFocusStrongIcon sx={{ fontSize: 24 }} />
              </Box>
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography variant="h6" sx={{ fontWeight: 800, fontSize: { xs: '1.1rem', sm: '1.25rem' } }}>
                    สแกนยาและเวชภัณฑ์
                  </Typography>
                  <Chip
                    icon={<CloudDoneRoundedIcon />}
                    label="Supabase"
                    size="small"
                    color="primary"
                    sx={{ fontWeight: 700, height: 24, fontSize: '0.72rem' }}
                  />
                </Box>
                <Typography variant="caption" color="text.secondary">
                  สแกนบาร์โค้ด ➔ ระบุจำนวน ➔ บันทึกพร้อมประทับ Time stamp
                </Typography>
              </Box>
            </Box>

            {/* Quick Action Buttons */}
            <Stack sx={{ flexDirection: 'row', gap: 1, alignItems: 'center' }}>
              <Button
                variant={soundEnabled ? 'outlined' : 'text'}
                size="small"
                startIcon={<VolumeUpRoundedIcon sx={{ fontSize: 18 }} />}
                onClick={() => setSoundEnabled(!soundEnabled)}
                sx={{ borderRadius: 2, minHeight: 38, fontSize: '0.85rem' }}
              >
                {soundEnabled ? 'เสียงเปิด' : 'เสียงปิด'}
              </Button>

              {!scanning ? (
                <Button
                  variant="contained"
                  startIcon={<CameraAltRoundedIcon />}
                  onClick={startScanner}
                  sx={{
                    px: 2.5,
                    borderRadius: 2.5,
                    fontSize: '0.9rem',
                    fontWeight: 700,
                    minHeight: 38,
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
                    px: 2.5,
                    borderRadius: 2.5,
                    borderWidth: 2,
                    fontWeight: 700,
                    minHeight: 38,
                    flexGrow: { xs: 1, sm: 0 },
                  }}
                >
                  หยุดสแกน
                </Button>
              )}
            </Stack>
          </Box>

          {errorMsg && (
            <Alert severity="error" sx={{ mb: 2, borderRadius: 2.5 }}>
              {errorMsg}
            </Alert>
          )}

          {/* iPad Camera Viewport with Compact Responsive Height */}
          <Box
            sx={{
              display: scanning ? 'block' : 'none',
              position: 'relative',
              width: '100%',
              maxWidth: 480,
              mx: 'auto',
              borderRadius: 3.5,
              overflow: 'hidden',
              boxShadow: '0 8px 30px rgba(15, 23, 42, 0.16)',
              border: '2.5px solid #0284c7',
              bgcolor: '#0f172a',
              mb: 2,
            }}
          >
            <Box
              id={containerId}
              sx={{
                width: '100%',
                maxHeight: 280,
              }}
            />
            {scanning && (
              <Box
                sx={{
                  position: 'absolute',
                  bottom: 8,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  bgcolor: 'rgba(15, 23, 42, 0.8)',
                  backdropFilter: 'blur(8px)',
                  px: 1.5,
                  py: 0.3,
                  borderRadius: 2,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.8,
                }}
              >
                <FlashOnRoundedIcon sx={{ fontSize: 15, color: '#38bdf8' }} />
                <Typography variant="caption" sx={{ color: '#fff', fontWeight: 600, fontSize: '0.75rem' }}>
                  ส่องบาร์โค้ดให้อยู่ในกรอบ
                </Typography>
              </Box>
            )}
          </Box>

          {/* Barcode Search / Gun Input Bar (Auto-focused) */}
          <Paper
            elevation={0}
            sx={{
              p: 1.5,
              borderRadius: 3,
              bgcolor: '#f1f5f9',
              border: '1.5px solid #cbd5e1',
              mb: 2,
            }}
          >
            <Box sx={{ display: 'flex', gap: 1, flexDirection: { xs: 'column', sm: 'row' } }}>
              <TextField
                fullWidth
                size="small"
                inputRef={barcodeInputRef}
                placeholder="สแกนบาร์โค้ด / ยิงปืน Barcode / พิมพ์รหัสยาหรือเวชภัณฑ์..."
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
                        <QrCodeScannerIcon sx={{ color: 'primary.main', fontSize: 22 }} />
                      </InputAdornment>
                    ),
                    sx: {
                      bgcolor: '#ffffff',
                      borderRadius: 2,
                      fontWeight: 600,
                      fontSize: '1rem',
                      height: 46,
                    },
                  },
                }}
              />
              <Button
                variant="contained"
                onClick={() => verifyScannedBarcode(manualCode)}
                disabled={searchingCloud || !manualCode.trim()}
                startIcon={searchingCloud ? <CircularProgress size={18} color="inherit" /> : null}
                sx={{
                  px: 3,
                  borderRadius: 2,
                  minWidth: 120,
                  height: 46,
                  fontWeight: 700,
                  fontSize: '0.95rem',
                }}
              >
                {searchingCloud ? 'ค้นหา...' : 'ค้นหา'}
              </Button>
            </Box>
          </Paper>

          {/* Feedback Alert */}
          {saveSuccessMsg && (
            <Alert
              icon={<CheckCircleRoundedIcon />}
              severity="success"
              action={
                <Button
                  color="success"
                  variant="contained"
                  size="small"
                  startIcon={<CameraAltRoundedIcon />}
                  onClick={handleScanNext}
                  sx={{ fontWeight: 700, borderRadius: 2, whiteSpace: 'nowrap' }}
                >
                  สแกนต่อ
                </Button>
              }
              sx={{ mb: 2, borderRadius: 2.5, fontWeight: 700, alignItems: 'center' }}
            >
              {saveSuccessMsg}
            </Alert>
          )}

          {/* WORKSTATION CARD: Matched Medicine & Quantity Entry */}
          {lastResult && (
            <Paper
              elevation={0}
              sx={{
                p: { xs: 2, sm: 2.5 },
                borderRadius: 3.5,
                border: '2px solid',
                borderColor: lastResult.found ? '#10b981' : '#f59e0b',
                background: lastResult.found
                  ? 'linear-gradient(180deg, #ffffff 0%, #f0fdf4 100%)'
                  : 'linear-gradient(180deg, #ffffff 0%, #fffbeb 100%)',
                boxShadow: '0 4px 20px rgba(0,0,0,0.05)',
              }}
            >
              {/* Header Status */}
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  mb: 1.5,
                  flexWrap: 'wrap',
                  gap: 1,
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {lastResult.found ? (
                    <CheckCircleRoundedIcon sx={{ fontSize: 32, color: '#10b981' }} />
                  ) : (
                    <HelpOutlineRoundedIcon sx={{ fontSize: 32, color: '#f59e0b' }} />
                  )}
                  <Typography
                    variant="h6"
                    sx={{
                      fontWeight: 800,
                      color: lastResult.found ? '#065f46' : '#b45309',
                      fontSize: { xs: '1rem', sm: '1.2rem' },
                    }}
                  >
                    {lastResult.found ? 'พบข้อมูลยา / เวชภัณฑ์ในระบบ' : 'ไม่พบข้อมูลรายการนี้ในระบบ'}
                  </Typography>
                </Box>

                {lastResult.found && lastResult.item?.medicineType && (
                  <Chip
                    icon={<MedicationRoundedIcon />}
                    label={lastResult.item.medicineType}
                    color="primary"
                    size="small"
                    sx={{ fontWeight: 700 }}
                  />
                )}
              </Box>

              <Divider sx={{ my: 1.5 }} />

              {/* Matched Details Grid */}
              {lastResult.item ? (
                <Grid container spacing={1.5} sx={{ mb: 2 }}>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 600 }}>
                        ชื่อยา / เวชภัณฑ์ (Name)
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 800, color: '#0f172a', wordBreak: 'break-word' }}>
                        {lastResult.item.itemName}
                      </Typography>
                    </Box>
                  </Grid>

                  <Grid size={{ xs: 6, sm: 3 }}>
                    <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 600 }}>
                        รหัสสินค้า (Code)
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 800, color: 'primary.main', fontFamily: 'monospace' }}>
                        {lastResult.item.itemCode}
                      </Typography>
                    </Box>
                  </Grid>

                  <Grid size={{ xs: 6, sm: 3 }}>
                    <Box sx={{ p: 1.5, borderRadius: 2, bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 600 }}>
                        บาร์โค้ด (Barcode)
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 800, fontFamily: 'monospace', color: lastResult.item.barcode ? 'text.primary' : 'text.disabled' }}>
                        {lastResult.item.barcode || '-'}
                      </Typography>
                    </Box>
                  </Grid>

                  {(lastResult.item.standardPack || lastResult.item.packageUnit) && (
                    <Grid size={{ xs: 12 }}>
                      <Box
                        sx={{
                          px: 1.5,
                          py: 1,
                          borderRadius: 2,
                          bgcolor: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: 2,
                          alignItems: 'center',
                        }}
                      >
                        {lastResult.item.standardPack && (
                          <Typography variant="caption" sx={{ fontWeight: 700, color: '#334155' }}>
                            Standard: <strong style={{ color: '#0284c7' }}>{lastResult.item.standardPack}</strong>
                          </Typography>
                        )}
                        {lastResult.item.packageUnit && (
                          <Typography variant="caption" sx={{ fontWeight: 700, color: '#334155' }}>
                            Package: <strong>{lastResult.item.packageUnit}</strong>
                          </Typography>
                        )}
                        {lastResult.item.itemType && (
                          <Typography variant="caption" sx={{ fontWeight: 600, color: '#64748b' }}>
                            Item Type: {lastResult.item.itemType}
                          </Typography>
                        )}
                      </Box>
                    </Grid>
                  )}
                </Grid>
              ) : (
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  รหัสบาร์โค้ด: <strong>{lastResult.scannedCode}</strong> ยังไม่มีใน Master Data แต่สามารถบันทึกจำนวนและหมายเหตุได้
                </Typography>
              )}

              {/* Live Comparison Box: ยอดระบบหลัก vs รอบนี้ vs ผลต่าง */}
              {lastResult.item && (
                <Paper
                  elevation={0}
                  sx={{
                    p: 2,
                    mb: 2,
                    borderRadius: 3,
                    bgcolor: '#ffffff',
                    border: '1.5px solid #e2e8f0',
                    boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                  }}
                >
                  <Typography variant="caption" sx={{ fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', mb: 1.5 }}>
                    📊 เปรียบเทียบยอดระบบหลัก & นับจริง (Stock Reconciliation)
                  </Typography>

                  <Grid container spacing={1.5} sx={{ alignItems: 'center' }}>
                    {/* ยอดในระบบหลัก */}
                    <Grid size={{ xs: 4, sm: 4 }}>
                      <Box sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#f8fafc', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                        <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, display: 'block', fontSize: '0.72rem' }}>
                          ยอดในระบบหลัก
                        </Typography>
                        <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a', mt: 0.3 }}>
                          {lastResult.item.systemStockQty !== undefined ? lastResult.item.systemStockQty : '-'}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#94a3b8', fontSize: '0.68rem' }}>
                          {lastResult.item.unitName || 'หน่วย'}
                        </Typography>
                      </Box>
                    </Grid>

                    {/* ยอดที่นับได้จริงรอบนี้ */}
                    <Grid size={{ xs: 4, sm: 4 }}>
                      <Box sx={{ p: 1.5, borderRadius: 2.5, bgcolor: alpha('#0284c7', 0.08), border: '1.5px solid #0284c7', textAlign: 'center' }}>
                        <Typography variant="caption" sx={{ color: 'primary.dark', fontWeight: 800, display: 'block', fontSize: '0.72rem' }}>
                          ตรวจนับจริงรอบนี้
                        </Typography>
                        <Typography variant="h5" sx={{ fontWeight: 800, color: 'primary.main', mt: 0.3 }}>
                          {quantity}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'primary.dark', fontSize: '0.68rem', fontWeight: 600 }}>
                          {lastResult.item.unitName || 'หน่วย'}
                        </Typography>
                      </Box>
                    </Grid>

                    {/* ผลต่าง Diff */}
                    <Grid size={{ xs: 4, sm: 4 }}>
                      {(() => {
                        const sys = lastResult.item.systemStockQty;
                        if (sys === undefined) {
                          return (
                            <Box sx={{ p: 1.5, borderRadius: 2.5, bgcolor: '#f1f5f9', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                              <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, display: 'block', fontSize: '0.72rem' }}>
                                ผลต่าง (Diff)
                              </Typography>
                              <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#64748b', mt: 0.8 }}>
                                ยังไม่ระบุในระบบ
                              </Typography>
                            </Box>
                          );
                        }
                        const diff = quantity - sys;
                        const isMatch = diff === 0;
                        const isOver = diff > 0;
                        return (
                          <Box
                            sx={{
                              p: 1.5,
                              borderRadius: 2.5,
                              bgcolor: isMatch ? '#f0fdf4' : isOver ? '#eff6ff' : '#fef2f2',
                              border: '1.5px solid',
                              borderColor: isMatch ? '#10b981' : isOver ? '#3b82f6' : '#ef4444',
                              textAlign: 'center',
                            }}
                          >
                            <Typography
                              variant="caption"
                              sx={{
                                color: isMatch ? '#059669' : isOver ? '#1d4ed8' : '#b91c1c',
                                fontWeight: 800,
                                display: 'block',
                                fontSize: '0.72rem',
                              }}
                            >
                              {isMatch ? 'ยอดตรงกันพอดี' : isOver ? 'ยอดเกินระบบ (+)' : 'ยอดขาดหาย (-)'}
                            </Typography>
                            <Typography
                              variant="h5"
                              sx={{
                                fontWeight: 800,
                                color: isMatch ? '#065f46' : isOver ? '#1e40af' : '#991b1b',
                                mt: 0.3,
                              }}
                            >
                              {isMatch ? '0' : isOver ? `+${diff}` : diff}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.68rem', fontWeight: 600 }}>
                              {lastResult.item.unitName || 'หน่วย'}
                            </Typography>
                          </Box>
                        );
                      })()}
                    </Grid>
                  </Grid>
                </Paper>
              )}

              {/* Last Scanned History Badge */}
              {lastResult.item && lastResult.item.lastScannedQty !== undefined && (
                <Box
                  sx={{
                    p: 1.2,
                    mb: 2,
                    borderRadius: 2,
                    bgcolor: alpha('#0284c7', 0.05),
                    border: '1px dashed #94a3b8',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 1,
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <NumbersRoundedIcon sx={{ fontSize: 18, color: '#64748b' }} />
                    <Typography variant="body2" sx={{ fontWeight: 600, color: '#334155', fontSize: '0.85rem' }}>
                      ประวัตินับรอบก่อนหน้า: <strong style={{ color: '#0f172a' }}>{lastResult.item.lastScannedQty}</strong> {lastResult.item.unitName || 'หน่วย'}
                      {lastResult.item.lastComment && (
                        <span style={{ color: '#64748b', marginLeft: 6 }}>
                          ({lastResult.item.lastComment})
                        </span>
                      )}
                    </Typography>
                  </Box>

                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap', color: '#64748b' }}>
                    {lastResult.item.lastVerifiedBy && (
                      <Typography variant="caption" sx={{ fontWeight: 700, color: '#0369a1', fontSize: '0.78rem' }}>
                        โดย: {lastResult.item.lastVerifiedBy}
                      </Typography>
                    )}
                    {lastResult.item.lastScannedAt && (
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        <AccessTimeFilledRoundedIcon sx={{ fontSize: 15, color: '#94a3b8' }} />
                        <Typography variant="caption" sx={{ fontWeight: 600, fontSize: '0.75rem' }}>
                          บันทึกเมื่อ {new Date(lastResult.item.lastScannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({new Date(lastResult.item.lastScannedAt).toISOString().split('T')[0]})
                        </Typography>
                      </Box>
                    )}
                  </Box>
                </Box>
              )}

              {/* INPUT FORM: QUANTITY STEPPER + PRESET BUTTONS + COMMENT + SAVE */}
              <Box
                sx={{
                  p: { xs: 2, sm: 2.5 },
                  borderRadius: 3,
                  bgcolor: '#ffffff',
                  border: '1.5px solid #cbd5e1',
                }}
              >
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#1e293b', mb: 1.5 }}>
                  ระบุจำนวนและบันทึก ({lastResult.item?.unitName || 'หน่วย'})
                </Typography>

                <Stack spacing={2}>
                  {/* Quantity Stepper & Quick Add Buttons */}
                  <Box
                    sx={{
                      display: 'flex',
                      flexDirection: { xs: 'column', sm: 'row' },
                      alignItems: { xs: 'stretch', sm: 'center' },
                      gap: 1.5,
                      flexWrap: 'wrap',
                    }}
                  >
                    {/* Stepper (+ / -) */}
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 1,
                        p: 0.5,
                        bgcolor: '#f8fafc',
                        borderRadius: 2.5,
                        border: '1.5px solid #cbd5e1',
                        width: { xs: '100%', sm: 'auto' },
                      }}
                    >
                      <IconButton
                        size="medium"
                        onClick={() => {
                          setQuantity((q) => Math.max(1, q - 1));
                          setIsSaved(false);
                        }}
                        sx={{
                          bgcolor: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: 2,
                          width: 44,
                          height: 44,
                          '&:active': { transform: 'scale(0.92)' },
                        }}
                      >
                        <RemoveRoundedIcon />
                      </IconButton>

                      <TextField
                        size="small"
                        type="number"
                        inputRef={qtyInputRef}
                        value={quantity}
                        onChange={(e) => {
                          setQuantity(Math.max(1, parseInt(e.target.value) || 1));
                          setIsSaved(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleConfirmSave();
                        }}
                        sx={{
                          width: 80,
                          '& input': { textAlign: 'center', fontWeight: 800, fontSize: '1.3rem', py: 0.8 },
                        }}
                      />

                      <IconButton
                        size="medium"
                        onClick={() => {
                          setQuantity((q) => q + 1);
                          setIsSaved(false);
                        }}
                        sx={{
                          bgcolor: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: 2,
                          width: 44,
                          height: 44,
                          '&:active': { transform: 'scale(0.92)' },
                        }}
                      >
                        <AddRoundedIcon />
                      </IconButton>

                      <Typography variant="body2" sx={{ fontWeight: 800, color: '#059669', px: 1 }}>
                        {lastResult.item?.unitName || 'หน่วย'}
                      </Typography>
                    </Box>

                    {/* Quick Add Presets: +1, +5, +10 */}
                    <Box sx={{ display: 'flex', gap: 1, justifyContent: { xs: 'center', sm: 'flex-start' } }}>
                      {[1, 5, 10].map((num) => (
                        <Button
                          key={num}
                          variant="outlined"
                          size="small"
                          onClick={() => {
                            setQuantity((q) => q + num);
                            setIsSaved(false);
                          }}
                          sx={{
                            minWidth: 46,
                            height: 44,
                            borderRadius: 2,
                            fontWeight: 800,
                            borderColor: '#cbd5e1',
                            color: '#334155',
                            bgcolor: '#f8fafc',
                          }}
                        >
                          +{num}
                        </Button>
                      ))}
                      <Button
                        variant="outlined"
                        size="small"
                        color="secondary"
                        onClick={() => {
                          setQuantity(1);
                          setIsSaved(false);
                        }}
                        sx={{
                          minWidth: 50,
                          height: 44,
                          borderRadius: 2,
                          fontWeight: 700,
                          fontSize: '0.8rem',
                        }}
                      >
                        รีเซ็ต
                      </Button>
                    </Box>
                  </Box>

                  {/* Comment Box */}
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="หมายเหตุเพิ่มเติม (ถ้ามี เช่น ชำรุด/แตกหัก, เบิกด่วน, นับรอบเช้า)"
                    value={comment}
                    onChange={(e) => {
                      setComment(e.target.value);
                      setIsSaved(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleConfirmSave();
                    }}
                    slotProps={{
                      input: {
                        startAdornment: (
                          <InputAdornment position="start">
                            <CommentRoundedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />
                          </InputAdornment>
                        ),
                        sx: { borderRadius: 2, height: 44 },
                      },
                    }}
                  />

                  {/* Action Buttons: Save / Save & Scan Next / Scan Next */}
                  {isSaved ? (
                    <Button
                      fullWidth
                      variant="contained"
                      color="primary"
                      size="large"
                      startIcon={<CameraAltRoundedIcon />}
                      onClick={handleScanNext}
                      sx={{
                        py: 1.5,
                        borderRadius: 2.5,
                        fontWeight: 800,
                        fontSize: '1.05rem',
                        minHeight: 54,
                        background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
                        boxShadow: '0 6px 18px rgba(2, 132, 199, 0.35)',
                        '&:active': { transform: 'scale(0.98)' },
                      }}
                    >
                      สแกนต่อ (รายการถัดไป)
                    </Button>
                  ) : (
                    <Stack
                      sx={{
                        flexDirection: { xs: 'column', sm: 'row' },
                        gap: 1.5,
                      }}
                    >
                      <Button
                        fullWidth
                        variant="contained"
                        color="success"
                        size="large"
                        startIcon={savingRecord ? <CircularProgress size={20} color="inherit" /> : <SaveRoundedIcon />}
                        onClick={() => handleConfirmSave(false)}
                        disabled={savingRecord}
                        sx={{
                          py: 1.5,
                          borderRadius: 2.5,
                          fontWeight: 800,
                          fontSize: '1rem',
                          minHeight: 52,
                          boxShadow: '0 6px 18px rgba(16, 185, 129, 0.3)',
                          '&:active': { transform: 'scale(0.98)' },
                        }}
                      >
                        {savingRecord
                          ? 'กำลังบันทึก...'
                          : `บันทึกข้อมูล (${quantity} ${lastResult.item?.unitName || 'หน่วย'})`}
                      </Button>

                      <Button
                        fullWidth
                        variant="contained"
                        color="primary"
                        size="large"
                        startIcon={savingRecord ? <CircularProgress size={20} color="inherit" /> : <CameraAltRoundedIcon />}
                        onClick={() => handleConfirmSave(true)}
                        disabled={savingRecord}
                        sx={{
                          py: 1.5,
                          borderRadius: 2.5,
                          fontWeight: 800,
                          fontSize: '1rem',
                          minHeight: 52,
                          background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
                          boxShadow: '0 6px 18px rgba(2, 132, 199, 0.3)',
                          '&:active': { transform: 'scale(0.98)' },
                        }}
                      >
                        {savingRecord ? 'กำลังบันทึก...' : 'บันทึก & สแกนต่อ'}
                      </Button>

                      <Button
                        variant="outlined"
                        color="inherit"
                        size="large"
                        startIcon={<QrCodeScannerIcon />}
                        onClick={handleScanNext}
                        disabled={savingRecord}
                        sx={{
                          py: 1.5,
                          px: 2.5,
                          borderRadius: 2.5,
                          fontWeight: 700,
                          minHeight: 52,
                          borderColor: '#cbd5e1',
                          color: '#475569',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        สแกนต่อ
                      </Button>
                    </Stack>
                  )}
                </Stack>
              </Box>
            </Paper>
          )}
        </CardContent>
      </Card>
    </Box>
  );
};
