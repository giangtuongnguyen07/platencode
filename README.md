# Platen Studio Live

[Mở bản trực tuyến](https://platen-studio-live.utc2-6475.chatgpt.site/)

## Dùng nhanh

- Viết mã ngay khi mở trang. Phím F10 hoặc nút tam giác chạy chương trình. C++ dùng Compiler Explorer qua mạng. Khi bấm chạy, mã C++, dữ liệu nhập và tệp đầu vào liên quan được gửi sang dịch vụ này. Tránh đưa khóa riêng hay dữ liệu nhạy cảm vào bài. HTML, CSS và JavaScript chạy trong khung xem trước của trình duyệt.
- Dự án cá nhân tự lưu trên trình duyệt ở địa chỉ hiện tại. Hãy tải ZIP nếu đổi máy, đổi địa chỉ web hoặc dùng chế độ riêng tư. Có thể giải nén và mở thư mục đó từ menu Tệp.
- Nút cài đặt cạnh nút chạy mở sáu mẫu máy đánh chữ. Thay màu vỏ, màu gạch dưới con trỏ và âm lượng. Tùy chọn được lưu riêng trên từng trình duyệt.

## Làm việc cùng nhau

1. Bấm Chia sẻ. Trên web, tiếp tục bằng ChatGPT và tạo hồ sơ Platen với tên và ảnh tùy chọn. Nhấn vào ảnh đại diện để thay hoặc gỡ ảnh. Ảnh JPG, PNG, GIF và WebP đến 10 MB được cắt vuông và thu nhỏ thành ảnh tĩnh trước khi lưu.
2. Chọn Tạo dự án chung. Có thể tạo bản sao tệp hiện tại, cả dự án hoặc bắt đầu với thư mục trống. Bản nháp cá nhân vẫn riêng trên trình duyệt.
3. Trưởng nhóm mở Nhóm để sao chép lời mời. Ai có liên kết mời và đăng nhập đều có thể tham gia. Đừng đăng liên kết mời công khai. Đổi liên kết vô hiệu hóa lời mời cũ. Xóa thành viên cũng đổi liên kết. URL thanh địa chỉ chỉ mở được nếu đã có quyền.
4. Tab người khác vừa chuyển tới sẽ xuất hiện ở nền. Nhấn hình đại diện hoặc tab để xem. Chấm màu trên tab và tên bên con trỏ cho biết ai đang sửa. Đóng tab chỉ thay đổi màn hình của bạn. Xóa tệp sẽ ảnh hưởng đến cả nhóm.
5. Trưởng nhóm bấm biểu tượng khóa bên phải thanh tab hoặc trong cây tệp. Thành viên vẫn có thể xem và sao chép tệp đã khóa. Dữ liệu đã tải xuống trước khi thu hồi quyền vẫn có thể được lưu trên thiết bị thành viên.
6. Chờ hiện Đã đồng bộ trước khi đóng trang. Khi mất mạng, giữ tab mở để thử lại. Nếu trưởng nhóm khóa hoặc xóa tệp khi bạn đang sửa, tìm bản khôi phục trong Nhóm tại cùng tab. Lịch sử thay đổi hiển thị 30 thao tác gần nhất.
7. Tối đa 50 dự án do mỗi người tạo, mỗi dự án tối đa 450 mục và 1,5 MB dữ liệu đã mã hóa JSON. Mã và thông tin nhóm được lưu trong cơ sở dữ liệu D1 của trang trực tuyến. Chỉ các thành viên mới được đọc dự án qua ứng dụng.

## GitHub

Mở Git trong Terminal để xem các lệnh hỗ trợ hoặc chọn Đẩy lên GitHub. Ví dụ với một kho đã có nhánh main và ít nhất một commit

```sh
git status
git add .
git commit -m "Hoàn thành bài tập"
git remote add origin https://github.com/ten-cua-ban/ten-kho.git
git push origin main
```

Đây là bộ lệnh cho web. Bản chụp sau git add và lời nhắn được giữ trong bộ nhớ của trang cho tới khi đẩy. Hộp thoại sẽ liệt kê các tệp để kiểm tra. Dùng token giới hạn cho đúng kho với quyền Contents đọc và ghi. Chỉ nhập token vào ô Token GitHub. Trình duyệt gửi trực tiếp tới API GitHub. Ứng dụng không lưu token vào dự án. Các tệp cùng đường dẫn trên nhánh sẽ được cập nhật, tệp khác được giữ nguyên. Không ép ghi đè lịch sử. Chỉ đẩy mã mà bạn có quyền chia sẻ.

## Bản tải về

Mở index.html để dùng trình soạn thảo cá nhân. Chọn Chia sẻ để tới dịch vụ trực tuyến. Nếu muốn tự thử bộ máy chủ cục bộ, dùng Node.js từ 22.13 trở lên và chạy trong thư mục này

```sh
npm ci
npm run check
npm test
npm run build
npm start
```

Mở http://127.0.0.1:4296/ và dùng hai hồ sơ trình duyệt để thử cộng tác. Máy chủ thử nghiệm chỉ lắng nghe trên thiết bị của bạn. Tài khoản tên đăng nhập và mật khẩu của bản này nằm trong .local/platen.sqlite, tách biệt với bản trực tuyến. Không phát hành thư mục .local. Việc chạy máy chủ này không cài hay dùng trình biên dịch C++ trên máy.

Phần giao diện nằm trong src, API trong worker/api.js, lược đồ dữ liệu trong drizzle. Bản tải về không mang theo định danh triển khai hoặc dữ liệu người dùng của trang công khai.

