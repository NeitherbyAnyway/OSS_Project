# OSS Project

오픈 소스 소프트웨어 개발 과정에서 GitHub 기반 협업, 자동화, 배포 관리를 실습하고, DORA 4대 지표를 계산하는 프로젝트입니다.

## 프로젝트 소개

이 저장소는 GitHub Actions와 GitHub API를 활용해, 팀의 개발 속도와 안정성을 정량적으로 확인하는 실습용 프로젝트입니다. 특히 다음과 같은 목표를 가집니다.

- GitHub 저장소를 기반으로 한 협업 실습
- 자동화 워크플로 작성 실습
- DORA 4대 지표 도입 및 계산
- 자동 주간 보고서와 대시보드 생성
- 배포/릴리즈/이슈 데이터를 바탕으로 한 운영 지표 분석

## 핵심 기능

- GitHub Actions 기반 자동 처리량 계산
- DORA 4대 지표 추적
- GitHub Release 및 이슈 데이터를 활용한 대리 지표 계산
- JSON 산출물 생성
- 주간 Markdown 보고서 생성
- Chart.js 기반 대시보드 생성
- GitHub Artifact로 결과물 보관

## 사전 준비 사항

- Python 3.x
- Git
- GitHub 계정
- GitHub Actions 사용 가능 저장소
- GitHub Desktop 또는 VS Code 권장

## DORA 지표 자동화

`.github/workflows/throughput.yml` 파일은 매주 일요일 00:00 UTC에 자동 실행되며, 필요할 때는 수동으로도 실행할 수 있습니다. 이 워크플로는 최근 7일 동안의 GitHub 데이터를 수집하고, DORA 4대 지표를 계산한 뒤 결과를 GitHub Actions 요약과 아티팩트로 남깁니다.

실행 과정은 다음과 같습니다.

1. 저장소와 GitHub API 데이터 수집
2. 배포/릴리즈 기반 지표 계산
3. 주간 처리량 계산
4. JSON, Markdown, HTML 대시보드 생성
5. `weekly-dora-report` 아티팩트로 업로드

## 산출물

워크플로가 실행되면 아래 파일들이 생성됩니다.

- `dora-metrics.json`: 원시 지표 데이터
- `weekly-report.md`: 주간 보고서
- `dora-dashboard.html`: Chart.js 기반 시각화

## 대시보드 미리보기

아래 이미지는 최신 실행 결과를 기반으로 생성된 DORA 대시보드입니다.

![DORA 대시보드](docs/dora-dashboard.png)

## DORA 4대 지표 정의

- 배포 빈도(Deployment Frequency)
  - 일주일 동안 얼마나 자주 성공적인 배포 또는 릴리즈가 발생했는지 측정합니다.

- 변경 리드 타임(Lead Time for Changes)
  - 변경이 시작된 시점부터 운영 배포 또는 릴리즈가 완료될 때까지 걸린 시간을 의미합니다.

- 변경 실패율(Change Failure Rate)
  - 배포나 릴리즈 중 실패가 발생한 비율을 의미합니다.

- MTTR(Mean Time to Restore)
  - 장애 또는 실패가 발생한 뒤 서비스를 복구하는 데 걸린 평균 시간을 의미합니다.

## 현재 구현 방식의 특징

이 저장소는 실제 배포 이벤트가 없어 GitHub의 배포 기록이 비어 있는 상태입니다. 따라서 현재 구현은 GitHub Release와 이슈 라벨을 기반으로 한 대리 지표 방식으로 동작합니다.

- 배포 빈도: Release 수를 기준으로 계산
- 리드 타임: Release 시간과 커밋 시점 비교
- 변경 실패율: `dora-failure` 라벨이 붙은 이슈와 관련된 Release 비율 계산
- MTTR: 실패 이슈 생성부터 종료까지 걸린 시간 계산

이 방식은 실제 배포가 없을 때 DORA 개념을 정량화하는 데 유용하지만, 실제 운영 환경의 배포 데이터와는 차이가 있을 수 있습니다.

## 실행 방법

1. 저장소에 변경 사항을 커밋합니다.
2. GitHub 저장소로 push합니다.
3. GitHub의 Actions 탭에서 `Weekly Throughput` 워크플로를 선택합니다.
4. `Run workflow` 버튼을 클릭하여 수동 실행하거나, 일정에 따라 자동 실행됩니다.
5. 실행 완료 후 `weekly-dora-report` 아티팩트를 다운로드하여 결과를 확인합니다.

## CI/CD 및 GitHub Pages 배포

`.github/workflows/ci-cd.yml`은 pull request와 `main` 브랜치 push에서 실행됩니다. Build와 Test는 서로 의존하지 않으므로 병렬 실행하고, Deploy는 Build·Test 성공과 변경 파일 조건을 모두 기다립니다. Build는 Python 스크립트를 lint하고 Pages 사이트를 아티팩트로 업로드합니다. Test는 [재사용 워크플로](.github/workflows/reusable-python-tests.yml)로 분리되어 Python 3.11/3.12/3.13과 Ubuntu/Windows 조합에서 실행됩니다. Python 설정 및 선택적 pip 캐시는 [Composite Action](.github/actions/setup-python/action.yml)으로 공통화했습니다.

개발 의존성은 [`requirements-dev.txt`](requirements-dev.txt)에 고정하고 Build 단계에서 pip 캐시를 사용합니다. cache hit 여부와 의존성 설치 시간은 Actions 실행 요약에 기록됩니다. 선택적 배포를 위해 변경 파일을 검사하며 `site/` 또는 `docs/dora-dashboard.png`가 바뀐 `main` push만 Pages에 배포합니다. `main`에서 `workflow_dispatch`로 수동 배포할 수도 있습니다.

Pages는 `gh-pages` 브랜치의 루트에서 배포합니다. 저장소의 **Settings > Pages > Build and deployment**에서 Source를 **Deploy from a branch**, Branch를 **gh-pages**, Folder를 **/(root)**로 설정하세요. Production 배포는 기존 `pr-preview/` 경로를 보존합니다. 별도 PR 워크플로가 같은 저장소의 pull request 미리보기를 게시하고 PR에 링크를 남기며, PR이 닫히면 미리보기 파일을 정리합니다. Fork에서 온 PR은 쓰기 권한을 부여하지 않도록 미리보기를 게시하지 않습니다. 배포에는 `GITHUB_TOKEN`만 사용하며 PAT나 저장소 Secret이 필요하지 않습니다.

배포되는 정적 사이트의 원본은 [`site/index.html`](site/index.html)입니다. PR 변경 미리보기는 `pr-preview/<PR 번호>/` 경로에, production 사이트는 `gh-pages` 루트에 배포됩니다.

실행 시간과 캐시 hit/miss를 비교한 측정 결과는 [Week 8 최적화 보고서](docs/week-eight-optimization-report.md)를 참고하세요.

## Google Cloud Run 배포

`Package and container` 검증 워크플로가 `main`에서 성공하면 [`cloud-run.yml`](.github/workflows/cloud-run.yml)이 Docker 이미지를 Artifact Registry에 올리고 Cloud Run에 배포합니다. GitHub Actions는 장기 보관 서비스 계정 키 대신 Workload Identity Federation(OIDC)을 사용합니다. GCP 프로젝트 설정, 필수 IAM 권한, GitHub Actions 변수는 [Week 10 배포 안내](docs/week-ten-multiplatform-deployment.md)를 참고하세요. GCP 변수가 아직 설정되지 않은 저장소에서는 배포 job이 건너뛰며, Pages와 CI 검증은 계속 동작합니다.

## npm 패키지와 Docker 이미지

대시보드는 `@neitherbyanyway/oss-project-dashboard` npm 패키지와 `ghcr.io/neitherbyanyway/oss-project-dashboard` 컨테이너 이미지로 배포할 수 있습니다. PR에서는 Node 테스트와 Docker 빌드·실행 smoke test를 수행하고, `main`에 반영되면 `GITHUB_TOKEN`의 `packages: write` 권한으로 GitHub Packages와 GHCR에 게시합니다. PR 검증 단계에서는 레지스트리에 배포하지 않습니다.

로컬 실행에는 Node.js 20 이상과 Docker가 필요합니다.

```bash
npm ci
npm test
npm start
# http://127.0.0.1:8080 에서 대시보드 확인

docker build -t oss-project-dashboard .
docker run --rm -p 8080:8080 oss-project-dashboard
```

새 npm 버전을 배포할 때는 `package.json`과 `package-lock.json`의 버전을 함께 올린 뒤 `main`에 반영합니다. 동일 버전의 재실행은 이미 게시된 패키지를 확인해 건너뜁니다. 컨테이너는 `latest`, 패키지 버전, 커밋 SHA 태그로 게시됩니다.

Dependabot은 매주 월요일 UTC 03:00에 npm, Docker, GitHub Actions 업데이트를 확인합니다. 자동 병합은 검토 가능한 **patch 업데이트만** 대상으로 하며, `main`의 필수 검사를 통과해야 합니다. 이를 사용하려면 저장소 설정에서 **Allow auto-merge**를 켜고 `main`에 필수 상태 검사를 지정해야 합니다. 의존성 보안 워크플로는 PR/변경 시와 매주 월요일 UTC 03:30에 `npm audit`을 실행하고, 결과 요약과 30일 보관 JSON 보고서를 남깁니다. High/Critical 취약점은 검사를 실패 처리합니다. npm 의존성이 없는 경우 보고서는 취약점 0건을 기록합니다.

동작과 게시 절차는 [Week 9 패키지·보안 보고서](docs/week-nine-package-security.md)에 정리되어 있습니다.

## Feature Flags 및 실험 보고서

`/experiments.html`에서 익명 ID 기반 Feature Flags와 안정적인 A/B variant 배정을 확인할 수 있습니다. 서버는 식별자 대신 해시된 ID와 이벤트 유형만 로그에 기록합니다. Cloud Run에서 `FEATURE_FLAGS_JSON` 및 `EXPERIMENTS_JSON` 환경 변수를 설정해 rollout 비율이나 실험 variant 비율을 조정할 수 있습니다.

11–13주차 실험 가이드, 10개 합성 persona 프롬프트, 익명 피드백 CSV 형식, `[EXPERIMENT]` 이슈 양식은 [실험 및 주간 보고서 안내](docs/week-eleven-thirteen-experimentation.md)에 있습니다. 매주 일요일과 실험 이슈 변경 시 Actions가 보고서를 요약에 기록하고 30일 artifact로 보관합니다. 실제 참가자 피드백이 없으면 결과는 **INCOMPLETE**이며, 합성 persona 프롬프트는 실제 사용자 조사나 2주간의 검증을 대신하지 않습니다. 프로젝트 보드를 만든 후에는 `EXPERIMENT_PROJECT_URL` Actions variable을 설정하세요.

제출용 산출물은 [Week 10 배포 URL 및 workflow](docs/submission/week-10-deployment-deliverable.md)와 [Week 13 LLM persona 시뮬레이션 보고서](reports/week-13-llm-persona-simulation.md)를 참고하세요. LLM 시뮬레이션 결과와 실제 사용자 관측 결과는 구분해 기록합니다.

## 결과물 활용

- 수업 보고서 작성
- GitHub Actions 자동화 실습 결과 기록
- DORA 개념 이해 및 비교 분석
- 운영 지표 관찰 및 팀 성과 해석

## 비동기 협업 문서

- [Getting Started](https://github.com/NeitherbyAnyway/OSS_Project/wiki/Getting-Started)
- [Development Guide](https://github.com/NeitherbyAnyway/OSS_Project/wiki/Development-Guide)
- [Troubleshooting](https://github.com/NeitherbyAnyway/OSS_Project/wiki/Troubleshooting)
- [Architecture Decision Records](docs/adr/)
- [Issue response and SLA](docs/community-support.md)

## 저장소 참여 및 정책

- [기여 가이드](CONTRIBUTING.md)
- [행동 강령](CODE_OF_CONDUCT.md)
- [MIT License](LICENSE)
- [라이선스 비교 및 선정 근거](docs/license-selection.md)
- [InnerSource 도입 로드맵](docs/inner-source-roadmap.md)

## 요약

이 프로젝트는 단순히 코드만 작성하는 수준을 넘어서, GitHub 기반 협업 흐름과 자동화된 지표 생성까지 함께 다루는 실습 형태입니다. 저장소 안에서 자동으로 DORA 지표를 계산하고, 결과를 아티팩트와 대시보드 형태로 남기도록 구성한 것이 핵심입니다.


