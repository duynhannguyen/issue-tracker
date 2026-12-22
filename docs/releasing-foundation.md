# Phát hành phần nền tảng

Làm theo đúng thứ tự. Code mới cần các bảng mới, nên database đi trước code.

## 1. Bỏ `.env` khỏi git và đổi secret

`.env` đã có trong lịch sử GitHub, nên mọi giá trị trong đó coi như đã lộ.

1. Sao chép `.env` ra ngoài repo. Khi bạn chuyển nhánh hoặc merge, git có thể xoá hoặc ghi đè file này.
2. Trên nhánh `feat/foundation`, chạy `git rm --cached .env`, rồi commit. File vẫn ở trên máy.
3. Tạo giá trị mới:
   - Neon: đổi mật khẩu database, rồi cập nhật `DATABASE_URL` và `DIRECT_URL`.
   - Google Cloud Console: tạo client secret mới, xoá cái cũ. Kiểm tra redirect URI là `https://<tên miền>/api/auth/callback/google`.
   - Google App Password: tạo mật khẩu mới cho `SMTP_PASSWORD`, xoá cái cũ.
   - `NEXTAUTH_SECRET`: chạy `openssl rand -base64 32`. Mọi người sẽ phải đăng nhập lại.
4. Cập nhật Vercel. Kiểm tra Vercel có đủ mọi biến trong `.env.example`.
5. Ở Vercel, `NEXTAUTH_URL` và `NEXT_PUBLIC_URL` phải là địa chỉ production, không có dấu `/` ở cuối. Link mời dùng `NEXT_PUBLIC_URL`.

## 2. Thử trên bản sao database

1. Trong Neon, tạo một branch từ database production. Đây cũng là bản sao lưu.
2. Trong một terminal riêng, đặt `DATABASE_URL` và `DIRECT_URL` thành địa chỉ của branch đó.
3. Chạy `npx prisma migrate status`. Chỉ được còn hai migration chưa chạy: `foundation` và `backfill_group_members`. Nếu thấy lỗi khác, dừng lại.
4. Tìm tên group bị trùng. Kết quả phải trống. Nếu không, hãy đổi tên trước, vì migration sẽ dừng ở đó.

   ```sql
   SELECT "creatorId", "name", count(*)
   FROM "Group"
   GROUP BY 1, 2
   HAVING count(*) > 1;
   ```

5. Xem ai sẽ thành thành viên. Trước đây ai đăng nhập cũng tạo được issue trong mọi group, nên danh sách này có thể có người lạ.

   ```sql
   SELECT DISTINCT g."name" AS "group", u."email"
   FROM "Issue" i
   JOIN "Group" g ON g."id" = i."groupId"
   JOIN "users" u ON u."id" IN (i."authorId", i."assignedToUserId")
   WHERE u."id" <> g."creatorId"
   ORDER BY 1, 2;
   ```

   Nếu có người không nên vào group, hãy xoá họ ở trang Members sau khi phát hành.

6. Chạy `npx prisma migrate deploy`, rồi `npm run build` và `npm start` với cùng hai biến đó. Mở app và xem các group cũ.

## 3. Phát hành

1. Chạy `npx prisma migrate deploy` với database production.
2. Merge `feat/foundation` vào `main` ngay sau đó. Giữa hai bước, bản cũ vẫn chạy, nhưng group tạo trong lúc này sẽ không có thành viên.
3. Nếu có group như vậy, chạy lại câu lệnh trong `prisma/migrations/20261222100100_backfill_group_members/migration.sql`. Chạy lại nhiều lần vẫn an toàn.

## 4. Kiểm tra

Dùng hai tài khoản Google thật:

1. Tài khoản A tạo group và mời email của B.
2. B nhận email, mở link, đăng nhập và chấp nhận.
3. A tạo issue và giao cho B. B đổi trạng thái.
4. Một tài khoản thứ ba mở link của group: trang 404.
