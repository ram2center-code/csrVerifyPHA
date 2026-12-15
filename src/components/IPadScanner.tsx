import { useState, useRef, useEffect, useMemo, type FC } from 'react';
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
  List,
  ListItemButton,
  Autocomplete,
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
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LocationOnRoundedIcon from '@mui/icons-material/LocationOnRounded';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

import type { MasterItem, ScanVerificationResult, EmployeeUser } from '../types';
import {
  queryBarcodeFromSupabase,
  searchMasterItemsInSupabase,
  fetchLastScanHistory,
  saveScanLogToSupabase,
} from '../lib/supabaseService';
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
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchCandidates, setSearchCandidates] = useState<MasterItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ScanVerificationResult | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // ข้อมูลสำหรับบันทึก (จำนวนเริ่มต้นเป็นค่าว่าง เพื่อให้พิมพ์ตัวเลขได้ทันทีโดยไม่ต้องลบเลข 1)
  const [quantity, setQuantity] = useState<string>('');
  const [qtyError, setQtyError] = useState<string | null>(null);
  const [itemLocation, setItemLocation] = useState<string>('');
  const [comment, setComment] = useState<string>('');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(false);

  // รวมรายการ Location ที่เคยมีในระบบเพื่อเป็นตัวเลือกแนะนำขณะกรอก
  const locationOptions = useMemo(() => {
    const set = new Set<string>();
    masterItems.forEach((m) => {
      const loc = (m.location || '').trim();
      if (loc) set.add(loc);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [masterItems]);

  const parsedQuantity: number | null =
    quantity.trim() === '' || Number.isNaN(Number(quantity))
      ? null
      : Math.max(0, Number(quantity));

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const containerId = 'ipad-scanner-viewport';
  const lastScannedTimeRef = useRef<number>(0);
  const scanSeqRef = useRef<number>(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const verifyCallbackRef = useRef<(code: string, fromCamera?: boolean) => void>(() => {});
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const qtyInputRef = useRef<HTMLInputElement | null>(null);

  // สร้างดัชนีค้นหา O(1) ในหน่วยความจำ เพื่อให้สแกนบาร์โค้ด/รหัสแล้วขึ้นผลทันที (< 1ms) ไม่ต้องรอเน็ต
  const { barcodeLookupMap, codeLookupMap } = useMemo(() => {
    const bMap = new Map<string, MasterItem>();
    const cMap = new Map<string, MasterItem>();
    const isDiscontinued = (name?: string) => {
      const s = (name || '').toLowerCase();
      return s.includes('งดสั่ง') || s.includes('ยกเลิก') || s.includes('not use') || s.includes('inactive');
    };

    for (const item of masterItems) {
      const codeKey = (item.itemCode || '').trim().toLowerCase();
      if (codeKey && !cMap.has(codeKey)) {
        cMap.set(codeKey, item);
      }

      const barcodeKey = (item.barcode || '').trim().toLowerCase();
      if (barcodeKey) {
        const prev = bMap.get(barcodeKey);
        // หากมีหลาย Code ใช้บาร์โค้ดเดียวกัน ให้รายการที่ใช้งานอยู่ (ไม่ใช่ *งดสั่ง*/*Not Use*) มาก่อน
        if (!prev || (isDiscontinued(prev.itemName) && !isDiscontinued(item.itemName))) {
          bMap.set(barcodeKey, item);
        }
      }
    }
    return { barcodeLookupMap: bMap, codeLookupMap: cMap };
  }, [masterItems]);

  // Auto-focus barcode input on mount or reset
  useEffect(() => {
    if (!scanning) {
      setTimeout(() => {
        barcodeInputRef.current?.focus();
      }, 300);
    }
  }, [scanning]);

  // Audio feedback helper for iPad/Web (ใช้ AudioContext ตัวเดียวซ้ำ ป้องกัน iPad/Safari หน่วงเมื่อสแกนหลายครั้ง)
  const playBeep = (type: 'success' | 'error') => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const audioCtx = audioCtxRef.current;
      if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === 'success') {
        osc.frequency.setValueAtTime(880, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.14);
      } else {
        osc.frequency.setValueAtTime(300, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
      }
    } catch {
      // Audio might be muted
    }
  };

  // ค้นหารายการแนะนำแบบ Real-time จากชื่อยา/เวชภัณฑ์, Code, Barcode หรือ Location (สำหรับกรณีไม่มีบาร์โค้ด)
  const liveSuggestions = useMemo<MasterItem[]>(() => {
    const q = manualCode.trim().toLowerCase();
    if (q.length < 2) return [];

    const scored: { item: MasterItem; score: number }[] = [];
    for (const item of masterItems) {
      const code = (item.itemCode || '').toLowerCase();
      const barcode = (item.barcode || '').toLowerCase();
      const name = (item.itemName || '').toLowerCase();
      const type = (item.medicineType || '').toLowerCase();
      const loc = (item.location || '').toLowerCase();

      let score = 0;
      if (barcode === q || code === q) score = 100;
      else if (name.startsWith(q) || code.startsWith(q)) score = 80;
      else if (name.includes(q)) score = 60;
      else if (code.includes(q) || (barcode && barcode.includes(q))) score = 50;
      else if (type.includes(q) || loc.includes(q)) score = 30;

      if (score > 0) {
        scored.push({ item, score });
      }
    }

    scored.sort((a, b) => b.score - a.score || a.item.itemName.localeCompare(b.item.itemName, 'th'));
    return scored.slice(0, 15).map((s) => s.item);
  }, [manualCode, masterItems]);

  // แสดงผลรายการที่พบทันที (< 1ms) และซิงก์ประวัติสแกนล่าสุดจาก Cloud แบบเบื้องหลังโดยไม่บล็อกหน้าจอ
  const presentFoundItemInstantly = (
    foundItem: MasterItem,
    scannedCodeLabel: string,
    syncCloudInBackground: boolean = true
  ) => {
    const seq = ++scanSeqRef.current;
    playBeep('success');
    setQuantity('');
    setQtyError(null);
    setItemLocation(foundItem.location || '');
    setComment('');
    setLastResult({
      scanTimestamp: new Date().toLocaleTimeString(),
      scannedCode: scannedCodeLabel,
      found: true,
      item: foundItem,
      verificationStatus: 'VALID',
      message: `พบข้อมูล: [${foundItem.itemCode}] ${foundItem.itemName} (${foundItem.medicineType || 'ยา/เวชภัณฑ์'})`,
    });
    setManualCode('');
    setShowSuggestions(false);
    setSearchCandidates([]);

    setTimeout(() => {
      qtyInputRef.current?.focus();
    }, 60);

    // ดึงประวัติสแกนล่าสุดจาก Supabase แบบเบื้องหลัง (ไม่ทำให้หน้าจอค้างรอเน็ต)
    if (syncCloudInBackground && isSupabaseConfigured) {
      fetchLastScanHistory(foundItem.barcode || '', foundItem.itemCode)
        .then((latest) => {
          if (!latest || scanSeqRef.current !== seq) return;
          setLastResult((prev) => {
            if (!prev || !prev.item) return prev;
            return {
              ...prev,
              item: {
                ...prev.item,
                lastScannedQty: latest.lastQty,
                lastScannedAt: latest.lastSavedAt,
                lastComment: latest.lastComment,
                lastVerifiedBy: latest.lastVerifiedBy,
              },
            };
          });
        })
        .catch(() => {});
    }
  };

  // เลือกรายการยา/เวชภัณฑ์จากรายการค้นหาด้วยชื่อ หรือผลสแกนที่เจอ
  // ใช้เฉพาะ Barcode จริงของสินค้า (หากไม่มีบาร์โค้ดให้ปล่อยว่าง '' ไม่เอา Code มาแทน)
  const handleSelectMatchedItem = async (selectedItem: MasterItem, explicitScannedCode?: string) => {
    setSaveSuccessMsg(null);
    setIsSaved(false);
    const barcodeToRecord =
      explicitScannedCode !== undefined ? explicitScannedCode : selectedItem.barcode || '';
    presentFoundItemInstantly(selectedItem, barcodeToRecord, true);
  };

  // Matching algorithm: ค้นหาจาก Cache ในหน่วยความจำก่อน (< 1ms) แล้วค่อย fallback ไป Supabase Cloud
  const verifyScannedBarcode = async (code: string, fromCamera: boolean = false) => {
    const cleanCode = code.trim();
    if (!cleanCode) return;

    // Prevent duplicate camera scans within 1.2 seconds
    const now = Date.now();
    if (fromCamera && now - lastScannedTimeRef.current < 1200) {
      return;
    }
    lastScannedTimeRef.current = now;

    // หยุดกล้องชั่วคราวทันทีเมื่อสแกนติด เพื่อไม่ให้สแกนซ้ำขณะกรอกจำนวน และให้หน้าจอบน iPad/Phone โฟกัสที่ฟอร์มได้เต็มที่
    if (fromCamera && scannerRef.current?.isScanning) {
      stopScanner();
    }

    setShowSuggestions(false);
    setSearchCandidates([]);
    setSaveSuccessMsg(null);
    setIsSaved(false);

    // 1. ค้นหาตรงตัว (Exact) ในดัชนี O(1) ในหน่วยความจำทันที (< 1ms — เร็วทันทีไม่ต้องรอเน็ต!)
    const lowerCode = cleanCode.toLowerCase();
    const cachedExact = barcodeLookupMap.get(lowerCode) || codeLookupMap.get(lowerCode) || null;
    if (cachedExact) {
      presentFoundItemInstantly(cachedExact, cachedExact.barcode || '', true);
      return;
    }

    // 2. กรณีพิมพ์ค้นหาด้วยชื่อยา/เวชภัณฑ์ และเจอในหน่วยความจำแล้ว -> แสดงทันทีไม่ต้องรอ Cloud
    if (!fromCamera && liveSuggestions.length > 0) {
      if (liveSuggestions.length === 1) {
        presentFoundItemInstantly(liveSuggestions[0], liveSuggestions[0].barcode || '', true);
        return;
      }
      setSearchCandidates(liveSuggestions);
      setShowSuggestions(true);
      return;
    }

    // 3. หากไม่พบในหน่วยความจำ จึงค่อยยิงถาม Supabase Cloud แบบ Real-time (เช่น เพิ่งมีคนเพิ่มข้อมูลใหม่)
    setSearchingCloud(true);
    try {
      let foundItem: MasterItem | null = null;
      if (isSupabaseConfigured) {
        foundItem = await queryBarcodeFromSupabase(cleanCode);
      }

      if (foundItem) {
        presentFoundItemInstantly(foundItem, foundItem.barcode || '', false);
        return;
      }

      if (!fromCamera && isSupabaseConfigured) {
        const cloudMatches = await searchMasterItemsInSupabase(cleanCode, 20);
        if (cloudMatches.length === 1) {
          presentFoundItemInstantly(cloudMatches[0], cloudMatches[0].barcode || '', true);
          return;
        }
        if (cloudMatches.length > 1) {
          setSearchCandidates(cloudMatches);
          setShowSuggestions(true);
          return;
        }
      }

      // 4. ไม่พบเลยทั้ง Barcode, Code และชื่อ
      ++scanSeqRef.current;
      playBeep('error');
      setQuantity('');
      setQtyError(null);
      setItemLocation('');
      setComment('');
      setLastResult({
        scanTimestamp: new Date().toLocaleTimeString(),
        scannedCode: cleanCode,
        found: false,
        verificationStatus: 'NOT_FOUND',
        message: `ไม่พบข้อมูล "${cleanCode}" ในฐานข้อมูล Supabase`,
      });
      setManualCode('');

      setTimeout(() => {
        qtyInputRef.current?.focus();
      }, 60);
    } catch (err: unknown) {
      console.error(err);
    } finally {
      setSearchingCloud(false);
    }
  };

  // อัปเดต ref ของ callback ล่าสุดเสมอ เพื่อไม่ให้กล้องเรียก closure เก่าที่ masterItems ยังว่างอยู่
  verifyCallbackRef.current = verifyScannedBarcode;

  // กด "สแกนต่อ" -> เคลียร์รายการเดิมแล้วเปิดกล้องพร้อมสแกนตัวถัดไปทันที
  const handleScanNext = async () => {
    setLastResult(null);
    setIsSaved(false);
    setManualCode('');
    setItemLocation('');
    setComment('');
    setQuantity('');
    setQtyError(null);
    lastScannedTimeRef.current = 0;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await startScanner();
  };

  // ฟังก์ชันกดยืนยันบันทึกข้อมูล (พร้อมจำนวน, คอมเมนต์ และ Time stamp ตอนบันทึก)
  const handleConfirmSave = async (scanNextAfter: boolean = false) => {
    if (!lastResult) return;

    if (parsedQuantity === null) {
      setQtyError('กรุณาระบุจำนวนที่นับได้ก่อนบันทึก');
      qtyInputRef.current?.focus();
      return;
    }

    setQtyError(null);
    setSavingRecord(true);
    setSaveSuccessMsg(null);

    const now = new Date();
    const formattedSavedAt = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) +
      ' (' + now.toISOString().split('T')[0] + ')';

    const systemStockQty = lastResult.item?.systemStockQty;
    const effectiveSystemStockQty = lastResult.item ? (systemStockQty ?? 0) : undefined;
    const diffQty =
      effectiveSystemStockQty !== undefined ? parsedQuantity - effectiveSystemStockQty : undefined;
    const verifiedBy = currentUser
      ? `${currentUser.employeeId} - ${currentUser.fullName}`
      : 'iPad Station';

    const cleanLocation = itemLocation.trim();
    const updatedMatchedItem = lastResult.item
      ? {
          ...lastResult.item,
          location: cleanLocation,
        }
      : undefined;

    try {
      // 1. บันทึกลง Supabase scan_audit_logs พร้อม Time stamp, Location, ยอดระบบหลัก, ผลต่าง และรหัสพนักงาน
      //    และอัปเดต location ประจำรหัส Code ใน medicine_master อัตโนมัติ
      await saveScanLogToSupabase(
        lastResult.scannedCode,
        lastResult.item,
        parsedQuantity,
        comment,
        verifiedBy,
        systemStockQty,
        diffQty,
        cleanLocation
      );

      // 2. อัปเดตข้อมูลให้กับ App ประวัติการสแกน และซิงก์ Location กลับเข้า Master Data
      const finalizedResult: ScanVerificationResult = {
        ...lastResult,
        item: updatedMatchedItem,
        location: cleanLocation,
        quantity: parsedQuantity,
        systemStockQty: systemStockQty,
        diffQty: diffQty,
        comment: comment.trim(),
        savedAt: formattedSavedAt,
        verifiedBy: verifiedBy,
      };

      onScanResult(finalizedResult);
      if (lastResult.item) {
        setLastResult((prev) =>
          prev && prev.item
            ? {
                ...prev,
                location: cleanLocation,
                item: {
                  ...prev.item,
                  location: cleanLocation,
                  lastScannedQty: parsedQuantity,
                  lastScannedAt: now.toISOString(),
                  lastComment: comment.trim(),
                  lastVerifiedBy: verifiedBy,
                },
              }
            : prev
        );
      }
      const diffText = diffQty !== undefined
        ? ` (ระบบหลัก: ${systemStockQty !== undefined ? systemStockQty : '0 (ไม่มีในระบบหลัก)'}, ผลต่าง: ${diffQty === 0 ? 'ตรงกันพอดี' : diffQty > 0 ? `+${diffQty} เกิน` : `${diffQty} ขาด`})`
        : '';
      setSaveSuccessMsg(`บันทึกเรียบร้อย: ${lastResult.item ? lastResult.item.itemName : lastResult.scannedCode} จำนวน ${parsedQuantity} ${lastResult.item?.unitName || 'หน่วย'}${diffText}`);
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
      // แสดงกล่องกล้องก่อนเรียก start() เพื่อให้ html5-qrcode คำนวณขนาด viewfinder และ qrbox ได้ถูกต้องแม่นยำ
      setScanning(true);
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));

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
          useBarCodeDetectorIfSupported: true,
          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true,
          },
          verbose: false,
        });
      }

      // ตรวจสอบว่ากล้องกำลังรันอยู่หรือไม่ก่อน start ซ้ำ
      if (scannerRef.current.isScanning) {
        return;
      }

      await scannerRef.current.start(
        { facingMode: 'environment' },
        {
          fps: 15,
          disableFlip: true, // กล้องหลังไม่ต้องถอดรหัสภาพกลับด้านซ้ำ 2 รอบ (เร็วขึ้น 2 เท่า)
          videoConstraints: {
            facingMode: 'environment',
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          qrbox: (viewfinderWidth, viewfinderHeight) => {
            const boxWidth = Math.max(180, Math.min(Math.floor(viewfinderWidth * 0.85), viewfinderWidth - 16));
            const boxHeight = Math.max(100, Math.min(Math.floor(viewfinderHeight * 0.65), viewfinderHeight - 16));
            return {
              width: boxWidth,
              height: boxHeight,
            };
          },
        },
        (decodedText) => {
          verifyCallbackRef.current(decodedText, true);
        },
        () => {
          // Tracking frame
        }
      );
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

          {/* Barcode / Code / Name Search Bar (Auto-focused) */}
          <Paper
            elevation={0}
            sx={{
              p: 1.5,
              borderRadius: '14px',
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
                placeholder="สแกนบาร์โค้ด / พิมพ์รหัส (Code) หรือ ชื่อยาและเวชภัณฑ์..."
                value={manualCode}
                onFocus={() => {
                  if (manualCode.trim().length >= 2) setShowSuggestions(true);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setManualCode(val);
                  setSearchCandidates([]);
                  setShowSuggestions(val.trim().length >= 2);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') verifyScannedBarcode(manualCode);
                  if (e.key === 'Escape') {
                    setShowSuggestions(false);
                    setSearchCandidates([]);
                  }
                }}
                disabled={searchingCloud}
                slotProps={{
                  input: {
                    startAdornment: (
                      <InputAdornment position="start">
                        <QrCodeScannerIcon sx={{ color: 'primary.main', fontSize: 22 }} />
                      </InputAdornment>
                    ),
                    endAdornment: manualCode ? (
                      <InputAdornment position="end">
                        <IconButton
                          size="small"
                          onClick={() => {
                            setManualCode('');
                            setShowSuggestions(false);
                            setSearchCandidates([]);
                            barcodeInputRef.current?.focus();
                          }}
                          aria-label="ล้างคำค้นหา"
                        >
                          <CloseRoundedIcon fontSize="small" />
                        </IconButton>
                      </InputAdornment>
                    ) : undefined,
                    sx: {
                      bgcolor: '#ffffff',
                      borderRadius: '10px',
                      fontWeight: 600,
                      fontSize: '0.98rem',
                      height: 46,
                    },
                  },
                }}
              />
              <Button
                variant="contained"
                onClick={() => verifyScannedBarcode(manualCode)}
                disabled={searchingCloud || !manualCode.trim()}
                startIcon={searchingCloud ? <CircularProgress size={18} color="inherit" /> : <SearchRoundedIcon />}
                sx={{
                  px: 3,
                  borderRadius: '10px',
                  minWidth: 120,
                  height: 46,
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  whiteSpace: 'nowrap',
                  '&.Mui-disabled': {
                    bgcolor: '#cbd5e1',
                    color: '#64748b',
                  },
                }}
              >
                {searchingCloud ? 'ค้นหา...' : 'ค้นหา'}
              </Button>
            </Box>

            {/* รายการแนะนำทันทีเมื่อพิมพ์ชื่อยา/เวชภัณฑ์ หรือรหัส (กรณีไม่มีบาร์โค้ด) */}
            {showSuggestions && (searchCandidates.length > 0 || liveSuggestions.length > 0) && (
              <Box
                sx={{
                  mt: 1.25,
                  bgcolor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.1)',
                }}
              >
                <Box
                  sx={{
                    px: 1.75,
                    py: 0.9,
                    bgcolor: '#f8fafc',
                    borderBottom: '1px solid #e2e8f0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 1,
                  }}
                >
                  <Typography variant="caption" sx={{ fontWeight: 800, color: '#0369a1' }}>
                    พบ {(searchCandidates.length > 0 ? searchCandidates : liveSuggestions).length} รายการที่ตรงกับ "{manualCode.trim()}" — แตะเลือกรายการเพื่อบันทึกจำนวน
                  </Typography>
                  <IconButton
                    size="small"
                    onClick={() => {
                      setShowSuggestions(false);
                      setSearchCandidates([]);
                    }}
                  >
                    <CloseRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Box>
                <List
                  dense
                  disablePadding
                  sx={{ maxHeight: 320, overflowY: 'auto' }}
                >
                  {(searchCandidates.length > 0 ? searchCandidates : liveSuggestions).map((item, idx, arr) => (
                    <ListItemButton
                      key={item.id || `${item.itemCode}-${idx}`}
                      onClick={() => handleSelectMatchedItem(item)}
                      sx={{
                        py: 1.15,
                        px: 1.75,
                        borderBottom: idx < arr.length - 1 ? '1px solid #f1f5f9' : 'none',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        gap: 0.5,
                        '&:hover': { bgcolor: alpha('#0284c7', 0.06) },
                      }}
                    >
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#0f172a', lineHeight: 1.35 }}>
                        {item.itemName}
                      </Typography>
                      <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', alignItems: 'center' }}>
                        <Chip
                          size="small"
                          label={`Code: ${item.itemCode}`}
                          sx={{ height: 20, fontSize: '0.72rem', fontFamily: 'monospace', fontWeight: 700, bgcolor: alpha('#0284c7', 0.1), color: '#0369a1' }}
                        />
                        {item.barcode ? (
                          <Chip
                            size="small"
                            label={`Barcode: ${item.barcode}`}
                            sx={{ height: 20, fontSize: '0.72rem', fontFamily: 'monospace', fontWeight: 600, bgcolor: '#f1f5f9', color: '#334155' }}
                          />
                        ) : (
                          <Chip
                            size="small"
                            label="ไม่มีบาร์โค้ด"
                            variant="outlined"
                            sx={{ height: 20, fontSize: '0.7rem', fontWeight: 600, borderColor: '#cbd5e1', color: '#64748b' }}
                          />
                        )}
                        {item.unitName && (
                          <Chip
                            size="small"
                            label={item.unitName}
                            variant="outlined"
                            sx={{ height: 20, fontSize: '0.7rem', fontWeight: 700, borderColor: '#cbd5e1', color: '#059669' }}
                          />
                        )}
                        {item.location && (
                          <Chip
                            size="small"
                            label={`Loc: ${item.location}`}
                            sx={{ height: 20, fontSize: '0.7rem', fontWeight: 700, bgcolor: alpha('#0d9488', 0.1), color: '#0f766e' }}
                          />
                        )}
                        {item.medicineType && (
                          <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.72rem' }}>
                            • {item.medicineType}
                          </Typography>
                        )}
                      </Box>
                    </ListItemButton>
                  ))}
                </List>
              </Box>
            )}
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
                    <Box sx={{ p: { xs: 1.25, sm: 1.5 }, borderRadius: 2, bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 600 }}>
                        รหัสสินค้า (Code)
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 800, color: 'primary.main', fontFamily: 'monospace', wordBreak: 'break-all', fontSize: { xs: '0.9rem', sm: '1rem' } }}>
                        {lastResult.item.itemCode}
                      </Typography>
                    </Box>
                  </Grid>

                  <Grid size={{ xs: 6, sm: 3 }}>
                    <Box sx={{ p: { xs: 1.25, sm: 1.5 }, borderRadius: 2, bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 600 }}>
                        บาร์โค้ด (Barcode)
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 800, fontFamily: 'monospace', wordBreak: 'break-all', fontSize: { xs: '0.88rem', sm: '1rem' }, color: lastResult.item.barcode ? 'text.primary' : 'text.disabled' }}>
                        {lastResult.item.barcode || '-'}
                      </Typography>
                    </Box>
                  </Grid>

                  {(lastResult.item.standardPack || lastResult.item.packageUnit || lastResult.item.location) && (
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
                            Package Unit: <strong>{lastResult.item.packageUnit}</strong>
                          </Typography>
                        )}
                        {lastResult.item.location && (
                          <Typography variant="caption" sx={{ fontWeight: 700, color: '#0f766e' }}>
                            Location: <strong>{lastResult.item.location}</strong>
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

              {/* Live Comparison Box: ยอดระบบหลัก vs ยอดนับล่าสุด (ถ้าเคยนับ) vs รอบนี้ vs ผลต่าง */}
              {lastResult.item && (() => {
                const hasPrevCount = lastResult.item.lastScannedQty !== undefined;
                const colSize = hasPrevCount ? { xs: 6, sm: 3 } : { xs: 4, sm: 4 };
                const sys = lastResult.item.systemStockQty;
                const activeCountForDiff = parsedQuantity !== null ? parsedQuantity : lastResult.item.lastScannedQty;
                const isShowingPrevDiff = parsedQuantity === null && hasPrevCount;

                return (
                  <Paper
                    elevation={0}
                    sx={{
                      p: { xs: 1.5, sm: 2 },
                      mb: 2,
                      borderRadius: '14px',
                      bgcolor: '#ffffff',
                      border: '1.5px solid #e2e8f0',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 1.5 }}>
                      <Typography variant="caption" sx={{ fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                        📊 เปรียบเทียบยอดระบบหลัก & นับจริง (Stock Reconciliation)
                      </Typography>
                      {hasPrevCount && (
                        <Chip
                          size="small"
                          color="warning"
                          label={`เคยนับแล้ว • ยอดล่าสุด ${lastResult.item.lastScannedQty} ${lastResult.item.unitName || 'หน่วย'}`}
                          sx={{ fontWeight: 800, fontSize: '0.72rem', height: 24 }}
                        />
                      )}
                    </Box>

                    <Grid container spacing={{ xs: 1, sm: 1.5 }} sx={{ alignItems: 'stretch' }}>
                      {/* 1. ยอดในระบบหลัก */}
                      <Grid size={colSize}>
                        <Box sx={{ p: { xs: 1, sm: 1.5 }, height: '100%', borderRadius: '12px', bgcolor: '#f8fafc', border: '1px solid #e2e8f0', textAlign: 'center' }}>
                          <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, display: 'block', fontSize: { xs: '0.68rem', sm: '0.72rem' } }}>
                            ยอดระบบหลัก
                          </Typography>
                          <Typography variant="h5" sx={{ fontWeight: 800, color: sys !== undefined ? '#0f172a' : '#64748b', mt: 0.3, fontSize: { xs: '1.2rem', sm: '1.5rem' } }}>
                            {sys !== undefined ? sys : 0}
                          </Typography>
                          <Typography variant="caption" sx={{ color: sys !== undefined ? '#94a3b8' : '#b45309', fontSize: '0.68rem', fontWeight: sys !== undefined ? 400 : 600 }}>
                            {sys !== undefined ? (lastResult.item.unitName || 'หน่วย') : 'ไม่มีในระบบหลัก'}
                          </Typography>
                        </Box>
                      </Grid>

                      {/* 2. ยอดนับล่าสุด (แสดงเมื่อรายการนี้เคยนับไปแล้ว) */}
                      {hasPrevCount && (
                        <Grid size={colSize}>
                          <Box sx={{ p: { xs: 1, sm: 1.5 }, height: '100%', borderRadius: '12px', bgcolor: '#fffbeb', border: '1.5px solid #f59e0b', textAlign: 'center' }}>
                            <Typography variant="caption" sx={{ color: '#b45309', fontWeight: 800, display: 'block', fontSize: { xs: '0.68rem', sm: '0.72rem' } }}>
                              ยอดนับล่าสุด
                            </Typography>
                            <Typography variant="h5" sx={{ fontWeight: 800, color: '#d97706', mt: 0.3, fontSize: { xs: '1.2rem', sm: '1.5rem' } }}>
                              {lastResult.item.lastScannedQty}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#b45309', fontSize: '0.68rem', fontWeight: 600 }}>
                              {lastResult.item.unitName || 'หน่วย'}
                            </Typography>
                          </Box>
                        </Grid>
                      )}

                      {/* 3. ยอดที่นับได้จริงรอบนี้ */}
                      <Grid size={colSize}>
                        <Box sx={{ p: { xs: 1, sm: 1.5 }, height: '100%', borderRadius: '12px', bgcolor: alpha('#0284c7', 0.08), border: '1.5px solid #0284c7', textAlign: 'center' }}>
                          <Typography variant="caption" sx={{ color: 'primary.dark', fontWeight: 800, display: 'block', fontSize: { xs: '0.68rem', sm: '0.72rem' } }}>
                            นับจริงรอบนี้
                          </Typography>
                          <Typography variant="h5" sx={{ fontWeight: 800, color: parsedQuantity !== null ? 'primary.main' : '#94a3b8', mt: 0.3, fontSize: { xs: '1.2rem', sm: '1.5rem' } }}>
                            {parsedQuantity !== null ? parsedQuantity : '-'}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'primary.dark', fontSize: '0.68rem', fontWeight: 600 }}>
                            {lastResult.item.unitName || 'หน่วย'}
                          </Typography>
                        </Box>
                      </Grid>

                      {/* 4. ผลต่าง Diff */}
                      <Grid size={colSize}>
                        {(() => {
                          if (activeCountForDiff === undefined || activeCountForDiff === null) {
                            return (
                              <Box sx={{ p: { xs: 1, sm: 1.5 }, height: '100%', borderRadius: '12px', bgcolor: '#f8fafc', border: '1px dashed #cbd5e1', textAlign: 'center' }}>
                                <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700, display: 'block', fontSize: { xs: '0.68rem', sm: '0.72rem' } }}>
                                  ผลต่าง (Diff)
                                </Typography>
                                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#94a3b8', mt: 0.8, fontSize: { xs: '0.74rem', sm: '0.875rem' } }}>
                                  รอระบุจำนวน
                                </Typography>
                              </Box>
                            );
                          }
                          const effectiveSys = sys ?? 0;
                          const diff = activeCountForDiff - effectiveSys;
                          const isMatch = diff === 0;
                          const isOver = diff > 0;
                          return (
                            <Box
                              sx={{
                                p: { xs: 1, sm: 1.5 },
                                height: '100%',
                                borderRadius: '12px',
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
                                  fontSize: { xs: '0.66rem', sm: '0.72rem' },
                                }}
                              >
                                {isMatch ? 'ยอดตรงกันพอดี' : isOver ? 'ยอดเกิน (+)' : 'ยอดขาด (-)'}
                                {isShowingPrevDiff ? ' (ล่าสุด)' : ''}
                              </Typography>
                              <Typography
                                variant="h5"
                                sx={{
                                  fontWeight: 800,
                                  color: isMatch ? '#065f46' : isOver ? '#1e40af' : '#991b1b',
                                  mt: 0.3,
                                  fontSize: { xs: '1.2rem', sm: '1.5rem' },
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
                );
              })()}

              {/* Last Scanned History Badge */}
              {lastResult.item && lastResult.item.lastScannedQty !== undefined && (
                <Box
                  sx={{
                    p: 1.25,
                    mb: 2,
                    borderRadius: '10px',
                    bgcolor: '#fffbeb',
                    border: '1px dashed #f59e0b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 1,
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <NumbersRoundedIcon sx={{ fontSize: 18, color: '#d97706' }} />
                    <Typography variant="body2" sx={{ fontWeight: 600, color: '#78350f', fontSize: '0.85rem' }}>
                      ประวัตินับล่าสุด: <strong style={{ color: '#b45309' }}>{lastResult.item.lastScannedQty}</strong> {lastResult.item.unitName || 'หน่วย'}
                      {lastResult.item.lastComment && (
                        <span style={{ color: '#92400e', marginLeft: 6 }}>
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
                        p: 0.6,
                        bgcolor: '#f8fafc',
                        borderRadius: '12px',
                        border: '1.5px solid #cbd5e1',
                        width: { xs: '100%', sm: 'auto' },
                      }}
                    >
                      <IconButton
                        size="medium"
                        onClick={() => {
                          setQuantity(String(Math.max(0, (parsedQuantity ?? 0) - 1)));
                          setQtyError(null);
                          setIsSaved(false);
                        }}
                        sx={{
                          bgcolor: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '10px',
                          width: 44,
                          height: 44,
                          '&:active': { transform: 'scale(0.92)' },
                        }}
                      >
                        <RemoveRoundedIcon />
                      </IconButton>

                      <TextField
                        size="small"
                        type="text"
                        inputRef={qtyInputRef}
                        placeholder="ระบุ"
                        value={quantity}
                        error={Boolean(qtyError)}
                        onChange={(e) => {
                          // อนุญาตให้ลบจนว่างได้ และพิมพ์ตัวเลขจำนวนเต็มได้ทันที (รองรับ 0 ด้วย)
                          const digitsOnly = e.target.value.replace(/[^0-9]/g, '');
                          setQuantity(digitsOnly);
                          setQtyError(null);
                          setIsSaved(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleConfirmSave();
                        }}
                        slotProps={{
                          htmlInput: {
                            inputMode: 'numeric',
                            pattern: '[0-9]*',
                          },
                        }}
                        sx={{
                          width: 96,
                          '& .MuiOutlinedInput-root': { borderRadius: '10px', bgcolor: '#ffffff' },
                          '& input': { textAlign: 'center', fontWeight: 800, fontSize: '1.3rem', py: 0.8 },
                        }}
                      />

                      <IconButton
                        size="medium"
                        onClick={() => {
                          setQuantity(String((parsedQuantity ?? 0) + 1));
                          setQtyError(null);
                          setIsSaved(false);
                        }}
                        sx={{
                          bgcolor: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '10px',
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
                    <Box sx={{ display: 'flex', gap: 1, justifyContent: { xs: 'center', sm: 'flex-start' }, flexWrap: 'wrap' }}>
                      {[1, 5, 10].map((num) => (
                        <Button
                          key={num}
                          variant="outlined"
                          size="small"
                          onClick={() => {
                            setQuantity(String((parsedQuantity ?? 0) + num));
                            setQtyError(null);
                            setIsSaved(false);
                          }}
                          sx={{
                            minWidth: 52,
                            height: 44,
                            borderRadius: '10px',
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
                          setQuantity('');
                          setQtyError(null);
                          setIsSaved(false);
                          qtyInputRef.current?.focus();
                        }}
                        sx={{
                          minWidth: 68,
                          height: 44,
                          borderRadius: '10px',
                          fontWeight: 700,
                          fontSize: '0.82rem',
                        }}
                      >
                        ล้างค่า
                      </Button>
                    </Box>
                  </Box>

                  {qtyError && (
                    <Typography variant="caption" color="error" sx={{ fontWeight: 700, mt: -1 }}>
                      * {qtyError}
                    </Typography>
                  )}

                  {/* Location Box (เก็บ/แก้ไข Location ของรหัส Code นี้ได้ทันทีหน้างาน) */}
                  <Autocomplete
                    freeSolo
                    size="small"
                    options={locationOptions}
                    value={itemLocation}
                    onInputChange={(_, newValue) => {
                      setItemLocation(newValue);
                      setIsSaved(false);
                    }}
                    onChange={(_, newValue) => {
                      setItemLocation(typeof newValue === 'string' ? newValue : '');
                      setIsSaved(false);
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        fullWidth
                        placeholder="Location / สถานที่จัดเก็บ / ชั้นวาง (เช่น A1-02, ตู้เย็น, คลังยา)"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.defaultPrevented) handleConfirmSave();
                        }}
                        slotProps={{
                          ...params.slotProps,
                          input: {
                            ...params.slotProps.input,
                            startAdornment: (
                              <>
                                <InputAdornment position="start">
                                  <LocationOnRoundedIcon sx={{ fontSize: 18, color: '#0d9488' }} />
                                </InputAdornment>
                                {params.slotProps.input?.startAdornment}
                              </>
                            ),
                            sx: { borderRadius: '10px', minHeight: 44, bgcolor: '#f0fdfa' },
                          },
                        }}
                      />
                    )}
                  />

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
                        sx: { borderRadius: '10px', height: 44 },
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
                        borderRadius: '10px',
                        fontWeight: 800,
                        fontSize: '1.05rem',
                        minHeight: 52,
                        background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
                        boxShadow: '0 6px 18px rgba(2, 132, 199, 0.35)',
                        '&:active': { transform: 'scale(0.98)' },
                      }}
                    >
                      สแกนต่อ (รายการถัดไป)
                    </Button>
                  ) : (
                    <Box
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr auto' },
                        gap: 1.5,
                        alignItems: 'stretch',
                      }}
                    >
                      <Button
                        variant="contained"
                        color="success"
                        size="large"
                        startIcon={savingRecord ? <CircularProgress size={20} color="inherit" /> : <SaveRoundedIcon />}
                        onClick={() => handleConfirmSave(false)}
                        disabled={savingRecord || parsedQuantity === null}
                        sx={{
                          py: 1.4,
                          px: 2,
                          borderRadius: '10px',
                          fontWeight: 800,
                          fontSize: '0.98rem',
                          minHeight: 50,
                          bgcolor: '#059669',
                          boxShadow: '0 4px 14px rgba(5, 150, 105, 0.28)',
                          '&:hover': { bgcolor: '#047857' },
                          '&.Mui-disabled': {
                            bgcolor: '#e2e8f0',
                            color: '#94a3b8',
                            boxShadow: 'none',
                          },
                          '&:active': { transform: 'scale(0.98)' },
                        }}
                      >
                        {savingRecord
                          ? 'กำลังบันทึก...'
                          : parsedQuantity !== null
                          ? `บันทึกข้อมูล (${parsedQuantity} ${lastResult.item?.unitName || 'หน่วย'})`
                          : 'บันทึกข้อมูล'}
                      </Button>

                      <Button
                        variant="contained"
                        color="primary"
                        size="large"
                        startIcon={savingRecord ? <CircularProgress size={20} color="inherit" /> : <CameraAltRoundedIcon />}
                        onClick={() => handleConfirmSave(true)}
                        disabled={savingRecord || parsedQuantity === null}
                        sx={{
                          py: 1.4,
                          px: 2,
                          borderRadius: '10px',
                          fontWeight: 800,
                          fontSize: '0.98rem',
                          minHeight: 50,
                          background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
                          boxShadow: '0 4px 14px rgba(2, 132, 199, 0.28)',
                          '&.Mui-disabled': {
                            background: '#e2e8f0',
                            color: '#94a3b8',
                            boxShadow: 'none',
                          },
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
                          py: 1.4,
                          px: 2.5,
                          minWidth: { xs: '100%', sm: 138 },
                          borderRadius: '10px',
                          fontWeight: 700,
                          fontSize: '0.95rem',
                          minHeight: 50,
                          bgcolor: '#ffffff',
                          borderColor: '#cbd5e1',
                          color: '#334155',
                          whiteSpace: 'nowrap',
                          '&:hover': {
                            bgcolor: '#f8fafc',
                            borderColor: '#94a3b8',
                          },
                        }}
                      >
                        สแกนต่อ
                      </Button>
                    </Box>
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
