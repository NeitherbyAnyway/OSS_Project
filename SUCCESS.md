# Exam Sample Success

## Sample 1: 협업 워크플로우 기초

- [x] GitHub Flow 선택 이유: 메인 브랜치 중심으로 짧은 수명의 기능 브랜치와 빠른 PR 검토를 통해 협업과 배포를 반복할 수 있기 때문에 선택했습니다.
- [x] PR: https://github.com/NeitherbyAnyway/OSS_Project/pull/33
- [x] 브랜치: `feature/add-greeting`
- [x] Red 테스트 커밋: `16f742d`
- [x] Green 구현 커밋: `be6a135`

## Sample 2: CI 파이프라인 기초

- [x] 워크플로: `.github/workflows/simple-ci.yml`
- [x] Python 3.10으로 의존성 설치, Ruff lint, pytest 실행
- [x] 성공 실행: https://github.com/NeitherbyAnyway/OSS_Project/actions/runs/48946431684

## Sample 3: 테스트 기초

- [x] `tests/test_greeting.py`에 테스트 2개 작성
- [x] Red: 구현 전 `ModuleNotFoundError`로 실패 확인
- [x] Green: 로컬에서 2개 테스트 모두 통과
- [x] TDD 커밋 흐름 기록 완료
