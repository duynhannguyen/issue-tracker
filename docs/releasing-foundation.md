# Phát hành phần nền tảng

Làm theo đúng thứ tự. Code mới cần các bảng mới, nên database đi trước code.

## 1. Bỏ `.env` khỏi git và đổi secret

`.env` đã có trong lịch sử GitHub, nên mọi giá trị trong đó coi như đã lộ.

1. Sao chép `.env` ra ngoài repo. Khi bạn chuyển nhánh hoặc merge, git có thể xoá hoặc ghi đè file này.
2. Trên `main`, chạy `git rm --cached .env`, rồi commit. File vẫn ở trên máy. **Chưa push**: `main` trên máy đã có code mới, và push có thể làm Vercel deploy trước khi database sẵn sàng.
3. Tạo giá trị mới. Site đang chạy sẽ lỗi từ lúc bạn đổi mật khẩu database tới lúc deploy lại ở bước 5, nên hãy làm liền một mạch.
   - Google Cloud Console: tạo client secret mới, **chưa** xoá cái cũ. Kiểm tra redirect URI là `https://<tên miền>/api/auth/callback/google`.
   - Google App Password: tạo mật khẩu mới cho `SMTP_PASSWORD`, xoá cái cũ.
   - `NEXTAUTH_SECRET`: chạy `openssl rand -base64 32`. Mọi người sẽ phải đăng nhập lại.
   - Neon: đổi mật khẩu database, rồi cập nhật `DATABASE_URL` và `DIRECT_URL`.
4. Cập nhật Vercel và file `.env` trên máy. Kiểm tra Vercel có đủ mọi biến trong `.env.example`. Ở Vercel, `NEXTAUTH_URL` và `NEXT_PUBLIC_URL` phải là địa chỉ production, không có dấu `/` ở cuối. Link mời dùng `NEXT_PUBLIC_URL`.
5. Trong Vercel, bấm Redeploy cho bản production đang chạy. Đừng push code mới ở bước này. Vercel chỉ dùng biến mới cho bản deploy mới. Mở site và thử đăng nhập.
6. Đăng nhập được rồi thì xoá client secret cũ của Google.

## 2. Thử trên bản sao database

1. Trong Neon, tạo một branch từ database production. Đây cũng là bản sao lưu.
2. Trong một terminal riêng, đặt `DATABASE_URL` và `DIRECT_URL` thành địa chỉ của branch đó.
3. Chạy `npx prisma migrate status`. Chỉ được còn ba migration chưa chạy: `foundation`, `backfill_group_members` và `invitation_sends`. Nếu thấy lỗi khác, dừng lại.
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

   Trang Members chỉ cho chủ của từng group xoá thành viên. Để xoá một người khỏi group của người khác, chạy hai câu lệnh này sau khi phát hành. Thay id group và email:

   ```sql
   UPDATE "Issue" SET "assignedToUserId" = NULL
   WHERE "groupId" = 1
     AND "assignedToUserId" = (SELECT "id" FROM "users" WHERE "email" = 'ai-do@gmail.com');

   DELETE FROM "GroupMember"
   WHERE "groupId" = 1 AND "role" = 'MEMBER'
     AND "userId" = (SELECT "id" FROM "users" WHERE "email" = 'ai-do@gmail.com');
   ```

6. Chạy `npx prisma migrate deploy`, rồi `npm run build` và `npm start` với cùng hai biến đó. Mở app và xem các group cũ.

## 3. Phát hành

1. Chạy `npx prisma migrate deploy` với database production.
2. Push `main` lên GitHub ngay sau đó. Giữa hai bước, bản cũ vẫn chạy, nhưng group tạo trong lúc này sẽ không có thành viên.
3. Sau khi bản mới chạy, thêm chủ cho các group không có thành viên nào:

   ```sql
   INSERT INTO "GroupMember" ("groupId", "userId", "role")
   SELECT g."id", g."creatorId", 'OWNER'
   FROM "Group" g
   WHERE NOT EXISTS (SELECT 1 FROM "GroupMember" m WHERE m."groupId" = g."id");
   ```

   Đừng chạy lại migration `backfill_group_members`. Nó sẽ đưa những người đã bị xoá trở lại group.

## 4. Kiểm tra

Dùng hai tài khoản Google thật:

1. Tài khoản A tạo group và mời email của B.
2. B nhận email, mở link, đăng nhập và chấp nhận.
3. A tạo issue và giao cho B. B đổi trạng thái.
4. Một tài khoản thứ ba mở link của group: trang 404.
