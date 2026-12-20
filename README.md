# Open House • AI Game Hub (งานเปิดบ้าน)

ศูนย์รวมลิงก์เกมและสื่อการเรียนรู้ธีม **Modern AI (Dark Neural / Cyber Glass + Light Mode)** โฮสต์บน **GitHub Pages** โดยเก็บข้อมูลและจัดการผ่าน **Google Sheets + Google Apps Script (GAS)**

ดูคำศัพท์โดเมนใน [CONTEXT.md](./CONTEXT.md) และเหตุผลด้านสถาปัตยกรรมใน [ADR-0001](./docs/adr/0001-github-pages-with-gas-sheets-backend.md)

---

## โครงสร้างไฟล์

```text
งานเปิดบ้าน/
├── index.html          # หน้าฮับรวมเกม + Modal QR + หน้าจัดการ Admin
├── styles.css          # ธีม Dark Neural (ค่าเริ่มต้น) + Light Mode
├── app.js              # Logic หน้าฮับ, ค้นหา/กรอง, QR Code, Admin CRUD
├── api.js              # ตัวเชื่อม GAS API + แคช Stale-While-Revalidate
├── qr.js               # ตัวสร้าง QR Code ฝั่งเบราว์เซอร์ (ไม่พึ่ง API ภายนอก)
├── config.js           # ใส่ GAS_WEB_APP_URL ที่นี่
├── seed-data.json      # ข้อมูลตัวอย่าง / สำรองกรณีเปิดครั้งแรกหรือเน็ตสะดุด
├── games/              # วางเกมที่สร้างเองที่นี่ เช่น ./games/ar-math-battle/
└── gas/
    └── Code.gs         # โค้ด Backend สำหรับ Google Apps Script
```

---

## ขั้นตอนที่ 1: ตั้งค่า Google Sheets + GAS Backend

โปรเจกต์นี้ผูก Apps Script ID ไว้ใน `gas/.clasp.json` (`1jr6PMsQEmyALqM3UwbQ9cl17IBBpBATAqj6bXHuOtt_Yc3WxWfBOUErc`) แล้ว

1. Push โค้ดขึ้น Apps Script ได้ 2 วิธี:
   - **ใช้ `clasp` (แนะนำ):** รัน `cd gas && clasp push` *(หาก token หมดอายุให้รัน `clasp login` ก่อน)*
   - **วางเอง:** เปิดโปรเจกต์ใน Apps Script → คัดลอก `gas/Code.gs` ไปวางใน `Code.gs` แล้วกด **Save**
2. เลือกฟังก์ชัน **`setupSheets`** ที่แถบด้านบนแล้วกด **Run** (ครั้งแรกจะขอสิทธิ์เข้าถึง Sheet ให้กดอนุญาต)
   - ระบบจะสร้างแท็บ `Games` (พร้อมตัวอย่าง 4 เกม), `Settings`, และ `Admin` ให้โดยอัตโนมัติ
3. เปิดแท็บ **`Admin`** ใน Google Sheets แล้วกรอกรหัสผ่านแอดมินในช่อง **`B2`** (แถว `ADMIN_PASSWORD`)
   - *ระบบจะอ่านรหัสผ่านจากแท็บ `Admin` ในชีทเท่านั้น ไม่มีรหัสผ่านอยู่ในโค้ด*
4. กด **Deploy → New deployment**
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
5. คัดลอก **Web app URL** (ลงท้ายด้วย `/exec`)

---

## ขั้นตอนที่ 2: เชื่อมต่อหน้าเว็บเข้ากับ GAS

เปิดไฟล์ `config.js` แล้ววาง Web app URL ลงใน `GAS_WEB_APP_URL`:

```js
export const CONFIG = {
  GAS_WEB_APP_URL: 'https://script.google.com/macros/s/YOUR_DEPLOY_ID/exec',
  ...
};
```

*(หากเว้นว่างไว้ หน้าเว็บจะทำงานในโหมดตัวอย่างโดยอ่านข้อมูลจาก `seed-data.json`)*

---

## ขั้นตอนที่ 3: นำขึ้น GitHub Pages

Repository: `https://github.com/trairat07570017/hub-rru-oph` (Branch `main`, GitHub Pages URL: `https://trairat07570017.github.io/hub-rru-oph/`)

1. Push ไฟล์ขึ้น branch `main` ของ repo นี้
2. ไปที่ **Settings → Pages**
   - Source: **Deploy from a branch**
   - Branch: **`main`** / Folder: **`/ (root)`**
3. กด **Save** แล้วรอ 1–2 นาที จะได้ลิงก์ GitHub Pages พร้อมใช้งาน

---

## การเพิ่มเกมใหม่ในอนาคต

- **Internal Game (เกมที่เขียนเองใน Repo นี้):** สร้างโฟลเดอร์ภายใต้ `/games/<ชื่อเกม>/` ที่มี `index.html` แล้วเข้าหน้าแอดมิน (กดไอคอนแม่กุญแจมุมขวาบน หรือต่อท้าย URL ด้วย `#admin`) ใส่ลิงก์เป็น `./games/<ชื่อเกม>/`
- **External Game (เกมจากแพลตฟอร์มอื่น):** ใส่ URL เต็ม เช่น `https://...` ในหน้าแอดมินได้เลย
- **การอัปเดตหน้าฮับ:** แค่แก้ไขในหน้า Admin ข้อมูลจะถูกเขียนลง Google Sheets ทันทีโดยไม่ต้อง push โค้ดใหม่

---

## เกมที่พร้อมใช้งาน: AR AI Battle Arena (`/games/ar-math-battle/`)

- ยืนหน้ากล้องเล่นได้ 3 โหมด: **แข่งกัน 2 คน (Versus)**, **ช่วยกันเป็นทีม (Co-op)**, **เล่นคนเดียว (Solo)**
- **เลือกธีมแฟนตาซี (`Arena Theme`) ได้ 4 ธีม + สุ่มธีม:** ศึกจอมเวทย์ (สายฟ้า/เพลิงรูน), มังกรธาตุ (ลมหายใจน้ำแข็ง/เพลิงภูเขาไฟ), เมคา AI (พลาสมาคู่), และผู้พิทักษ์ดวงดาว (ดาวตก/ซากุระเวทย์) พร้อมปุ่ม 🎨 สลับธีมด่วนระหว่างเล่น
- ใช้ **MediaPipe `PoseLandmarker`** ประมวลผลในเบราว์เซอร์ล้วนๆ (ไม่ส่งภาพกล้องออกนอกเครื่อง) + มีโหมดคลิก/ทัชสำรอง
- **อัปโหลดชุดโจทย์ `.json` เก็บใน Google Sheets (แท็บ `QuestionPacks`):** กดปุ่ม `⚙ จัดการชุดโจทย์ JSON` ในหน้าเกม ใช้รหัสผ่านแท็บ `Admin` เดียวกับหน้าฮับ
  - *(หากยังไม่มีแท็บ `QuestionPacks` ในชีท ให้รันฟังก์ชัน **`setupSheets`** ใน Apps Script Editor อีก 1 ครั้งเพื่อสร้างแท็บพร้อมชุดโจทย์ตัวอย่าง 3 ชุด)*
  - รองรับ 2–4 ตัวเลือกต่อข้อ พร้อมฟิลด์เสริม `data`, `imageUrl`, `explanation` (จำกัดไม่เกิน 45,000 ตัวอักษร/ชุด)

---

## หมายเหตุความปลอดภัย

- **ห้าม** ใส่รหัสผ่านแอดมินไว้ในโค้ดฝั่ง GitHub Pages หรือ `gas/Code.gs` — เก็บไว้ในแท็บ `Admin` ของ Google Sheets เท่านั้น (และตั้งค่าแชร์ไฟล์ Sheet เป็น **Restricted / ส่วนตัว** ห้ามแชร์เป็นสาธารณะ)
- `doGet` และ `Settings` จะไม่ส่งค่า `ADMIN_PASSWORD` ออกไปยังหน้าเว็บเด็ดขาด
- หากแก้โค้ด `gas/Code.gs` ภายหลัง ต้องกด **Deploy → Manage deployments → Edit → Version: New version** เพื่อให้ Web app ใช้โค้ดล่าสุด
