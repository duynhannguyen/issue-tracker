# Thiết kế phần 1: Nền tảng

Ngày: 2026-12-22. Trạng thái: chờ duyệt.

Ký hiệu: **[Bạn chọn]** là điều chủ dự án đã quyết định. **[Đề xuất]** là lựa chọn của người viết, chủ dự án có thể đổi.

## 1. Mục đích

Issue Tracker là dự án portfolio để ứng tuyển vị trí junior frontend và full-stack. **[Bạn chọn]**

Nhà tuyển dụng sẽ mở app, dùng thử nhanh, rồi có thể đọc code. Hiện tại nhiều luồng chính bị hỏng, và ai đăng nhập cũng sửa được dữ liệu của người khác. Phần này sửa hai vấn đề đó trước khi thêm tính năng.

Đây là phần 1 trong 4 phần. Mỗi phần có thiết kế và plan riêng:

1. **Nền tảng** (tài liệu này).
2. Cộng tác realtime: bình luận, lịch sử thay đổi, thông báo đúng người, xác thực socket.
3. Giao diện: Kanban kéo thả, tìm kiếm, dashboard từng group, polish UI.
4. Trưng bày: đăng nhập dùng thử, dữ liệu mẫu, test E2E, CI, README.

## 2. Mục tiêu

- Tạo, xem, sửa, lọc, giao và xoá issue chạy trọn vẹn từ đầu đến cuối.
- Group có thành viên thật, và chủ group mời được người khác qua email.
- Mọi trang và API đều kiểm tra quyền ở server.
- App chạy trên phiên bản Next, React và Radix Themes hiện hành.
- Repo không còn chứa secret.

### Không làm trong phần này

- Bình luận, lịch sử, thông báo khi được giao issue, trạng thái đã đọc theo từng người (phần 2).
- Kanban, tìm kiếm, dashboard, dark mode, đổi tên hoặc xoá group (phần 3).
- Đăng nhập dùng thử, test E2E, CI (phần 4).
- Chuyển quyền chủ group. Vai trò thứ ba, ví dụ admin.

### Điều phải tránh

- Kiểm tra quyền chỉ bằng cách ẩn nút trên giao diện.
- Quy tắc quyền viết lặp lại ở nhiều file.
- Code mà chủ dự án không giải thích được khi phỏng vấn. Ưu tiên cách đơn giản, dễ đọc.

## 3. Các cách đã xem xét

| Cách | Được | Mất |
|---|---|---|
| **A. Giữ NextAuth, tự viết lớp phân quyền** | Đăng nhập giữ nguyên. Code phân quyền là của chủ dự án. | Tự viết và test luồng mời. |
| B. Better Auth và plugin organization | Có sẵn vai trò và lời mời. | Phải đổi bảng user và mọi chỗ đọc session. Vẫn phải tự viết quyền cho từng issue. |
| C. Thêm `if` kiểm tra quyền vào từng API | Ít file mới. | Dễ quên một chỗ, khó test. |

**[Bạn chọn] Cách A.** Lý do: phân quyền là phần nhà tuyển dụng dễ hỏi sâu nhất.

## 4. Việc chủ dự án phải tự làm

Secret trong `.env` đã có trên GitHub. Xoá file không đủ, vì lịch sử git vẫn giữ nó. Chủ dự án phải tạo giá trị mới cho:

- `GOOGLE_CLIENT_SECRET` (Google Cloud Console)
- mật khẩu database trong `DATABASE_URL` và `DIRECT_URL` (Neon)
- `SMTP_PASSWORD` (Google App Password)
- `NEXTAUTH_SECRET` (tạo chuỗi ngẫu nhiên mới)

Sau đó cập nhật các giá trị này ở Vercel, và kiểm tra Vercel có đủ mọi biến trong `.env`, không chỉ các biến vừa đổi. Sao lưu file `.env` trên máy trước khi merge. Trong repo, plan sẽ bỏ `.env` khỏi git (giữ file trên máy) và thêm `.env.example` chỉ có tên biến. Không viết lại lịch sử git: sau khi đổi secret, giá trị cũ vô dụng. **[Đề xuất]**

## 5. Nâng cấp thư viện (làm trước tiên)

**[Đề xuất]** Nâng cấp trong một bước riêng, không trộn với tính năng. Bước này xong khi `build` và lint đạt, và các trang hiện có mở được.

| Gói | Từ | Đến |
|---|---|---|
| next, eslint-config-next | 13.4.19 | 16.x |
| react, react-dom, @types | 18.2 | 19.x |
| @radix-ui/themes | 1.x | 3.x |
| @tanstack/react-query | 4.x | 5.x |
| recharts | 2.8 | 3.x |
| react-markdown | 8.x | 10.x |
| react-hook-form | 7.46 | bản 7.x mới nhất |
| nodemailer | 6.x | ^7.0.7 (next-auth 4 yêu cầu dòng 7) |
| eslint | 8.x | 9.x, cấu hình flat |

Giữ nguyên: next-auth 4, Prisma 5, Tailwind 3, zod 3. Bản Prisma mới nhất trên npm đang là 8.0 RC, nên chưa đổi.

Điểm cần xử lý, đã thấy trong code:

- `params` và `searchParams` là Promise trong Next 16. Mọi page và route handler phải `await`.
- `middleware.ts` đổi thành `proxy.ts`. Nếu `withAuth` của next-auth không chạy trong `proxy.ts`, dùng `getToken` để viết lại việc chuyển hướng.
- `next/dynamic` với `ssr: false` không được dùng trong Server Component. Trang tạo và sửa issue đang làm vậy, nên cần một client component bọc `IssueForm`.
- React 19 bỏ kiểu `JSX` toàn cục. `NavBar.tsx` và `IssueStatusBadge.tsx` dùng `JSX.Element`.
- Radix Themes 3 bỏ `TextField.Input`. Bốn chỗ trong ba file đang dùng nó.
- `globals.css` đặt nền `body` màu đen. Radix Themes 3 không còn tự đặt nền `body`, nên phải bỏ quy tắc này.
- `images.domains` đổi thành `images.remotePatterns`. `experimental.serverActions` không còn cần.
- `next lint` không còn. Script `lint` gọi `eslint` trực tiếp.

## 6. Dữ liệu

```prisma
enum GroupRole { OWNER MEMBER }

model GroupMember {
  groupId  Int
  userId   String
  role     GroupRole @default(MEMBER)
  joinedAt DateTime  @default(now())
  // khoá chính: [groupId, userId]; xoá theo group và user (cascade)
}

enum InvitationStatus { PENDING ACCEPTED DECLINED CANCELED }

model Invitation {
  id          String   @id @default(uuid())
  groupId     Int      // cascade theo group
  email       String   // chữ thường, đã cắt khoảng trắng
  invitedById String
  status      InvitationStatus @default(PENDING)
  expiresAt   DateTime // lúc gửi + 7 ngày
  lastSentAt  DateTime
  createdAt   DateTime @default(now())
  respondedAt DateTime?
  // duy nhất: [groupId, email]
}
```

Thay đổi khác:

- Bỏ `InvitationToGroup`, `SenderAndReceiver` và enum cũ. Chúng chưa có migration và không code nào dùng.
- `IssueNoti.issueId` đổi sang `onDelete: Cascade`. Đây là nguyên nhân không xoá được issue.
- `Issue.groupId` đổi từ `SmallInt` sang `Int` để khớp `Group.id`.
- Tên group chỉ cần duy nhất theo từng người tạo: `@@unique([creatorId, name])`. Hiện tại, một người không đặt được tên mà người lạ đã dùng.

**Chuyển dữ liệu cũ [Đề xuất]:** migration thêm người tạo group làm `OWNER`. Tác giả và người được giao issue trong group đó thành `MEMBER`, để không ai mất quyền xem issue của mình.

**An toàn:** phát triển trên một database riêng (Neon branch hoặc Postgres trên máy), không phải database production. Trước khi tạo migration, kiểm tra xem database có khớp lịch sử migration không, vì schema lời mời cũ chưa có migration. Chỉ chạy migration trên production khi chủ dự án đồng ý. Mọi thay đổi nằm trên nhánh riêng, và chỉ merge vào `main` sau khi migration production đã chạy, vì code mới cần các bảng mới. **[Đề xuất]**

## 7. Phân quyền

**[Bạn chọn]** Bảng quyền:

| Việc | Chủ group | Thành viên |
|---|---|---|
| Xem group, thành viên và issue; tạo issue | Có | Có |
| Sửa tiêu đề, mô tả, ưu tiên, trạng thái | Mọi issue | Issue mình tạo hoặc được giao |
| Giao issue | Mọi issue | Issue mình tạo |
| Xoá issue | Mọi issue | Issue mình tạo |
| Mời, huỷ lời mời, xoá thành viên | Có | Không |
| Rời group | Không | Có |

Quy tắc đi kèm **[Đề xuất]**:

- Mỗi group có đúng một chủ: người tạo group.
- Chỉ giao được issue cho thành viên của group đó.
- Khi một người rời hoặc bị xoá khỏi group, issue đang giao cho người đó thành "chưa giao". Issue người đó tạo vẫn còn và vẫn hiện tên tác giả.
- Giao diện vẫn khoá ô "Priority" khi issue đã đóng, như hiện nay. Đây chỉ là gợi ý trên giao diện, API không chặn.

### Cấu trúc

Hai lớp, tách riêng để dễ test:

1. **Quy tắc thuần** (`lib/permissions.ts`): các hàm nhận vai trò, id người dùng và issue, rồi trả về đúng hoặc sai. Không gọi database.
2. **Cổng truy cập** (`lib/access.ts`): đọc session, tìm tư cách thành viên, gọi quy tắc thuần, rồi trả dữ liệu hoặc báo lỗi. Mọi page và API đi qua lớp này.

Kết quả khi bị từ chối:

| Trường hợp | API | Trang |
|---|---|---|
| Chưa đăng nhập | 401 | Chuyển về `/` |
| Không phải thành viên, hoặc id không tồn tại hay sai dạng | 404 | Trang 404 |
| Là thành viên nhưng thiếu quyền | 403 | Trang 404 cho trang sửa; ẩn nút ở nơi khác |

Người ngoài nhận 404, nên họ không biết group hoặc issue có tồn tại hay không.

`proxy.ts` chỉ giúp chuyển hướng sớm. Nó không phải lớp bảo vệ duy nhất.

## 8. Đường dẫn và API

Lỗi "mất group" có một nguyên nhân: group nằm trong `?group=`, và nhiều chỗ quên truyền nó. **[Đề xuất]** Đưa group vào đường dẫn. File trống `app/dashboard/groups/[id]/issues/list/page.tsx` cho thấy dự án đã định đi hướng này.

| Trang | Đường dẫn |
|---|---|
| Danh sách group | `/dashboard/groups` |
| Issue của group | `/dashboard/groups/[groupId]/issues` |
| Tạo issue | `/dashboard/groups/[groupId]/issues/new` |
| Thành viên | `/dashboard/groups/[groupId]/members` |
| Chi tiết issue | `/issues/[id]` (giữ nguyên) |
| Sửa issue | `/issues/[id]/edit` |
| Lời mời | `/invite/[id]` (xem được khi chưa đăng nhập) |

Bỏ `/issues/list`, `/issues/new` và `/issues/edit/[id]`. Không cần chuyển hướng từ đường dẫn cũ.

**API [Đề xuất]:** dùng route handler cho mọi thao tác ghi, vì phần lớn app đã làm vậy và chúng dễ test. Server action `inviteMember` được thay thế.

| API | Việc |
|---|---|
| `GET, POST /api/groups` | Group mà tôi là thành viên; tạo group và thêm tôi làm chủ trong cùng một transaction |
| `GET /api/groups/[groupId]/members` | Danh sách thành viên: id, tên, ảnh, email, vai trò |
| `DELETE /api/groups/[groupId]/members/[userId]` | Chủ xoá thành viên, hoặc tôi tự rời |
| `GET, POST /api/groups/[groupId]/invitations` | Lời mời đang chờ; mời hoặc gửi lại |
| `DELETE /api/invitations/[id]` | Chủ huỷ lời mời |
| `POST /api/invitations/[id]/accept`, `/decline` | Người nhận trả lời |
| `POST /api/issue`, `PATCH, DELETE /api/issue/[id]` | Giữ nguyên, thêm kiểm tra quyền và kiểm tra đủ mọi trường đầu vào |
| `GET /api/noti` | Thông báo từ các group của tôi |
| `PATCH /api/noti/[id]` | Đánh dấu đã đọc, chỉ khi tôi là thành viên của group đó |

Bỏ `GET /api/users`: nó trả về mọi người dùng và không cần đăng nhập. Bỏ `POST /api/noti/[id]`: không code nào gọi, và nó cho phép tạo thông báo giả.

### Danh sách issue

- Đổi bộ lọc thì về trang 1 và giữ thứ tự sắp xếp. Chọn "All" thì bỏ bộ lọc.
- Bộ lọc hiện đúng giá trị đang có trên URL.
- Mặc định sắp xếp mới nhất trước.
- `status`, `orderBy`, `dir`, `page` sai thì dùng giá trị mặc định, không báo lỗi.
- Sau khi tạo hoặc xoá issue: về danh sách của group. Sau khi sửa: về trang chi tiết.

### Realtime trong lúc chờ phần 2

Server socket gửi tiêu đề issue mới cho mọi người đang kết nối, kể cả người ngoài group. Điều này phá vỡ phân quyền. **[Đề xuất]** Tạm ngừng gửi sự kiện `new-issue` và `assign-to-user` từ app cho tới phần 2. Chuông thông báo vẫn hoạt động, vì nó đọc từ database. Không sửa repo server trong phần này.

Giới hạn đã biết: trạng thái "đã đọc" vẫn dùng chung cho cả group. Phần 2 sẽ sửa.

## 9. Luồng mời thành viên

1. Chủ group nhập email ở trang Thành viên.
2. App tạo lời mời và gửi email có link `{NEXT_PUBLIC_URL}/invite/{id}`. Email ghi tên người mời và tên group.
3. Người nhận mở link và đăng nhập Google. App đưa họ về lại đúng trang lời mời.
4. Họ chấp nhận hoặc từ chối. Nếu chấp nhận, họ vào thẳng danh sách issue của group.

Trang `/invite/[id]` theo từng tình huống:

| Tình huống | Hiển thị |
|---|---|
| Chưa đăng nhập | Tên group, tên người mời, nút "Sign in with Google" |
| Đăng nhập sai email | Email được mời (che bớt, ví dụ `n***@gmail.com`), nút đổi tài khoản |
| Đang chờ, đúng email | Nút "Accept" và "Decline" |
| Đã hết hạn, bị huỷ hoặc đã từ chối | Thông báo, gợi ý xin lời mời mới |
| Đã chấp nhận | Link tới group |
| Không tồn tại | Trang 404 |

Quy tắc:

- Bảo vệ chính là email đăng nhập phải khớp email được mời, không phân biệt hoa thường. Người lạ có link cũng không vào được.
- Mỗi email có một lời mời cho mỗi group. Mời lại thì dùng lại bản ghi đó: trạng thái về `PENDING`, hạn mới 7 ngày.
- Không mời người đã là thành viên.
- Để tránh gửi thư rác: tối đa 20 lời mời đang chờ mỗi group, và chờ 60 giây trước khi gửi lại cùng một email.
- Nếu gửi email lỗi, lời mời vẫn còn. Giao diện báo rõ và cho sao chép link. `lib/mail.ts` phải báo lỗi ra ngoài thay vì chỉ `console.log`.
- Chấp nhận chạy trong một transaction, và chỉ thành công khi lời mời còn `PENDING` và chưa hết hạn. Bấm hai lần không tạo lỗi.

## 10. Giao diện trong phần này

Chỉ làm đủ để luồng chạy rõ ràng. Polish toàn bộ thuộc phần 3. Dùng component Radix có sẵn. Chữ trên giao diện giữ tiếng Anh như hiện nay.

```
Mobile App                          [ New issue ]
 Issues   Members
────────────────────────────────────────────────
Members (3)
 (o) Lan Tran    lan@gmail.com     Owner
 (o) Minh Le     minh@gmail.com    Member  [Remove]

Invite someone
 [ Email address               ]  [ Send invite ]

Pending invites
 hoa@gmail.com   Expires in 6 days  [Copy link] [Resend] [Cancel]
```

- Trang của group có tên group và hai tab: Issues, Members. Nút mời trên thanh menu chuyển vào tab Members.
- Thành viên thường thấy danh sách thành viên và nút "Leave group", không thấy phần mời.
- Mọi thao tác ghi: khoá nút khi đang chạy, rồi báo thành công hoặc lỗi cụ thể.
- Xoá issue, xoá thành viên và rời group cần hộp xác nhận.
- Danh sách issue trống: có câu giải thích và nút tạo issue. Nếu trống do bộ lọc: có nút xoá bộ lọc.
- Phần tử mới dùng được bằng bàn phím và có nhãn. Nút là `<button>`, không phải `<div>` hay link lồng trong nút.
- Bỏ gợi ý người dùng khi gõ email mời, vì nó làm lộ danh sách người dùng.

## 11. Kiểm tra

**[Đề xuất]** Dùng Vitest.

- **Quy tắc quyền:** test từng ô trong bảng quyền, gồm tác giả, người được giao, thành viên khác, chủ và người ngoài.
- **API với database test thật:** issue (tạo, sửa, giao, xoá), thành viên (xoá, rời, bỏ giao issue), lời mời (sai email, hết hạn, mời lại, chấp nhận hai lần). Mỗi API có ít nhất một test cho người ngoài group.
- Test chỉ chạy với `TEST_DATABASE_URL`, và dừng ngay nếu biến này thiếu hoặc trùng `DATABASE_URL`.

### Phần này xong khi

1. Hai tài khoản Google chạy được trọn luồng: tạo group, mời, chấp nhận, tạo issue, giao, sửa, đóng, xoá.
2. Tài khoản thứ ba nhận 404 ở mọi trang và API của group đó.
3. `build`, lint và toàn bộ test đạt.
4. `git ls-files` không còn `.env`.

## 12. Để người xây dựng quyết định

- Tên hàm, cách chia component, câu chữ cụ thể trên giao diện.
- Cách dựng database test (Docker, Neon branch hoặc cách khác).
- Cách giả lập session trong test API.
- Thứ tự các task, miễn là bước nâng cấp đi trước.
- Các component dashboard chưa dùng (`Dashboard`, `IssueSumary`, `IssuesChart`, `LatestIssues`): giữ lại cho phần 3, chỉ cần build đạt.
