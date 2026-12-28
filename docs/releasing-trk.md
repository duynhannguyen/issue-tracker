# Phát hành `trk` (CLI và MCP)

Làm theo đúng thứ tự. Code mới cần bảng `ApiToken`, nên database đi trước code.

## 1. Merge

Nhánh `feat/trk-cli` tách từ `feat/labels-due-bulk`. Merge nhánh labels trước,
hoặc merge `feat/trk-cli` (nó chứa cả hai). **Chưa push `main`** cho tới khi xong
bước 2, vì Vercel deploy ngay khi có push.

## 2. Migration trên production

Migration `20261228120000_api_tokens` chỉ thêm một bảng, nên code đang chạy vẫn
hoạt động. Nếu `feat/labels-due-bulk` chưa phát hành, migration của nó chạy cùng lúc.

Làm như mục 2 của [releasing-foundation.md](releasing-foundation.md): thử trên một
branch của Neon trước, rồi chạy `npx prisma migrate status` và
`npx prisma migrate deploy` với `DATABASE_URL` và `DIRECT_URL` của production.

## 3. Deploy

Push `main`. Vào site, mở **Account > API tokens**, tạo một token rồi thu hồi nó.

## 4. Phát hành binary

```bash
git tag cli-v0.1.0
git push origin cli-v0.1.0
```

Workflow `Release trk` build `trk_windows_amd64.exe`, `trk_windows_arm64.exe`,
`trk_darwin_amd64`, `trk_darwin_arm64` và `checksums.txt`, rồi tạo GitHub Release.

## 5. Kiểm tra

Trên một máy Windows:

```powershell
irm https://issue-tracker-rose.vercel.app/install.ps1 | iex
trk version
trk login
trk groups
```

## Lưu ý

- `install.ps1` tải từ release được đánh dấu "latest". Nếu sau này có release
  không phải của CLI, **đừng** đánh dấu nó là "latest".
- Binary chưa được ký, nên Windows Defender hoặc SmartScreen có thể cảnh báo.
