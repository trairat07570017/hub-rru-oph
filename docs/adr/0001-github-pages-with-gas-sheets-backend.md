---
status: accepted
---

# GitHub Pages Frontend with GAS + Google Sheets Backend

เราเลือกวางหน้าฮับและเกมที่พัฒนาเองไว้บน GitHub Pages (โครงสร้างไฮบริด: หน้าฮับอยู่ที่ root `/` เกมที่เขียนเองอยู่ที่ `/games/<slug>/` และยังรองรับลิงก์ภายนอกได้) โดยใช้ Google Apps Script (GAS) Web App เป็น backend API เชื่อมกับ Google Sheets เพื่อเก็บข้อมูลรายการเกมและการตั้งค่าหน้าฮับ และใช้รหัสผ่านแอดมินกลางที่ตรวจสอบฝั่ง GAS แทนระบบบัญชีผู้ใช้เต็มรูปแบบ

## Considered Options

- **Pure GAS HTML Service**: ไม่ต้องข้ามโดเมน แต่หน้าเว็บโหลดช้ากว่า มี iframe ครอบ ทำให้ทำธีมเต็มจอ/ใช้กล้อง AR ในเกม และวางไฟล์ static ร่วมกันลำบาก
- **Static JSON in GitHub only**: เร็วมากและไม่ต้องมี backend แต่แอดมินแก้ผ่านหน้าเว็บหน้างานทันทีไม่ได้ ต้อง commit/push ใหม่ทุกครั้ง
- **Firebase / Supabase**: ฟีเจอร์ครบกว่า แต่ต้องตั้งค่าโปรเจกต์/ฐานข้อมูลเพิ่ม และครูทีมงานแก้ไขข้อมูลตรงๆ ในสเปรดชีตไม่ได้สะดวกเท่า Google Sheets

## Consequences

- ต้องรองรับข้อจำกัดของ GAS Web App (เช่น latency ตอน cold start, การเรียกข้ามโดเมนแบบ `Content-Type: text/plain` เพื่อเลี่ยง CORS preflight และไม่มี HTTP status code แบบละเอียด)
- ฝั่งหน้าเว็บควรแคชข้อมูลล่าสุดไว้ชั่วคราวเพื่อให้เปิดหน้างานได้ไว และมีข้อความแจ้งเตือนชัดเจนกรณีเชื่อมต่อ backend ไม่ได้
- การยืนยันตัวตนแอดมินเก็บ `ADMIN_PASSWORD` ไว้ในแท็บ `Admin` ของ Google Sheets เท่านั้น (ไม่แสดงผ่าน `doGet` และไฟล์ Sheet ต้องเป็นส่วนตัว) ส่วน `TOKEN_SECRET` เก็บใน GAS Script Properties ห้ามฝังรหัสผ่านไว้ในโค้ดฝั่ง GitHub Pages หรือ `gas/Code.gs`
