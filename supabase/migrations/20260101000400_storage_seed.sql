-- Task 003-4: Storage 버킷/정책과 시드 데이터
-- 버킷은 모두 비공개. 업로드/수정/삭제는 service role 전용이므로 해당 정책을 만들지 않는다. anon 정책 없음.

-- ---------------------------------------------------------------
-- Storage 버킷
-- ---------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('signatures',    'signatures',    false, 1048576,  array['image/png']),
  ('contract-pdfs', 'contract-pdfs', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

create policy signatures_select_banquet_admin on storage.objects
  for select to authenticated
  using (bucket_id = 'signatures' and (select public.has_role('admin', 'banquet')));

create policy contract_pdfs_select_banquet_admin on storage.objects
  for select to authenticated
  using (bucket_id = 'contract-pdfs' and (select public.has_role('admin', 'banquet')));

-- ---------------------------------------------------------------
-- 시드: 기준 정보 (멱등)
-- ---------------------------------------------------------------
insert into public.wage_rates (effective_from, hourly_wage, created_by)
values ('2000-01-01', 10900, null)
on conflict (effective_from) do nothing;

insert into public.insurance_rates (effective_from, rate, created_by)
values ('2000-01-01', 0.00900, null)
on conflict (effective_from) do nothing;

insert into public.banks (code, name, is_active) values
  ('002', 'KDB산업', true),
  ('003', 'IBK기업', true),
  ('004', 'KB국민', true),
  ('007', '수협', true),
  ('011', 'NH농협', true),
  ('020', '우리', true),
  ('023', 'SC제일', true),
  ('027', '한국씨티', true),
  ('031', 'iM뱅크(대구)', true),
  ('032', '부산', true),
  ('034', '광주', true),
  ('035', '제주', true),
  ('037', '전북', true),
  ('039', '경남', true),
  ('045', '새마을금고', true),
  ('048', '신협', true),
  ('071', '우체국', true),
  ('081', '하나', true),
  ('088', '신한', true),
  ('089', '케이뱅크', true),
  ('090', '카카오뱅크', true),
  ('092', '토스뱅크', true)
on conflict (code) do nothing;

-- ---------------------------------------------------------------
-- 시드: 동의서 템플릿 v1 (placeholder, U-11)
-- ---------------------------------------------------------------
insert into public.consent_templates (version, body, items, effective_from)
values (
  1,
  $consent$[임시 문구] 법무 검토 전 운영 반영 금지(U-11)

개인정보 수집·이용 동의서

회사(이하 "사업주")는 일용직 근로계약 체결 및 급여 지급을 위하여 아래와 같이 개인정보를 수집·이용합니다. 아래 내용을 읽고 항목별로 동의 여부를 선택해 주십시오.

가. 수집하는 개인정보 항목 (필수)
  - 성명, 연락처, 주민등록번호, 은행명 및 계좌번호, 예금주, 근무일자 및 근무시간, 서명 이미지

나. 개인정보의 이용 목적 (필수)
  - 근로계약서 작성 및 보관, 급여 및 세금·보험료 계산과 지급, 근로 관련 법령상 의무 이행

다. 개인정보의 보유 및 이용 기간 (필수)
  - 수집일로부터 3년간 보관 후 지체 없이 파기합니다. 단, 관계 법령에 따라 보존이 필요한 경우 해당 기간 동안 보관합니다.

라. 개인정보의 제3자 제공 및 고지 사항 (필수)
  - 급여 이체를 위한 금융기관, 4대 보험 및 세무 신고를 위한 관계 기관에 필요한 범위에서 제공될 수 있습니다.
  - 동의를 거부할 권리가 있으나, 필수 항목에 동의하지 않을 경우 근로계약 체결 및 급여 지급이 제한될 수 있습니다.

※ 본 문서의 문구는 임시 placeholder이며 법무 검토 후 교체됩니다.$consent$,
  $items$[
    {"key": "ga",   "label": "가. 수집 항목",              "required": true, "text": "[임시] 성명, 연락처, 주민등록번호, 은행명 및 계좌번호, 예금주, 근무일자 및 근무시간, 서명 이미지를 수집하는 것에 동의합니다."},
    {"key": "na",   "label": "나. 이용 목적",              "required": true, "text": "[임시] 근로계약서 작성 및 보관, 급여 및 세금·보험료 계산과 지급, 법령상 의무 이행을 위해 이용하는 것에 동의합니다."},
    {"key": "da",   "label": "다. 보유 및 이용 기간",      "required": true, "text": "[임시] 수집일로부터 3년간 보유 및 이용하는 것에 동의합니다."},
    {"key": "ra",   "label": "라. 제3자 제공 및 고지 사항", "required": true, "text": "[임시] 급여 이체 금융기관, 4대 보험 및 세무 신고 관계 기관에 필요한 범위에서 제공될 수 있음을 확인하고 동의합니다."}
  ]$items$::jsonb,
  '2000-01-01'
)
on conflict (version) do nothing;

-- ---------------------------------------------------------------
-- 시드: 계약서 템플릿 v1 (placeholder, U-03, U-11)
-- ---------------------------------------------------------------
insert into public.contract_templates (version, body, effective_from)
values (
  1,
  $contract$[임시 문구] 법무 검토 전 운영 반영 금지(U-11)

일용직 근로계약서

사업주 {{employer_name}} (대표자 {{employer_representative}}, 주소 {{employer_address}}) (이하 "사업주")와 근로자 {{worker_name}} (이하 "근로자")는 다음과 같이 근로계약을 체결한다.

제1조 (계약기간)
  근무일자 {{work_date}}, {{start_time}} 부터 {{end_time}} 까지 1일간으로 한다.

제2조 (근무장소 및 업무)
  1. 근무장소: {{work_place}}
  2. 업무내용: {{work_task}}

제3조 (임금)
  1. 시급은 {{hourly_wage}}원으로 한다.
  2. 임금은 {{pay_date}}에 근로자가 입력한 계좌로 지급한다.

제4조 (근로시간 및 휴게)
  1. 근로시간은 {{start_time}} 부터 {{end_time}} 까지이며, 법정 최소 휴게시간 {{break_minutes}}분을 차감한 계약서상 근로시간은 {{work_hours}}시간이다.
  2. 휴게시간은 근로기준법에 따라 근로시간이 8시간 이상인 경우 60분 이상, 8시간 미만인 경우 30분 이상을 근로시간 도중에 부여한다.
     (본 계약서의 표시 시간은 법정 최소 휴게시간 기준이며, 실제 급여는 담당자가 입력한 휴게시간 기준으로 계산된다.)

제5조 (계약의 해지)
  사업주와 근로자는 사정에 따라 계약을 해지할 수 있으며, 해지 시까지 근로한 시간에 대한 임금은 지급한다.

제6조 (계약 체결 간주)
  본 양식 제출 시 사업주와 계약을 체결한 것으로 간주한다.

※ 본 문서의 문구는 임시 placeholder이며 법무 검토 후 교체됩니다.$contract$,
  '2000-01-01'
)
on conflict (version) do nothing;

-- ---------------------------------------------------------------
-- 시드: 고정 설정값 (U-09)
-- ---------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('payment_memo',  to_jsonb('호텔 일용직'::text)),
  ('employer_info', jsonb_build_object(
    'name', '(설정 필요)',
    'representative', '(설정 필요)',
    'address', '(설정 필요)'
  ))
on conflict (key) do nothing;
