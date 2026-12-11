import React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Typography,
  Grid,
  Paper,
  Chip,
  Stack,
  Alert,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  alpha,
} from '@mui/material';
import MenuBookRoundedIcon from '@mui/icons-material/MenuBookRounded';
import QrCodeScannerRoundedIcon from '@mui/icons-material/QrCodeScannerRounded';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import EditNoteRoundedIcon from '@mui/icons-material/EditNoteRounded';
import AssessmentRoundedIcon from '@mui/icons-material/AssessmentRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import PrintRoundedIcon from '@mui/icons-material/PrintRounded';
import TipsAndUpdatesRoundedIcon from '@mui/icons-material/TipsAndUpdatesRounded';
import HelpOutlineRoundedIcon from '@mui/icons-material/HelpOutlineRounded';

interface UserGuideViewProps {
  onGoToScan?: () => void;
}

export const UserGuideView: React.FC<UserGuideViewProps> = ({ onGoToScan }) => {
  const quickSteps = [
    {
      step: '1',
      title: 'สแกนหรือค้นหารายการ',
      color: '#0284c7',
      icon: <QrCodeScannerRoundedIcon />,
      desc: 'เปิดเมนู "iPad Scan Check" แล้วกดปุ่ม "สแกน" เพื่อใช้กล้องส่องบาร์โค้ด หรือใช้ปืนยิงบาร์โค้ดลงในช่องค้นหาได้เลย',
      tip: 'ไม่มีบาร์โค้ด? พิมพ์ "ชื่อยา/เวชภัณฑ์" หรือ "Code" อย่างน้อย 2 ตัวอักษร แล้วแตะเลือกรายการที่เด้งขึ้นมาได้ทันที',
    },
    {
      step: '2',
      title: 'กรอกจำนวนที่นับได้จริง',
      color: '#0d9488',
      icon: <EditNoteRoundedIcon />,
      desc: 'หลังสแกนติด ช่องจำนวนจะว่างไว้พร้อมพิมพ์ทันที พิมพ์ตัวเลขที่นับได้ (ใส่ 0 ได้หากของหมด) หรือกดปุ่ม +1 / +5 / +10 / ล้างค่า',
      tip: 'สามารถพิมพ์หมายเหตุเพิ่มเติม เช่น ชำรุด, แตกหัก หรือใกล้หมดอายุ ก่อนกดบันทึกได้',
    },
    {
      step: '3',
      title: 'กดบันทึก & สแกนต่อ',
      color: '#059669',
      icon: <CheckCircleOutlineRoundedIcon />,
      desc: 'กด "บันทึกข้อมูล" เพื่อเก็บยอดลงระบบ หรือกด "บันทึก & สแกนต่อ" เพื่อให้ระบบเปิดกล้องเตรียมสแกนรายการถัดไปอัตโนมัติ',
      tip: 'ระบบบันทึกชื่อพนักงานผู้ตรวจนับและเวลา (Timestamp) ให้อัตโนมัติทุกครั้ง',
    },
    {
      step: '4',
      title: 'ตรวจสอบยอดและส่งออก Excel',
      color: '#6366f1',
      icon: <AssessmentRoundedIcon />,
      desc: 'เปิดเมนู "Stock Reconciliation" เพื่อดูยอดขาด/เกินเทียบกับระบบหลัก หรือเข้า "Scan History" เพื่อค้นหาและ Export เป็น Excel',
      tip: 'ตอน Export หน้า Scan History ค่าเริ่มต้นจะส่งออกเฉพาะ "ยอดล่าสุดของแต่ละ Code" เพื่อไม่ให้รายการซ้ำ',
    },
  ];

  const menuSummary = [
    {
      menu: 'iPad Scan Check',
      thai: 'สแกนและตรวจนับหน้างาน',
      usage: 'ใช้กล้องสแกนบาร์โค้ด ยิงปืน หรือพิมพ์ชื่อยา/เวชภัณฑ์ (กรณีไม่มีบาร์โค้ด) เพื่อกรอกจำนวนที่นับได้จริงและบันทึก',
    },
    {
      menu: 'Stock Reconciliation',
      thai: 'เปรียบเทียบยอดขาด / เกิน',
      usage: 'ดูสรุปยอดนับจริงเทียบกับยอดระบบหลัก แยกสถานะ ตรงกัน (MATCH), ยอดขาด, ยอดเกิน, ยังไม่ได้นับ และ Export รายงานได้',
    },
    {
      menu: 'Main System Stock',
      thai: 'ดูยอดคงคลังจากระบบหลัก',
      usage: 'ค้นหาและดูรายการยอดคงคลังที่นำเข้าจากระบบหลัก กรองตามประเภท หน่วยนับ หรือเลือกดูเฉพาะรายการที่มียอดได้',
    },
    {
      menu: 'Manual Master',
      thai: 'ค้นหารายการยาและเวชภัณฑ์',
      usage: 'ดูฐานข้อมูลยาและเวชภัณฑ์ทั้งหมด ค้นหาด้วย Code, Barcode, ชื่อ, Location และ Export เป็นไฟล์ Excel ได้',
    },
    {
      menu: 'Scan History',
      thai: 'ประวัติการสแกน & Export Excel',
      usage: 'ค้นหาและกรองตามช่วงวันที่ / เพิ่มเลือกหลายวัน, ผู้บันทึก, สถานะ, โหมดแสดงยอดล่าสุด และส่งออก Excel (ค่าเริ่มต้นเอาเฉพาะยอดล่าสุดของแต่ละ Code) พร้อมแท็บ Log การล้างประวัติ',
    },
  ];

  const faqs = [
    {
      q: 'ถ้านับผิดและกดบันทึกไปแล้ว ต้องทำอย่างไร?',
      a: 'สามารถสแกนบาร์โค้ดหรือค้นหารายการเดิมแล้วกรอก "จำนวนที่ถูกต้อง" กดบันทึกใหม่ได้เลย ระบบจะยึด "ยอดล่าสุด" ทับยอดเดิมให้อัตโนมัติในหน้า Stock Reconciliation และตอน Export Excel ค่าเริ่มต้น (โดยยังคงเก็บประวัติเดิมไว้ใน Scan History เพื่อตรวจสอบย้อนหลัง)',
    },
    {
      q: 'ยาหรือเวชภัณฑ์บางตัวไม่มีบาร์โค้ด (หรือบาร์โค้ดลอก/ยิงไม่ติด) ทำอย่างไร?',
      a: 'ไม่ต้องใช้กล้องสแกนครับ ให้พิมพ์ "ชื่อยา/เวชภัณฑ์" หรือ "รหัส Code" ลงในช่องค้นหาหน้า iPad Scan Check ตั้งแต่ 2 ตัวอักษรขึ้นไป ระบบจะแสดงรายการแนะนำให้แตะเลือก จากนั้นกรอกจำนวนและบันทึกได้เหมือนปกติ โดยช่อง BARCODE ในประวัติและไฟล์ Excel จะปล่อยว่าง (-) ตามจริง ไม่เอา Code มาใส่แทน',
    },
    {
      q: 'กดปุ่ม "สแกน" แล้วกล้องไม่เปิดบน iPad หรือมือถือ?',
      a: '1) ตรวจสอบว่ากดปุ่ม "อนุญาต (Allow)" ให้เว็บใช้กล้องแล้ว 2) ตรวจสอบว่าไม่ได้เปิดกล้องค้างไว้ในแอปอื่น 3) ลองรีเฟรชหน้าเว็บ (Reload) แล้วกดปุ่มสแกนใหม่อีกครั้ง',
    },
    {
      q: 'เวลา Export ประวัติการสแกน ทำไมจำนวนแถวน้อยกว่าประวัติทั้งหมด?',
      a: 'เพราะค่าเริ่มต้นของการ Export จะคัดเฉพาะ "ยอดล่าสุดของแต่ละ Code" (1 รหัส = 1 แถว) เพื่อความสะดวกในการนำไปสรุปยอด หากต้องการประวัติการสแกนทั้งหมดทุกรอบ ให้กดปุ่ม "ตัวเลือก Export" แล้วเลือก "ประวัติทั้งหมดทุกรอบการสแกน"',
    },
    {
      q: 'ต้องการแก้ไขข้อมูลยา, นำเข้าไฟล์ Excel, ล้างประวัติ หรือเปลี่ยนรหัสผ่าน ต้องทำอย่างไร?',
      a: 'การนำเข้า/แก้ไข Master Data และการจัดการบัญชีพนักงานเป็นสิทธิ์ของ Admin ส่วนปุ่ม "ล้างประวัติการสแกน" จะขึ้นเฉพาะบัญชีที่ Admin เปิดสิทธิ์ล้าง History ให้เท่านั้น (และทุกครั้งที่ล้างประวัติ ระบบจะบันทึก Log ผู้ดำเนินการ วัน-เวลา และเหตุผลไว้ตรวจสอบย้อนหลัง)',
    },
  ];

  return (
    <Box>
      {/* Header Banner */}
      <Card
        elevation={0}
        sx={{
          borderRadius: 3,
          mb: 3,
          border: '1px solid rgba(226, 232, 240, 0.9)',
          background: 'linear-gradient(135deg, #ffffff 0%, #f0f9ff 100%)',
        }}
      >
        <CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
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
                  width: 54,
                  height: 54,
                  borderRadius: '14px',
                  bgcolor: alpha('#0284c7', 0.12),
                  color: 'primary.main',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <MenuBookRoundedIcon sx={{ fontSize: 32 }} />
              </Box>
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                  <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a' }}>
                    คู่มือการใช้งาน (User Guide)
                  </Typography>
                  <Chip
                    label="สำหรับผู้ใช้งานทั่วไป"
                    size="small"
                    color="primary"
                    sx={{ fontWeight: 700 }}
                  />
                  <Chip
                    label="เวอร์ชันล่าสุด"
                    size="small"
                    color="success"
                    variant="outlined"
                    sx={{ fontWeight: 700, bgcolor: '#ffffff' }}
                  />
                </Box>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4 }}>
                  ขั้นตอนการสแกนตรวจนับยาและเวชภัณฑ์ การค้นหาด้วยชื่อ การแก้ไขยอดที่นับผิด และการส่งออกรายงาน Excel
                </Typography>
              </Box>
            </Box>

            <Box sx={{ display: 'flex', gap: 1.25, flexWrap: 'wrap' }}>
              {onGoToScan && (
                <Button
                  variant="contained"
                  color="primary"
                  startIcon={<QrCodeScannerRoundedIcon />}
                  onClick={onGoToScan}
                  sx={{
                    borderRadius: '10px',
                    fontWeight: 700,
                    background: 'linear-gradient(135deg, #0284c7 0%, #0d9488 100%)',
                  }}
                >
                  เริ่มสแกนตรวจนับ
                </Button>
              )}
              <Button
                variant="outlined"
                startIcon={<PrintRoundedIcon />}
                onClick={() => window.print()}
                sx={{ borderRadius: '10px', fontWeight: 700 }}
              >
                พิมพ์คู่มือ
              </Button>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      {/* 4-Step Quick Start Guide */}
      <Typography variant="h6" sx={{ fontWeight: 800, mb: 1.5, color: '#0f172a' }}>
        ขั้นตอนการตรวจนับหน้างานแบบรวดเร็ว (4 ขั้นตอน)
      </Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {quickSteps.map((item) => (
          <Grid size={{ xs: 12, sm: 6 }} key={item.step}>
            <Paper
              elevation={0}
              sx={{
                p: 2.5,
                height: '100%',
                borderRadius: 3,
                border: '1px solid #e2e8f0',
                bgcolor: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                gap: 1.25,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
                <Box
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: '10px',
                    bgcolor: item.color,
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {item.step}
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: item.color }}>
                  {item.icon}
                  <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a' }}>
                    {item.title}
                  </Typography>
                </Box>
              </Box>

              <Typography variant="body2" sx={{ color: '#334155', lineHeight: 1.65 }}>
                {item.desc}
              </Typography>

              <Box
                sx={{
                  mt: 'auto',
                  p: 1.25,
                  borderRadius: 2,
                  bgcolor: alpha(item.color, 0.06),
                  border: `1px dashed ${alpha(item.color, 0.35)}`,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 0.9,
                }}
              >
                <TipsAndUpdatesRoundedIcon sx={{ fontSize: 18, color: item.color, mt: 0.15, flexShrink: 0 }} />
                <Typography variant="caption" sx={{ color: '#334155', fontWeight: 600, lineHeight: 1.5 }}>
                  {item.tip}
                </Typography>
              </Box>
            </Paper>
          </Grid>
        ))}
      </Grid>

      {/* Special Highlight: Searching Without Barcode & Fixing Wrong Counts */}
      <Alert
        icon={<SearchRoundedIcon />}
        severity="info"
        sx={{ mb: 3, borderRadius: 2.5, border: '1px solid #bae6fd' }}
      >
        <Typography variant="subtitle2" sx={{ fontWeight: 800, mb: 0.5 }}>
          ทริคสำคัญสำหรับหน้างานจริง
        </Typography>
        <Typography variant="body2" sx={{ lineHeight: 1.7 }}>
          • <strong>สินค้าไม่มีบาร์โค้ด:</strong> พิมพ์ชื่อยา/เวชภัณฑ์ หรือรหัส <code>Code</code> ในช่องสแกนหน้าแรก แล้วแตะเลือกรายการที่แสดงด้านล่างได้เลย<br />
          • <strong>นับจำนวนผิด:</strong> ไม่ต้องแจ้งลบ เพียงสแกนหรือค้นหาตัวเดิมแล้วใส่จำนวนใหม่กดบันทึก ระบบจะใช้ยอดล่าสุดทับยอดเดิมให้อัตโนมัติ<br />
          • <strong>สินค้าหมดสต็อก (เหลือ 0):</strong> สามารถพิมพ์เลข <code>0</code> แล้วกดบันทึกเพื่อยืนยันว่าได้ตรวจนับแล้ว
        </Typography>
      </Alert>

      {/* Menu Overview: Stacked Cards on Phone (xs), Sharp-Cornered Table on Tablet/Desktop (sm+) */}
      <Paper
        elevation={0}
        sx={{
          mb: 3,
          borderRadius: 0,
          border: '1px solid #e2e8f0',
          bgcolor: '#ffffff',
          overflow: 'hidden',
        }}
      >
        <Box sx={{ p: 2, borderBottom: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 800, color: '#0f172a' }}>
            สรุปหน้าที่ของแต่ละเมนูในระบบ
          </Typography>
        </Box>

        {/* Mobile Stacked View (พอดีจอมือถือ ไม่ล้นขอบและไม่ยืดความสูงแถว) */}
        <Box sx={{ display: { xs: 'flex', sm: 'none' }, flexDirection: 'column' }}>
          {menuSummary.map((row, idx) => (
            <Box
              key={row.menu}
              sx={{
                p: 2,
                borderBottom: idx < menuSummary.length - 1 ? '1px solid #e2e8f0' : 'none',
                display: 'flex',
                flexDirection: 'column',
                gap: 0.5,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 0.75 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: 'primary.main' }}>
                  {row.menu}
                </Typography>
                <Chip
                  label={row.thai}
                  size="small"
                  sx={{ fontWeight: 700, fontSize: '0.72rem', bgcolor: '#f1f5f9', color: '#334155' }}
                />
              </Box>
              <Typography variant="body2" sx={{ color: '#475569', lineHeight: 1.6, fontSize: '0.84rem' }}>
                {row.usage}
              </Typography>
            </Box>
          ))}
        </Box>

        {/* Tablet / Desktop Table View */}
        <TableContainer sx={{ display: { xs: 'none', sm: 'block' }, borderRadius: 0 }}>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ '& th': { bgcolor: '#f8fafc', fontWeight: 800, color: '#475569' } }}>
                <TableCell sx={{ width: 200 }}>ชื่อเมนู</TableCell>
                <TableCell sx={{ width: 210 }}>หน้าที่หลัก</TableCell>
                <TableCell>การใช้งาน</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {menuSummary.map((row) => (
                <TableRow key={row.menu} hover>
                  <TableCell sx={{ fontWeight: 800, color: 'primary.main', whiteSpace: 'nowrap' }}>
                    {row.menu}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap' }}>
                    {row.thai}
                  </TableCell>
                  <TableCell sx={{ color: '#475569', lineHeight: 1.55 }}>
                    {row.usage}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* FAQ Section */}
      <Box sx={{ mb: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
          <HelpOutlineRoundedIcon color="primary" />
          <Typography variant="h6" sx={{ fontWeight: 800, color: '#0f172a' }}>
            คำถามที่พบบ่อย (FAQ)
          </Typography>
        </Box>

        {faqs.map((item, index) => (
          <Accordion
            key={index}
            elevation={0}
            defaultExpanded={index === 0}
            sx={{
              mb: 1,
              border: '1px solid #e2e8f0',
              borderRadius: '10px !important',
              '&:before': { display: 'none' },
              overflow: 'hidden',
            }}
          >
            <AccordionSummary expandIcon={<ExpandMoreRoundedIcon />} sx={{ bgcolor: '#f8fafc' }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#0f172a' }}>
                {index + 1}. {item.q}
              </Typography>
            </AccordionSummary>
            <AccordionDetails sx={{ bgcolor: '#ffffff', pt: 1.5 }}>
              <Typography variant="body2" sx={{ color: '#334155', lineHeight: 1.7 }}>
                {item.a}
              </Typography>
            </AccordionDetails>
          </Accordion>
        ))}
      </Box>
    </Box>
  );
};
