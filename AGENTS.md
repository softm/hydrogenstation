## 한눈·해요 공통 개발 기준 (작업 전 필수 참조)

- 모든 신규 개발·수정·검토 작업을 시작하기 전에 [중앙 AGENTS.md](https://github.com/softm/hannun-development-standards/blob/main/AGENTS.md), [COMMON-LIBRARIES.md](https://github.com/softm/hannun-development-standards/blob/main/COMMON-LIBRARIES.md), [library-inventory.json](https://github.com/softm/hannun-development-standards/blob/main/library-inventory.json), [WEB-MAP.md](https://github.com/softm/hannun-development-standards/blob/main/WEB-MAP.md) 및 해당 분야의 세부 지침을 우선 확인한다.
- 대상 서비스 최신 main과 현재 적용된 공통 라이브러리의 실제 버전/commit, 공개 API, 호환성 및 중복 구현을 먼저 확인한다. 재사용 기능은 독립 공통 모듈을 우선 사용하며 전체 앱 템플릿이나 공통 소스를 복제하지 않는다.
- 중앙 기준을 접근할 수 없으면 해당 사실을 기록하고 기존 pin과 서비스 동작을 유지한다. 사용자 최신 지시 및 서비스별 승인된 예외를 우선하며 고유 기능·데이터·테마·운영 설정은 보존한다.
- 공통 라이브러리 변경은 호환성, 고정 버전, 검증 및 롤백을 기록한다. main 병합·운영 배포·릴리스·앱 게시·광고/인증 변경은 별도 요청 범위에서만 수행한다.

# 수소한눈 개발 지침

- 사용자 소유 전기차 앱의 지도 어댑터와 돌봄한눈 공통 계산 모듈을 기반으로 한다. 재사용 기록은 docs/SOURCE_REUSE.md.
- 실제 수소충전소만 표시하며 EV 데이터·예제·타 사이트 광고 ID·비밀 키를 복사하지 않는다.
- 원/kg 가격, 차량 종류, 공급 중단·점검·영업마감, 원천 갱신과 수집 시각을 구분한다. 압력으로 완충가능대수·대기시간을 추정하지 않는다.
- 미확인 차량 종류와 지원 압력을 임의로 승용 가능·700 bar로 바꾸지 않는다. 800 bar 설비 표기를 차량 충전압력 700 bar로 임의 변환하지 않는다.
- eqpLastMdfcnDt는 설비 원천 갱신 시각, operLastMdfcnDt는 운영상태 변경 시각이다. 상대 시각은 신선도 판단에 사용하지 않는다.
- 공개 지도 조회 248건을 전국 시설 전체로 단정하지 않는다. 응답 총계와 전국 전체 커버리지는 별개다.
- 공개 원본의 담당자 성명·이메일·개인전화·사업자번호·수정자 ID는 저장하지 않는다. 충전소 대표번호 등 사용자에게 필요한 공개 필드만 허용한다.
- 전체 응답 검증 후 snapshot을 교체한다. 수집 실패 시 마지막 정상 데이터와 원래 시각을 유지한다. gzip의 실제 압축해제·SHA·건수 검증을 한다.
- data-status.html 필수: 실제 배포 파일 검증, 지역별 건수, 미수집·오류·갱신 지연 표시. 배포 성공과 수집 성공을 분리한다.
- 지도 이동은 목록·마커를 자동 갱신한다. 선택에 따른 지도 이동은 결과를 덮어쓰지 않는다. 상세 닫기에서 위치·배율을 초기화하지 않는다.
- Pages Source는 GitHub Actions, collect-and-deploy.yml 하나가 배포한다. dist는 산출물이며 운영 URL은 루트다.
- 인증키는 HYDROGEN_SERVICE_KEY Actions Secret으로만 관리하고 브라우저에는 공개 지도 ID와 데이터 URL만 둔다.
- npm run check, npm test, npm run build를 실행하고 적절한 브라우저 검증을 한다.

## 공통 수집현황 기준 (사용자 요청, 2026-10-21)
- 데이터 수집 서비스의 data-status.html에 수집 주기·예약 방식·활성 여부, 마지막 시도·성공·완료 시각(KST 초 단위), 경과 시간·소요 시간, 수집처·건수·증감, 실패 사유·연속 실패, 배포 시각과 실행 링크를 표시한다.
- 성공/실패 실행 이력을 실제 실행마다 누적 보관한다. 과거 이력을 임의 생성하지 않는다. 수집 성공과 배포 성공을 구분하고 비밀키·원본 오류·개인정보는 공개 기록에 남기지 않는다.
- 공통 UI 기준: 수집 주기와 마지막 수집 성공 시각을 페이지 상단의 강조 카드로 표시한다. 큰 글자·색상 배경·굵은 테두리를 사용하고 갱신 지연은 문구와 색상으로 구분한다.
