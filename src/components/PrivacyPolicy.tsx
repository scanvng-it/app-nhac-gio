import React, { useEffect } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export function PrivacyPolicy() {
  useEffect(() => {
    document.title = 'Chính sách quyền riêng tư – APP NHẮC GIỖ';
    return () => { document.title = 'APP NHẮC GIỖ'; };
  }, []);

  return (
    <main className="min-h-screen bg-[#f7ead0] px-4 py-8 text-stone-800 sm:py-12">
      <article className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-white p-5 shadow-sm sm:p-9">
        <a href="/" className="mb-6 inline-flex items-center gap-2 text-sm font-semibold text-red-800 hover:underline">
          <ArrowLeft size={17} /> Quay lại APP NHẮC GIỖ
        </a>
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-xl bg-amber-100 p-3 text-red-800"><ShieldCheck size={26} /></div>
          <div>
            <p className="text-sm font-semibold tracking-wide text-red-800">APP NHẮC GIỖ</p>
            <h1 className="text-2xl font-bold sm:text-3xl">Chính sách quyền riêng tư</h1>
          </div>
        </div>
        <p className="mb-7 text-sm text-stone-500">Cập nhật lần cuối: 02/01/2027</p>

        <div className="space-y-6 text-[15px] leading-7">
          <section>
            <h2 className="mb-2 text-lg font-bold">1. Phạm vi áp dụng</h2>
            <p>Chính sách này áp dụng cho APP NHẮC GIỖ, ứng dụng hỗ trợ quản lý thông tin gia đình, lịch giỗ, lời nhắc và các bản sao lưu dữ liệu.</p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-bold">2. Thông tin được xử lý</h2>
            <p>APP có thể xử lý thông tin do người dùng hoặc quản trị viên nhập, bao gồm tên, ngày sinh, ngày mất, quan hệ gia đình, ghi chú, hình ảnh, lịch sử thay đổi, thông tin xác nhận và cài đặt ứng dụng. Đây có thể là thông tin cá nhân của người dùng hoặc người thân do người dùng cung cấp.</p>
            <p className="mt-2">Khi người dùng chọn kết nối Google Drive, APP nhận thông tin xác thực cần thiết do Google cấp để thực hiện thao tác mà người dùng yêu cầu. APP không yêu cầu, không nhận và không lưu mật khẩu Google.</p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-bold">3. Cách sử dụng Google Drive</h2>
            <p>Khi người dùng chủ động kết nối và chọn sao lưu, APP tạo tệp ZIP chứa bản sao dữ liệu và tệp đính kèm của APP rồi tải tệp đó lên Google Drive của tài khoản Google đang kết nối. APP cũng có thể hiển thị, tải xuống hoặc xóa các bản sao lưu do APP tạo trên tài khoản đã kết nối.</p>
            <p className="mt-2">APP sử dụng phạm vi Google Drive <strong>drive.file</strong>. Phạm vi này giới hạn quyền truy cập vào các tệp mà ứng dụng tạo hoặc các tệp mà người dùng chủ động mở/chọn cho ứng dụng; APP không yêu cầu quyền xem toàn bộ Drive của người dùng.</p>
            <p className="mt-2">Tệp sao lưu trên Drive thuộc tài khoản Google mà người dùng đã kết nối. Người dùng cần kiểm tra đúng địa chỉ Gmail trước khi sao lưu hoặc xóa tệp. Việc xóa bản sao lưu trên Drive không đồng nghĩa xóa dữ liệu đang sử dụng trong APP.</p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-bold">4. Lưu trữ và bảo vệ dữ liệu</h2>
            <p>Dữ liệu vận hành của APP được lưu trữ trên hạ tầng Supabase của dự án. Các bản sao lưu Google Drive được lưu trong tài khoản Drive do chính người dùng lựa chọn. Người dùng nên bảo vệ thiết bị, tài khoản Google và thông tin đăng nhập APP, đồng thời giữ thêm bản sao lưu an toàn khi cần.</p>
            <p className="mt-2">Thông tin cấp quyền Google được sử dụng để thực hiện yêu cầu của người dùng; APP không hiển thị hoặc chia sẻ mật khẩu Google. Không gửi mã xác thực hoặc thông tin bí mật cho người khác.</p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-bold">5. Chia sẻ dữ liệu</h2>
            <p>APP không bán dữ liệu cá nhân. Dữ liệu chỉ được xử lý để cung cấp chức năng của APP, vận hành dịch vụ lưu trữ và thực hiện thao tác mà người dùng yêu cầu. Google và Supabase xử lý dữ liệu theo điều khoản và chính sách riêng của họ.</p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-bold">6. Quyền lựa chọn và xóa dữ liệu</h2>
            <p>Người dùng có thể không kết nối Google Drive; việc này không ngăn cản sử dụng các chức năng khác của APP. Người dùng có thể xóa từng tệp sao lưu do APP tạo bằng chức năng xóa trong APP hoặc quản lý tệp trực tiếp trong Google Drive.</p>
            <p className="mt-2">Để ngừng cấp quyền Google cho APP, người dùng có thể thu hồi quyền truy cập trong phần quản lý kết nối bên thứ ba của Tài khoản Google. Việc thu hồi quyền sẽ khiến chức năng sao lưu Drive cần được kết nối và cấp quyền lại.</p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-bold">7. Trẻ em và thông tin người thân</h2>
            <p>APP là công cụ quản lý gia đình, không được thiết kế để trẻ em tự đăng ký hoặc tự cung cấp thông tin. Quản trị viên và người nhập dữ liệu cần có quyền phù hợp và cân nhắc trước khi đưa thông tin của người thân lên hệ thống.</p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-bold">8. Thay đổi chính sách</h2>
            <p>Chính sách có thể được cập nhật khi chức năng hoặc yêu cầu pháp lý thay đổi. Bản mới nhất sẽ được công bố tại địa chỉ trang này.</p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-bold">9. Liên hệ</h2>
            <p>Nếu có câu hỏi về quyền riêng tư hoặc dữ liệu trong APP NHẮC GIỖ, vui lòng liên hệ: <a className="font-semibold text-red-800 underline" href="mailto:scanvng@gmail.com">scanvng@gmail.com</a>.</p>
          </section>
        </div>
        <div className="mt-9 border-t border-amber-100 pt-5 text-center text-xs text-stone-500">APP NHẮC GIỖ · Chính sách quyền riêng tư</div>
      </article>
    </main>
  );
}
