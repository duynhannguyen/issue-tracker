# Thiết kế phần 2: Cộng tác realtime

Ngày: 2026-12-22. Trạng thái: chờ duyệt.

Ký hiệu: **[Bạn chọn]** là điều chủ dự án đã quyết định. **[Đề xuất]** là lựa chọn của người viết, chủ dự án có thể đổi. Mọi quy tắc không có ký hiệu đều là đề xuất.

## 1. Mục đích

Issue Tracker là dự án portfolio để ứng tuyển junior frontend và full-stack. **[Bạn chọn]** Phần 1 đã tạo group, lời mời và phân quyền. Phần này giúp các thành viên cùng xử lý một issue: họ trao đổi, thấy ai đã đổi gì, và nhận thông báo đúng việc của mình ngay lúc nó xảy ra.

Khi phỏng vấn, chủ dự án phải giải thích được trọn đường đi của một sự kiện, từ database đến màn hình của người khác.

Hiện trạng:

- Issue không có bình luận và lịch sử.
- Bảng `IssueNoti` chỉ có thông báo "issue được tạo", gửi cho cả group. Một người đọc thì thông báo thành "đã đọc" với mọi người. Giao issue không tạo thông báo.
- Server socket (repo `issue-tracker-socket-server`, Express và socket.io, chạy trên Render) nhận sự kiện `new-issue` từ bất kỳ ai và gửi cho mọi người. App đang không kết nối tới nó.
- Render gói miễn phí tắt server sau 15 phút không có request hoặc tin WebSocket. Lần đo ngày 2026-12-22: 35 giây để thức dậy.

## 2. Mục tiêu

- Thành viên viết, sửa và xoá bình luận trong issue.
- Mỗi issue có lịch sử: ai đổi gì, khi nào, từ giá trị nào sang giá trị nào.
- Mỗi người có danh sách thông báo và trạng thái đã đọc của riêng mình.
- Người đang mở app thấy thay đổi mà không tải lại trang.
- Server socket chỉ nhận người đã đăng nhập, và chỉ gửi tín hiệu tới đúng group.

### Không làm trong phần này

- Nhắc tên bằng `@`, thả cảm xúc, trả lời theo luồng, đính kèm file.
- Thông báo qua email hoặc trình duyệt (push). Cài đặt tắt từng loại thông báo.
- Hiện ai đang xem hoặc đang gõ. Hai người cùng sửa một đoạn văn.
- Kanban, tìm kiếm, polish toàn bộ giao diện (phần 3). Đăng nhập dùng thử, test E2E, CI (phần 4).

### Điều phải tránh

- App phụ thuộc vào server socket. Khi server đó tắt, mọi tính năng vẫn chạy, chỉ thiếu cập nhật tức thì.
- Nội dung issue hoặc bình luận đi qua server socket.
- Quy tắc quyền nằm ở hai repo.
- Code mà chủ dự án không giải thích được.

## 3. Các cách đã xem xét

| Cách | Được | Mất |
|---|---|---|
| **A. Sửa server socket hiện có** | Chủ dự án tự viết phần xác thực và phòng theo group. | Realtime có thể trễ khoảng 35 giây khi server vừa thức. Phải deploy hai repo. |
| B. Dịch vụ Ably | Không ngủ. Gói miễn phí đủ dùng. | Phần khó do Ably làm. Thêm một tài khoản. |
| C. Hỏi lại API vài giây một lần | Không cần server thứ hai. | Không phải realtime thật. Ít giá trị cho portfolio. |

**[Bạn chọn] Cách A.**

## 4. Cách realtime hoạt động

Ý chính: **socket chỉ mang tín hiệu, API mới mang dữ liệu.** Tín hiệu chỉ có id, ví dụ "issue 12 trong group 3 vừa đổi". Trình duyệt nhận tín hiệu rồi đọc lại dữ liệu qua app, nơi `lib/access.ts` kiểm tra quyền như mọi request khác.

```
 Ben gửi bình luận
      │ 1. POST /api/issue/12/comments
      ▼
 App trên Vercel ── 2. kiểm tra quyền, ghi database trong một transaction
      │ 3. POST /publish  (sau khi đã trả lời Ben)
      ▼
 Server socket trên Render ── 4. gửi "changed" tới phòng group:3
      │
      ▼
 Trình duyệt của Ana ── 5. đọc lại dữ liệu qua App, có kiểm tra quyền
```

### 4.1 Xác thực

Hai bên dùng chung một secret mới, `SOCKET_SECRET`. Secret này khác `NEXTAUTH_SECRET`, nên server socket không bao giờ tạo được session đăng nhập. Secret chỉ dùng để ký, không gửi đi. Hai loại token đều là JWT HS256, sống 60 giây, và phân biệt bằng `aud`:

| Token | Ai tạo | `aud` | Nội dung | Dùng để |
|---|---|---|---|---|
| Vé kết nối | App, tại `POST /api/realtime/token`, cho người đã đăng nhập | `browser` | `sub`: id người dùng; `groups`: id các group của họ, đọc từ database | Mở kết nối socket |
| Vé phát tin | App, cho mỗi lần phát | `publish` | Không có gì thêm | Gọi `POST /publish` |

Server socket từ chối token sai chữ ký, hết hạn hoặc sai `aud`. Vì vậy, vé kết nối của trình duyệt không dùng để phát tin được. Dùng thư viện `jose` ở cả hai bên.

### 4.2 Phòng và quyền thay đổi

- Khi kết nối, server đưa socket vào `user:<id>` và mỗi `group:<id>` có trong vé. Trình duyệt không tự xin vào phòng. Server không lắng nghe sự kiện nào từ trình duyệt.
- Khi một người tạo group, vào, rời hoặc bị xoá khỏi group, app yêu cầu server ngắt mọi kết nối của người đó. Trình duyệt lấy vé mới rồi kết nối lại, nên danh sách phòng luôn đúng. Một cơ chế này xử lý cả bốn trường hợp.
- Nếu yêu cầu ngắt bị mất vì lỗi mạng: server tự ngắt mỗi kết nối sau 30 phút để lấy vé mới. Trong lúc đó, người bị xoá chỉ nhận được id, không đọc được nội dung.

### 4.3 Hợp đồng giữa app và server

`POST /publish`, header `Authorization: Bearer <vé phát tin>`:

```json
{
  "messages": [
    { "room": "group:3", "event": "changed", "data": { "groupId": 3, "issueId": 12 } },
    { "room": "user:abc", "event": "notified", "data": {} }
  ],
  "reconnectUsers": ["def"]
}
```

Server trả 204, hoặc 401 (token sai), hoặc 400 (body sai dạng). Server gửi `messages` trước rồi mới ngắt `reconnectUsers`.

| Sự kiện | Khi nào | Trình duyệt làm gì |
|---|---|---|
| `changed` có `issueId` | Issue được tạo, sửa, giao, xoá; bình luận được thêm, sửa, xoá | Trang của issue đó và danh sách issue của group đó đọc lại dữ liệu |
| `changed` không có `issueId` | Có người vào, rời hoặc bị xoá khỏi group | Mọi trang của group đó, gồm trang chi tiết issue, đọc lại dữ liệu |
| `notified` | Người đó có thông báo mới | Chuông đọc lại dữ liệu và hiện một toast |

`GET /health` trả 200 và không cần token.

### 4.4 Khi có sự cố

- **App phát tin:** chạy sau khi đã trả lời người dùng (`after` của Next), chỉ sau khi transaction thành công, và bỏ cuộc sau 5 giây. Lỗi chỉ được ghi log, không làm hỏng thao tác.
- **Server đang ngủ:** tin bị mất. Điều này vô hại, vì khi đó không ai kết nối. Trình duyệt đọc lại dữ liệu mỗi lần kết nối thành công, nên không ai bỏ lỡ thay đổi trong lúc mất kết nối.
- **Trình duyệt kết nối lại:** thử mãi, giãn cách tăng dần tới 30 giây. Cấu hình hiện tại chỉ thử 3 lần, nên không chờ được server thức dậy. socket.io không tự kết nối lại khi server chủ động ngắt hoặc khi vé bị từ chối, nên code phải tự gọi lại, có giãn cách. Người đã đăng xuất thì dừng.
- **Thiếu `SOCKET_SECRET` hoặc `NEXT_PUBLIC_SOCKET_URL`:** app tắt realtime và vẫn chạy.
- Bản preview trên Vercel không có realtime. Chỉ production và máy local có hai biến này.

## 5. Dữ liệu

```prisma
model Comment {
  id        Int       @id @default(autoincrement())
  issueId   Int       // cascade theo issue
  authorId  String    // cascade theo user
  body      String    @db.Text
  createdAt DateTime  @default(now())
  editedAt  DateTime? // có giá trị thì hiện "edited"
  // index: [issueId, createdAt]
}

enum IssueField { TITLE DESCRIPTION STATUS PRIORITY ASSIGNEE }

// Một dòng cho mỗi trường đã đổi.
model IssueChange {
  id        Int        @id @default(autoincrement())
  issueId   Int        // cascade theo issue
  actorId   String     // cascade theo user
  field     IssueField
  oldValue  String?
  newValue  String?
  createdAt DateTime   @default(now())
  // index: [issueId, createdAt]
}

// Trỏ tới sự kiện, cộng với trạng thái đọc của một người.
model Notification {
  id          Int       @id @default(autoincrement())
  recipientId String    // cascade theo user
  issueId     Int       // cascade theo issue
  commentId   Int?      // cascade theo bình luận
  changeId    Int?      // cascade theo thay đổi
  readAt      DateTime?
  createdAt   DateTime  @default(now())
  // CHECK: đúng một trong commentId và changeId có giá trị
  // index: [recipientId, createdAt], [recipientId, issueId]
}
```

- Thông báo không chép lại nội dung. Tên người làm, tên issue và giá trị mới lấy qua quan hệ. Xoá bình luận thì thông báo của nó cũng mất.
- Với `ASSIGNEE`, giá trị là id người dùng. Tên được tìm lúc đọc, kể cả khi người đó đã rời group.
- Với `DESCRIPTION`, hai giá trị để trống. Lịch sử chỉ ghi "đã đổi mô tả", vì mô tả có thể dài tới 65.535 ký tự.
- "Issue được tạo" không cần dòng riêng: issue đã có tác giả và thời điểm. Issue cũ có lịch sử từ ngày phần này chạy.

**Bảng cũ `IssueNoti`:** không chuyển dữ liệu. Production có 2 dòng lúc phát hành phần 1, đều là thông báo "issue được tạo" cho cả group. Migration đầu tiên chỉ thêm bảng mới. Code mới ngừng dùng `IssueNoti`. Một migration thứ hai xoá bảng này cùng các enum chỉ nó dùng, sau khi bản mới đã chạy trên production. Nếu xoá sớm hơn, bản cũ đang chạy sẽ lỗi.

## 6. Quy tắc

### 6.1 Bình luận

| Việc | Tác giả bình luận | Chủ group | Thành viên khác |
|---|---|---|---|
| Đọc, viết | Có | Có | Có |
| Sửa | Có | Không | Không |
| Xoá | Có | Có | Không |

- Dài 1 đến 10.000 ký tự sau khi cắt khoảng trắng. Hỗ trợ Markdown, hiện bằng `react-markdown` như mô tả issue, nên không chạy HTML thô.
- Issue đã đóng vẫn bình luận được. Xoá cần hộp xác nhận.
- Người đã rời group mất quyền trên bình luận cũ. Bình luận và tên của họ vẫn còn.
- Quy tắc nằm trong `lib/permissions.ts`. Người ngoài nhận 404, thành viên thiếu quyền nhận 403, như phần 1.

### 6.2 Lịch sử

- `PATCH /api/issue/[id]` ghi một dòng cho mỗi trường **thật sự đổi**. Lưu cùng giá trị thì không ghi gì.
- Đọc giá trị cũ, kiểm tra quyền, ghi giá trị mới và ghi lịch sử nằm trong một transaction có khoá dòng issue. Nếu hai người sửa cùng lúc, lịch sử vẫn đúng thứ tự.
- Khi một người rời hoặc bị xoá khỏi group, issue của họ thành "chưa giao". Việc này cũng vào lịch sử, với người thực hiện là người bấm nút. Nó không tạo thông báo.
- Không ai sửa hoặc xoá lịch sử được.

### 6.3 Thông báo

| Sự kiện | Người nhận |
|---|---|
| Có bình luận mới | Tác giả issue, người được giao, những người đã bình luận |
| Đổi trạng thái | Như trên |
| Đổi người được giao | Như trên, gồm cả người vừa được giao và người vừa bị bỏ giao |

- Người thực hiện không nhận thông báo về việc của mình.
- Chỉ thành viên hiện tại của group nhận và xem được. Mỗi người nhận tối đa một thông báo cho mỗi sự kiện.
- Đổi tiêu đề, mô tả hoặc ưu tiên, sửa bình luận, và xoá issue không tạo thông báo.
- **Issue mới không còn tạo thông báo cho cả group.** Danh sách issue tự hiện issue mới. Đây là thay đổi so với hiện nay.
- Mở trang chi tiết issue thì mọi thông báo của issue đó thành đã đọc, chỉ với người mở. Nếu thông báo mới đến khi trang đang mở và đang hiện trên màn hình, nó cũng thành đã đọc và không có toast.
- Chuông có nút "Mark all as read". Số trên chuông là tổng số chưa đọc, từ 10 trở lên hiện "9+". Danh sách hiện 20 thông báo mới nhất.

## 7. API

| API | Việc |
|---|---|
| `GET /api/issue/[id]/activity?limit=` | Bình luận và thay đổi trộn chung, theo thời gian. Trả các mục mới nhất, mặc định 50, tối đa 500, và cho biết còn mục cũ hơn không |
| `POST /api/issue/[id]/comments` | Viết bình luận |
| `PATCH, DELETE /api/comments/[id]` | Sửa, xoá bình luận |
| `PATCH, DELETE /api/issue/[id]` | Giữ nguyên, thêm lịch sử, thông báo và tín hiệu |
| `POST /api/issue` | Bỏ `IssueNoti`, thêm tín hiệu |
| `GET /api/noti` | `{ notifications, unreadCount }` của tôi |
| `PATCH /api/noti` | Đánh dấu đã đọc: `{ issueId }` cho một issue, `{ all: true }` cho tất cả |
| `POST /api/realtime/token` | Vé kết nối |

Bỏ `PATCH /api/noti/[id]`: bấm một thông báo thì mở issue, và việc mở issue đã đánh dấu đã đọc.

Code phát tin nằm ở một chỗ, `lib/realtime.ts`. Route không gọi server socket trực tiếp.

### Lỗi cũ sửa luôn

Phần này viết lại đúng những hàm đó, nên sửa luôn ba lỗi còn lại của phần 1:

- Sửa hoặc xoá issue vừa bị người khác xoá: trả 404 thay vì 500.
- Giao issue đúng lúc người đó bị xoá khỏi group: issue không còn kẹt với người đã rời.
- Ký tự NUL trong văn bản: trả 400 thay vì 500.

## 8. Giao diện

Chữ trên giao diện giữ tiếng Anh. Dùng component Radix có sẵn. Polish toàn bộ thuộc phần 3.

Trang chi tiết issue, dưới phần mô tả:

```
Activity                                          ● Live
──────────────────────────────────────────────────────
           [ Show older activity ]
 (o) Ana created this issue · Dec 20
  ·  Ana assigned this to Ben · Dec 20
  ·  Ben changed status from Open to In progress · 2h ago
 ┌──────────────────────────────────────────────────┐
 │ (o) Ben · 1h ago · edited                [Edit] [Delete]
 │ I can reproduce this on Safari only.             │
 └──────────────────────────────────────────────────┘
 ┌──────────────────────────────────────────────────┐
 │ Write a comment…                                 │
 └──────────────────────────────────────────────────┘
 Markdown is supported                    [ Comment ]
```

Chuông thông báo:

```
Notifications                    [ Mark all as read ]
 ● Ben commented on "Login button is broken"      1h ago
 ● Ana assigned you to "Fix the header"           2h ago
   Ben changed "Login button…" to Closed          Dec 20
```

- Bình luận và lịch sử nằm trong một dòng thời gian, cũ trước, mới sau. Dòng "created this issue" luôn ở đầu, khi không còn mục cũ hơn.
- Nhãn trạng thái: "Live" khi đã kết nối, "Connecting…" khi đang thử. Không hiện gì nếu realtime tắt. Nhãn dùng chữ, không chỉ dùng màu.
- Ô bình luận là textarea thường. Nếu gửi lỗi, chữ đã gõ vẫn còn. Dữ liệu mới đến không làm mất chữ đang gõ, vị trí con trỏ hoặc vị trí cuộn.
- Dữ liệu mới phải hiện ở mọi chỗ trên trang chi tiết, gồm ô "Assignee". Ô này đang giữ bản sao riêng, nên phải sửa.
- Trang sửa issue không tự cập nhật, để không ghi đè chữ đang gõ. Form đã chỉ gửi trường mà người dùng đổi.
- Nếu issue bị xoá khi đang xem, trang chuyển sang 404. Nếu người xem bị xoá khỏi group, họ cũng thấy 404.
- Trạng thái trống: "No notifications yet". Lỗi tải: câu giải thích và nút thử lại. Lỗi tải thông báo không làm mất chuông.
- Mọi nút dùng được bằng bàn phím. Khi bấm Edit, con trỏ vào ô sửa.

## 9. Server socket (repo riêng)

- Giữ Express và socket.io. Viết lại thành code nhỏ: xác thực, `/publish`, `/health`. Bỏ route, controller và sự kiện cũ (`sendmsg`, `new-issue`), và bỏ `global.io`.
- Tách phần tạo server khỏi phần mở cổng, để test mở được server trên cổng ngẫu nhiên.
- Biến môi trường: `PORT`, `SOCKET_SECRET` (bắt buộc, thiếu thì dừng ngay lúc khởi động), `CLIENT_ORIGINS` (mặc định là `http://localhost:3000` và địa chỉ production).
- Giới hạn kích thước tin từ trình duyệt ở mức nhỏ, vì server không cần nhận tin nào.
- Repo có `README` (chạy, test, hợp đồng ở mục 4.3), `.env.example`, và script `start`.

## 10. Kiểm tra

- **App, với database test:** bảng quyền bình luận; lịch sử chỉ ghi trường đã đổi; hai người sửa cùng lúc; người nhận của từng sự kiện; đã đọc theo từng người; người ngoài nhận 404 ở mọi API mới; vé kết nối chỉ có group của tôi; ba lỗi cũ ở mục 7; app vẫn thành công khi server socket lỗi.
- **Server socket, với kết nối thật:** từ chối khi không có vé, vé giả, vé hết hạn, vé sai `aud`; người ngoài group không nhận tín hiệu; ngắt kết nối theo người dùng; `/publish` từ chối vé của trình duyệt.
- **Trên trình duyệt, với ana, ben và cat (local):** các mục dưới đây.

### Phần này xong khi

1. Ana và Ben mở cùng một issue. Ben bình luận, đổi trạng thái và giao issue. Ana thấy từng việc trong khoảng 2 giây, không tải lại trang.
2. Ana nhận thông báo và Ben thì không. Ana đọc xong, trạng thái của người khác không đổi.
3. Cat, người ngoài group, không nhận tín hiệu nào và nhận 404 ở mọi API.
4. Ana xoá Ben khỏi group khi Ben đang mở issue. Ben thấy 404 và không còn nhận tín hiệu.
5. Tắt server socket: mọi thao tác vẫn thành công. Bật lại: trình duyệt tự kết nối và hiện dữ liệu mới.
6. Test, typecheck, lint và build đạt ở app. Test đạt ở server socket.

## 11. Phát hành

Mọi bước trên production chỉ chạy khi chủ dự án đồng ý. Thứ tự này giữ cho bản cũ chạy được ở mọi lúc:

1. Sao lưu database, rồi chạy migration thêm bảng.
2. Đặt `SOCKET_SECRET` trên Render và Vercel. Kiểm tra `NEXT_PUBLIC_SOCKET_URL` trên Vercel trỏ đúng địa chỉ Render.
3. Deploy server socket. App cũ không dùng nó, nên không ai bị ảnh hưởng.
4. Push `main` của app. Kiểm tra trên production.
5. Khi bản mới chạy ổn, chạy migration xoá `IssueNoti`.

Chủ dự án cần đặt biến trên Render, hoặc đưa API key của Render qua ô nhập riêng tư.

## 12. Để người xây dựng quyết định

- Tên hàm, cách chia component, câu chữ cụ thể trên giao diện.
- Cách gộp nhiều tín hiệu đến sát nhau.
- Công cụ test cho repo server socket.
- Cách giả lập `after` và server socket trong test của app.
- Thứ tự các task.
