# APP NHẮC GIỖ — trạng thái đối chiếu migration cơ sở dữ liệu

**Cảnh báo an toàn:** Không chạy `supabase db reset`, `supabase db push`, không chạy lại `supabase/schema.sql` trên project đang có dữ liệu thật cho đến khi hoàn tất đối chiếu migration. Chỉ dùng migration tiến về phía trước đã được kiểm tra.

Project đang chạy: `jsvaguclflhkrafytjyx`.

## Vì sao cần đối chiếu

- Supabase đang ghi nhận các migration đã áp dụng với version từ ngày 23–24/12/2026.
- Một số SQL đã áp dụng đang nằm ở thư mục `supabase/` gốc thay vì `supabase/migrations/`.
- Một số file trong `supabase/migrations/` có timestamp khác với version thực tế trong `supabase_migrations.schema_migrations`.
- `supabase/schema.sql` là schema nền cũ, không phải bản dump đầy đủ của trạng thái live hiện tại. Nó không chứa một số RPC/hàm đã bổ sung sau đó.
- Vì vậy không được giả định rằng chỉ chạy toàn bộ file trong `supabase/migrations/` sẽ tái tạo chính xác database hiện tại.

## Migration ledger đã áp dụng trên project live

| Version | Tên migration |
|---|---|
| 20261223071025 | app_nhac_gio_initial_schema |
| 20261223071126 | member_real_name_change_requests |
| 20261223071127 | target_real_name_change_requests |
| 20261223071129 | member_editor_identities |
| 20261223071130 | member_editor_identity_change_requests |
| 20261223071132 | admin_member_name_change_completion_notice |
| 20261223071133 | restore_member_real_name_request_update_grant |
| 20261223071135 | scope_editor_identity_requests_to_device |
| 20261223071137 | scope_member_activity_and_real_name_requests_to_device |
| 20261223122205 | align_app_schema_features_notifications_story_proposals |
| 20261223122350 | enable_story_proposal_editor_attribution_and_rpcs |
| 20261223122458 | separate_family_announcements_and_complete_story_audit |
| 20261224013609 | save_member_facebook_link |
| 20261224021827 | activate_member_photo_delete_proposals_031 |
| 20261224022522 | record_photo_delete_proposal_device_rpc |
| 20261224022556 | remove_legacy_two_arg_photo_delete_rpc |
| 20261224022855 | restore_admin_photo_delete_review_rpc |
| 20261224034210 | add_member_cancel_own_pending_request |
| 20261224040122 | audit_member_request_lifecycle |
| 20261224040153 | audit_member_photo_proposal_cancellation |
| 20261224042332 | align_request_history_member_scope |
| 20261224044421 | prevent_duplicate_pending_request_fields |
| 20261224050302 | harden_current_role_name_search_path |
| 20261224050842 | restore_admin_media_delete_and_audit_rpcs |
| 20261224051000 | atomic_admin_photo_mutations |
| 20261224051109 | atomic_member_delete_with_audit |
| 20261224051349 | fix_photo_delete_audit_actor |

## Dữ liệu thật — không được seed hoặc ghi đè

Số lượng kiểm tra gần nhất (24/12/2026):
- members: 15
- pending_requests: 25
- member_changes: 131
- member_media: 4
- member_story_proposals: 9
- device_notifications: 30

Các giao dịch thử nghiệm đã rollback; số dòng kiểm tra mang tiền tố TEST hoặc URL test đều bằng 0.

`member_stories` hiện có 0 dòng. Nhật ký đang có các sự kiện duyệt/xóa ký ức và xóa trực tiếp bởi Admin tương ứng; không được tự ý phục hồi hoặc nhập lại nội dung nếu chưa đối chiếu với người dùng.

## Quy tắc triển khai

1. Không sửa project Supabase cũ `fdagqsofhovegsbraxop`.
2. Không xóa, truncate, seed hoặc import đè bất kỳ bảng dữ liệu thật nào của project mới.
3. Trước khi chuẩn hóa migration chain, phải so sánh từng object live (tables, columns, constraints, indexes, triggers, policies, functions, grants, storage policies) với SQL nguồn.
4. Chỉ sau khi đối chiếu xong mới tạo baseline/migration chain khớp version ledger; kiểm thử trên database thử riêng trước.
5. Mọi thay đổi production phải là forward-only migration có rollback/verification plan rõ ràng.
