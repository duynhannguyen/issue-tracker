# Phát hành phần realtime

Làm theo đúng thứ tự, và chỉ làm khi chủ dự án đồng ý. Thứ tự này giữ cho bản đang chạy không bị lỗi ở bước nào.

**Quay lại:** migration ở bước 1 chỉ thêm bảng và kiểu mới, không sửa hay xoá gì đang có. Bản cũ không biết tới chúng nên vẫn chạy. Vì vậy, muốn quay lại chỉ cần deploy lại bản trước, không phải động vào database. Ngoại lệ là bước 5: nó xoá bảng `IssueNoti` cũ, và deploy lại không lấy lại được bảng này.

**Chủ dự án phải tự làm:**

- Đặt biến trên Render và Vercel (bước 2). Với Render, cũng có thể đưa API key qua ô nhập riêng tư để người khác đặt hộ.
- Thử bằng hai tài khoản Google thật (bước 4).
- Đồng ý trước khi chạy bước 5.

Địa chỉ:

- Site: https://issue-tracker-rose.vercel.app
- Server socket: https://issue-tracker-socket-server.onrender.com. Gói miễn phí: ngủ sau 15 phút không có ai dùng, và mất khoảng 35 giây để thức.

Các lệnh viết cho PowerShell 7, chạy trong thư mục app (`D:\issue-tracker`) trừ khi ghi khác. File `.env` ở đó trỏ tới database production. Không dán giá trị secret vào lệnh hoặc vào file trong repo.

## Trước khi bắt đầu

Merge hai nhánh vào `main` trên máy. **Chưa push.** Push app lúc này sẽ làm Vercel deploy trước khi database sẵn sàng. Docker phải đang chạy.

```powershell
git checkout main
git merge feat/realtime
npm install
npm run db:up
npm test
npm run typecheck
npm run lint
```

```powershell
Set-Location D:\issue-tracker-socket-server
git checkout main
git merge feat/auth-rooms
npm install
npm test
Set-Location D:\issue-tracker
```

Mọi lệnh phải đạt.

## 1. Sao lưu database, rồi chạy migration thêm bảng

### Sao lưu ra ngoài repo

`PGURL` lấy địa chỉ database từ `.env`, nên địa chỉ không nằm trong lịch sử lệnh. Số trong `postgres:17-alpine` không được nhỏ hơn phiên bản của Neon. Lệnh đầu in phiên bản đó. Nếu nó lớn hơn 17, đổi số ở mọi lệnh bên dưới.

```powershell
$env:PGURL = node --env-file=.env -p "process.env.DIRECT_URL"
docker run --rm -e PGURL postgres:17-alpine sh -c 'psql "$PGURL" -Atc "SHOW server_version"'

$backup = "$HOME\issue-tracker-backup"
New-Item -ItemType Directory -Force $backup
docker run --rm -e PGURL -v "${backup}:/backup" postgres:17-alpine sh -c 'pg_dump "$PGURL" --format=custom --file=/backup/before-collaboration.dump'

$count = 'SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM "Issue") AS issues'
$count | docker run --rm -i -e PGURL postgres:17-alpine sh -c 'psql "$PGURL"'
Remove-Item Env:PGURL
```

File này có email và token đăng nhập của người dùng. Đừng gửi nó đi đâu.

### Diễn tập trên bản khôi phục

```powershell
docker run -d --name rehearsal -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:5434:5432 -v "${backup}:/backup" postgres:17-alpine
docker exec rehearsal pg_isready -h 127.0.0.1 -U postgres
```

Chạy lại lệnh thứ hai tới khi nó báo `accepting connections`. Sau đó:

```powershell
docker exec rehearsal pg_restore -U postgres -d postgres --no-owner --no-privileges /backup/before-collaboration.dump
$count | docker exec -i rehearsal psql -U postgres

$env:DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:5434/postgres"
$env:DIRECT_URL = $env:DATABASE_URL
npx prisma migrate status
```

Dòng `Datasource` phải là `127.0.0.1:5434`. Nếu khác, dừng lại: hai biến trên chỉ có trong terminal đã đặt chúng, và ở terminal khác Prisma đọc `.env`, tức là production. Đúng rồi thì chạy tiếp trong cùng terminal:

```powershell
npx prisma migrate deploy
npx prisma migrate status
Remove-Item Env:DATABASE_URL, Env:DIRECT_URL
docker rm -f -v rehearsal
```

Phải thấy: số người dùng và issue giống lúc sao lưu; lần `status` đầu chỉ còn một migration chờ, `20261223100000_collaboration`; lần sau báo `Database schema is up to date!`.

### Chạy trên production

Chỉ làm khi diễn tập đúng. Lúc này terminal không còn biến `DATABASE_URL`, nên Prisma đọc `.env`.

```powershell
npx prisma migrate status
```

Dòng `Datasource` phải là địa chỉ Neon, và chỉ có một migration chờ: `20261223100000_collaboration`. Nếu khác, dừng lại.

```powershell
npx prisma migrate deploy
```

**Kiểm tra:**

```powershell
npx prisma migrate status
(Invoke-WebRequest https://issue-tracker-rose.vercel.app).StatusCode
```

`Database schema is up to date!` và `200`. Đăng nhập vào site và mở một issue: bản cũ vẫn chạy như trước.

**Quay lại:** không cần làm gì, bảng mới để trống không ảnh hưởng tới bản cũ. File sao lưu chỉ dùng khi dữ liệu bị hỏng: khôi phục vào một database mới trên Neon, đừng ghi đè database đang chạy.

### Nếu `migrate deploy` báo lỗi trên production

Phần này dùng cho cả migration ở bước 1 và ở bước 5. Prisma ghi migration đó là thất bại, và mọi lần `deploy` sau đều báo lỗi `P3009` cho tới khi bạn giải quyết.

Trước hết, đọc lỗi, rồi xem migration còn để lại gì. Prisma 5.22 gửi cả file `migration.sql` trong một lần, và Postgres chạy các lệnh đó trong một transaction, nên một lệnh lỗi thì thường không còn lại gì. Đã thử trên máy với Postgres 16. Prisma không hứa điều này, nên vẫn phải kiểm tra:

```powershell
$env:PGURL = node --env-file=.env -p "process.env.DIRECT_URL"
```

Với migration ở bước 1 (`20261223100000_collaboration`):

```powershell
$left = 'SELECT to_regclass(''"Comment"'') AS comment, to_regclass(''"IssueChange"'') AS change, to_regclass(''"Notification"'') AS notification, to_regtype(''"IssueField"'') AS field'
$left | docker run --rm -i -e PGURL postgres:17-alpine sh -c 'psql "$PGURL"'
```

Với migration ở bước 5 (`20261223100100_drop_issue_noti`):

```powershell
$left = 'SELECT to_regclass(''"IssueNoti"'') AS noti, to_regtype(''"IssueAction"'') AS action, to_regtype(''"EventKind"'') AS kind, (SELECT count(*) FROM pg_constraint WHERE conrelid = to_regclass(''"IssueNoti"'') AND contype = ''f'') AS foreign_keys'
$left | docker run --rm -i -e PGURL postgres:17-alpine sh -c 'psql "$PGURL"'
```

| Kết quả | Bước 1 | Bước 5 | Làm gì |
| --- | --- | --- | --- |
| Chưa có gì thay đổi | cả bốn cột trống | ba cột đầu có tên, `foreign_keys` là 2 | `npx prisma migrate resolve --rolled-back <tên migration>`, sửa nguyên nhân, rồi chạy lại `deploy` |
| Đã chạy hết (ví dụ mất mạng trước khi Prisma kịp ghi lại) | cả bốn cột có tên | ba cột đầu trống, `foreign_keys` là 0 | `npx prisma migrate resolve --applied <tên migration>` |
| Chỉ một phần | khác hai dòng trên | khác hai dòng trên | Dừng lại, chưa chạy `resolve`. Xem bên dưới |

Nếu chỉ một phần: ở bước 1, các bảng mới còn trống và bản cũ không dùng chúng, nên xoá những gì đã tạo (`DROP TABLE IF EXISTS "Notification", "IssueChange", "Comment"; DROP TYPE IF EXISTS "IssueField";`), rồi dùng `--rolled-back`. Ở bước 5, đừng xoá thêm gì cho tới khi đã đối chiếu với `migration.sql` và bản sao lưu.

`resolve` đọc `.env` như `deploy`, nên kiểm tra dòng `Datasource` nó in ra. Sau `--rolled-back`, `migrate status` của Prisma 5.22 vẫn có thể báo `up to date` dù migration chưa chạy. Cứ chạy `deploy`: nó sẽ chạy lại migration đó. Cuối cùng `Remove-Item Env:PGURL`.

## 2. Đặt `SOCKET_SECRET` trên Render và Vercel

Tạo 32 byte ngẫu nhiên và đưa thẳng vào clipboard, không in ra màn hình:

```powershell
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" | Set-Clipboard
```

Dán cùng một giá trị vào hai nơi:

1. Render → service → Environment: thêm `SOCKET_SECRET`.
2. Vercel → project → Settings → Environment Variables: thêm `SOCKET_SECRET`, chỉ cho Production.

Sau đó chạy `Set-Clipboard " "`. Nếu máy bật lịch sử clipboard (Win+V), xoá mục đó.

Cũng kiểm tra:

- Vercel: `NEXT_PUBLIC_SOCKET_URL` (Production) là `https://issue-tracker-socket-server.onrender.com`. Giá trị này được đưa vào code lúc build, nên phải đúng trước bước 4.
- Render: Start Command là `npm start`. Code cũ cũng chạy được với lệnh này.
- Render: Node 22. `package.json` của server đã ghi `22.x`; nếu có biến `NODE_VERSION` thì đặt `22` hoặc xoá nó.
- Render: không cần `CLIENT_ORIGINS`. Nếu biến này đã có, nó phải chứa địa chỉ của site.
- Render: service deploy từ nhánh `main`.

**Kiểm tra:** cả Render và Vercel đều liệt kê `SOCKET_SECRET`. Site vẫn trả `200`. Bản đang chạy chưa đọc biến này.

**Quay lại:** xoá hai biến `SOCKET_SECRET` vừa thêm.

## 3. Deploy server socket

App đang chạy không kết nối tới server này, nên không ai bị ảnh hưởng.

```powershell
Set-Location D:\issue-tracker-socket-server
git push origin main
```

Đợi Render báo deploy xong. Nếu Render không tự deploy, bấm Manual Deploy.

**Kiểm tra:**

```powershell
$url = "https://issue-tracker-socket-server.onrender.com"
(Invoke-WebRequest "$url/health" -TimeoutSec 90).StatusCode
(Invoke-WebRequest "$url/publish" -Method Post -ContentType "application/json" -Body "{}" -SkipHttpErrorCheck).StatusCode
node -e "import('socket.io-client').then(({io}) => { const s = io(process.argv[1]); s.on('connect_error', e => { console.log(e.message); process.exit() }); s.on('connect', () => { console.log('CONNECTED'); process.exit(1) }) })" $url
Set-Location D:\issue-tracker
```

Lần lượt phải là:

- `200`. Server dừng ngay lúc khởi động nếu `SOCKET_SECRET` thiếu hoặc ngắn hơn 32 ký tự, nên `200` nghĩa là biến đã có.
- `401`: phát tin mà không có vé thì bị từ chối.
- `unauthorized`: kết nối mà không có vé thì bị từ chối.

**Quay lại:** Render → Deploys → chọn bản trước → Rollback. App cũ không dùng server này nên không ai thấy gì. Render có thể tự tắt Auto-Deploy sau khi rollback (chưa kiểm tra). Khi đã sửa xong, kiểm tra Auto-Deploy đã bật lại.

## 4. Push `main` của app

```powershell
git push origin main
```

Đợi Vercel báo Ready. Sau đó tải lại mọi tab đang mở site, và nhờ người khác đang dùng làm vậy: `GET /api/noti` giờ trả một object thay vì một mảng, nên tab còn chạy code cũ sẽ lỗi khi đọc câu trả lời mới.

**Kiểm tra:**

```powershell
$site = "https://issue-tracker-rose.vercel.app"
(Invoke-WebRequest $site).StatusCode
(Invoke-WebRequest "$site/api/realtime/token" -Method Post -SkipHttpErrorCheck).StatusCode
```

`200` và `401`. Bản cũ trả `404` cho lệnh thứ hai, nên `401` nghĩa là bản mới đang chạy.

Chủ dự án thử bằng hai tài khoản Google thật, mỗi tài khoản một cửa sổ, cùng một group do A tạo:

1. B tạo một issue. A mở issue đó, viết một bình luận, và giữ trang mở. B mở cùng issue. Cạnh chữ "Activity" phải thành "Live". Lần đầu có thể hiện "Connecting…" khoảng 35 giây vì server đang thức.
2. B bình luận, đổi trạng thái và giao issue cho A. A thấy từng việc trong khoảng 2 giây, không tải lại trang.
3. A về trang khác, B bình luận tiếp. A thấy toast và số trên chuông. B không có thông báo về việc của mình.
4. A xoá B khỏi group, rồi B mở lại link của issue: hiện trang "Page not found". Sau đó A có thể mời B lại.

Nếu trang đứng ở "Connecting…" quá vài phút, hoặc log của Vercel có `Realtime publish failed: status 401`, thì hai `SOCKET_SECRET` khác nhau. Đặt lại ở bước 2, rồi Redeploy trên Vercel.

**Quay lại:** Vercel → Deployments → bản production trước → Instant Rollback. Không động vào database. Bình luận và lịch sử đã tạo vẫn nằm đó, bản cũ không hiện chúng. Khi đã sửa xong, phải Undo Rollback hoặc Promote bản mới, vì Vercel không tự làm sau khi rollback. Sau khi rollback cũng phải tải lại mọi tab: tab còn chạy bản mới chờ một object, còn bản cũ trả một mảng, nên nó sẽ lỗi.

## 5. Xoá bảng cũ `IssueNoti`

Chỉ làm khi bản mới đã chạy ổn và chủ dự án đồng ý. Sau bước này, **không quay lại được bản trước bước 4**: bản đó ghi vào `IssueNoti` mỗi khi tạo issue.

Migration xoá không được có trong repo trước bước này, vì `migrate deploy` chạy mọi migration đang chờ cùng lúc. Làm trên `main`, và tắt `npm run dev` trước.

1. Sao lưu lại như bước 1, với tên file `before-drop-issue-noti.dump`.
2. Giữ một bản của schema cũ:

   ```powershell
   $old = "$env:TEMP\schema-before-drop.prisma"
   Copy-Item prisma/schema.prisma $old
   ```

3. Trong `prisma/schema.prisma`, xoá `model IssueNoti`, `enum IssueAction`, `enum EventKind`, dòng `IssueNoti` trong `model Issue` và dòng `notis` trong `model User`.
4. Tạo migration từ hai file schema. Lệnh này không kết nối database:

   ```powershell
   New-Item -ItemType Directory prisma/migrations/20261223100100_drop_issue_noti
   npx prisma migrate diff --from-schema-datamodel $old --to-schema-datamodel prisma/schema.prisma --script -o prisma/migrations/20261223100100_drop_issue_noti/migration.sql
   ```

   Mở file và đọc. Nó chỉ được xoá hai khoá ngoại của `IssueNoti`, bảng `IssueNoti`, và hai kiểu `IssueAction`, `EventKind`.

5. Chạy thử trên máy (database local), rồi commit:

   ```powershell
   npx prisma generate
   npm run db:deploy
   npm test
   npm run typecheck
   npm run lint
   git add prisma
   git commit -m "chore: drop the old notification table"
   ```

6. Chạy trên production:

   ```powershell
   npx prisma migrate status
   ```

   Dòng `Datasource` phải là Neon, và chỉ có một migration chờ: `20261223100100_drop_issue_noti`. Sau đó:

   ```powershell
   npx prisma migrate deploy
   ```

   Nếu lệnh này báo lỗi, đừng push: làm theo "Nếu `migrate deploy` báo lỗi trên production" ở bước 1. Nếu thành công:

   ```powershell
   git push origin main
   ```

   Chạy migration trước khi push là an toàn, vì bản từ bước 4 không đọc hay ghi bảng này.

**Kiểm tra:** `npx prisma migrate status` báo `Database schema is up to date!`. Trên site, tạo một issue, bình luận, mở chuông, rồi xoá issue đó.

**Quay lại:** các bản từ bước 4 trở đi vẫn deploy lại được. Bảng đã xoá thì chỉ còn trong `before-drop-issue-noti.dump`. Muốn đọc, khôi phục file vào một container như ở bước 1.
