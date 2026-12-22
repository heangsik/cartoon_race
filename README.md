# 카툰 레이싱 연습 (1차)

브라우저에서 여는 카툰풍 3D 레이싱 게임의 1차 버전이다. 혼자 연습 모드만 들어 있다.
설계와 계획은 아래 문서를 따른다.

- 설계: `docs/design.md`
- 구현 계획: `docs/phase1-plan.md`

## 실행

```bash
npm install
npm run dev
```

터미널에 뜨는 주소(기본 http://localhost:5173)를 브라우저에서 열면 된다.

빌드한 결과물을 보려면:

```bash
npm run build
npm run preview
```

`dist/` 폴더가 빌드 산출물이다.

## 조작

| 동작 | 키보드 | 컨트롤러 |
|---|---|---|
| 가속 | W / 위 화살표 | RT |
| 브레이크 / 후진 | S / 아래 화살표 | LT |
| 조향 | A, D / 좌우 화살표 | 왼쪽 스틱 |
| 핸드브레이크 | 스페이스 | B |
| 시점 바꾸기 | C | Y |
| 리셋 | R | X |

## 테스트

```bash
npm test
```

차 움직임, 코스 계산, 랩 판정 로직 테스트가 돈다.

## 구조

- 차 움직임 계산(`src/carPhysics.ts`)은 화면과 분리된 순수 로직이다.
- 조종 신호는 `CarInput` 모양 하나로 통일했다. 나중에 AI 판단과 온라인 상대 입력도 같은 모양으로 넣으면 된다.
- 코스 정보는 `src/trackData.ts` 한곳에서 관리한다.
- 차 성능 숫자는 `CarSetup` 묶음(`src/config.ts`의 `DEFAULT_CAR_SETUP`)으로 모아 `stepCar`에 넘긴다. 나중에 세팅 화면에서 바꿀 수 있는 모양이다.
- 코스는 `CourseDefinition` 객체 하나로 표현하고, `trackData`/`trackMesh`/`scenery`가 그 정의를 받아 동작한다. 지금은 시골 타원 코스 하나뿐이다.
- 도로 상태는 `SURFACE_CONDITIONS` 표로 둔다. 지금은 마른 포장도로와 잔디만 있고, 젖은 도로 같은 상태는 표에 행을 추가하면 된다.
