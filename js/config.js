// ============================================================
//  모든 수치 상수는 여기 한 곳에서 조정한다.
//  (확률은 0~1 또는 % 로 주석에 표기)
// ============================================================
export const CONFIG = {
  saveVersion: 1,
  storagePrefix: 'lckc',
  startYear: 2026,

  // ---------------- 경기 엔진 ----------------
  match: {
    tickSec: 5,
    laningEnd: 840,            // 14:00 라인전 종료
    midEnd: 1500,              // 25:00 이후 후반
    maxTime: 4200,             // 안전장치: 70분이 넘으면 강제 종료 판정 (검사기에서 위반으로 집계)
    blueSideBonus: 0.25,       // 블루 진영 파워 보정 (교전 피해량)
    statScale: 0.27,           // 능력치 차이가 파워에 반영되는 비율 (클수록 강팀이 더 자주 이김)
    // 내 선수 경기력(파워) 보정 = (컨디션−conditionRef)×condition − max(0, 피로−fatigueFrom)×fatigue + (멘탈−60)×mental
    // 처음엔 컨디션 0.06·기준 70·피로 0.05·멘탈 0.03이라 컨디션이 평점에 거의 영향이 없었다(좋음 vs 나쁨 평점 차 0.6). 영향을 키우되 푹 쉰 선수가 덤으로 세지지 않게 기준을 80으로 올림
    userPerf: { condition: 0.12, conditionRef: 80, fatigue: 0.1, fatigueFrom: 40, mental: 0.05 },
    perfSdBase: 2.0,           // 경기 당 개인 컨디션 흔들림 기본값 (+variance 보정)
    // 포지션별 기본 GPM (패시브 골드 포함)
    gpm: { TOP: 345, JGL: 315, MID: 365, ADC: 385, SUP: 215 },
    csPerMin: { TOP: 8.3, JGL: 6.2, MID: 8.8, ADC: 9.4, SUP: 1.3 },
    lateGpmBoost: 0.35,        // 30분에 GPM이 +35%
    farmSkillEffect: 0.002,    // (라인전+피지컬)/2 - 70 1점당 수입 배율
    laneGoldEffect: 0.004,     // 라인 상태 1점당 수입 배율
    xpPerMin: { TOP: 470, JGL: 400, MID: 480, ADC: 400, SUP: 330 },
    xpTable: [0, 280, 660, 1140, 1720, 2400, 3180, 4060, 5040, 6120, 7300, 8580, 9960, 11440, 13020, 14700, 16480, 18360],
    deathTimer: [6, 6, 8, 8, 10, 12, 16, 21, 26, 32.5, 35, 37.5, 40, 42.5, 45, 47.5, 50, 52.5],
    deathTimerLateMult: 0.012, // 15분 이후 1분당 부활 시간 +1.2%
    catchUpXp: 0.35, catchUpMax: 1.0,  // 상대 평균보다 레벨이 낮으면 1레벨당 경험치 +35% (최대 +100%)
    gold: {
      kill: 250, firstBlood: 100, assistPool: 120, bountyPerStreak: 150, maxBounty: 1000,
      goldBountyFrom: 1000, goldBountyPerK: 150,   // 같은 포지션 평균보다 1천 넘게 번 선수: 초과 1천당 현상금 150
      towerOuterEarly: 650,    // 14분 전 외곽 포탑 (방패 골드 포함, 팀 전체)
      towerOuter: 350, towerInner: 300, towerInhib: 350, inhib: 100, nexusTower: 100,
      dragon: 150, grubs: 180, herald: 200, elder: 250, atakhan: 300,
      baronPerAlive: 300,      // 바론: 처치 팀 생존자 1인당 (버프는 공성 능력으로만)
      objBounty: { gap: 3000, tower: 150, dragon: 200, baron: 1000, elder: 300, herald: 150 },  // 이만큼 뒤진 팀이 가져가면 추가 팀 골드
    },
    // 선수 파워 (교전 피해량에 반영)
    power: {
      goldPerK: 0.9,           // 선수 골드가 같은 포지션 평균보다 1천 많을 때마다
      goldSoftK: 1.5, goldSoftMult: 0.4,   // 1.5천 골드를 넘는 차이는 40%만 반영
      levelPer: 0.55,          // 레벨 1 차이당
      compWeight: 0.55,        // 조합 한타·이니시 (3명 이상 교전에서만)
      mentalBehindGap: 2000, baseDefense: 0.15,
      refLevel: 72.8,          // 교전 피해 기준 경기 수준 (10명 평균 능력치 파워 + 숙련도, 검사기 무작위 팀 평균)
    },
    // ---- 시뮬레이션 (계획 → 이동 → 도착 → 판정) ----
    sim: {
      moveSpeed: 0.030,        // 초당 이동 거리 (맵 대각선 1.30 ≈ 43초). 실제 길은 직선보다 평균 1.1배 길어 직선 시절 0.0275에서 올림
      maxSpeedMult: 1.15,      // 신발·기동성 보정 최대치 (검사기 기준)
      recallChannel: 8,        // 귀환 채널링(초) → 우물
      tpChannel: 4,            // 텔레포트 채널링(초) → 아군 포탑·와드·미니언
      tpCooldown: 300,
      campClearSec: 10,        // 정글 캠프 하나 정리 시간 (아래 campClear에 없는 캠프)
      campClear: { blue: 15, red: 15, gromp: 8, wolves: 8, raptors: 8, krugs: 10 },   // 캠프별 정리 시간(초)
      // 이동(포지션별 행동 + 조향). 거리 단위 = 미니맵 0~1
      move: {
        accel: 0.9,              // 1초에 최고 속도의 이 비율까지 속도를 바꿀 수 있음 (출발 가속·도착 감속)
        arriveR: 0.025,          // 목표까지 이 거리 안에서 감속
        turnDeg: 110,            // 1초 최대 회전 (교전 카이팅·도주는 예외)
        lookahead: 1.0,          // 경로 위 앞쪽 점 (최고 속도 × 이 값)
        sepR: 0.014, sepW: 0.008, sepSmooth: 0.7,   // 같은 팀 밀어내기 반경·세기(상한)·부드럽게
        nearGoal: 0.04, holdSec: 3,   // 가까운 목표가 바위 너머로 살짝 옮겨지면 3초까지 원래 목표 유지
        supFollow: 0.12, supFar: 0.03,   // 서폿이 원딜 위치를 따라가는 비율, 이보다 멀면 빠르게 따라붙음
        replanSec: 3, repathDist: 0.004, repathFar: 0.06,   // 목표가 0.004~0.06 옮겨지면 경로 끝만 바꾸고, 0.06 넘으면 새로 찾음. 막혔을 때 3초마다 다시
        wanderR: 0.004,          // 대기 중 아주 작은 움직임
        laneJitR: 0.008, laneJitSec: [1, 3],   // 라인전 막타 움찔
        jitSpeed: 0.22,          // 자리에 와 있을 때 움찔·대기 움직임 속도 (최고 속도 비율)
        backR: 0.035,            // 이 거리 안의 목표가 뒤쪽이면 천천히 돌아섬
        wardEvery: [70, 110], wardStay: 4, wardRange: 0.11, visionLead: 55,
        orbitR: { camp: 0.008, pit: 0.016, roleShift: 0.012 },
        gankDirect: 0.05,        // 이 거리 안이면 대상에게 바로
        scatter: 0.05,           // 도망칠 때 흩어지는 폭
        fight: { front: 0.008, mid: 0.018, diveIn: 0.004, flank: 0.02, back: 0.032, kite: 0.006, spread: 0.03 },
        formation: { joinR: 0.12, front: 0.034, back: 0.03, side: 0.03, moveR: 0.03, arrived: 0.62, faceR: 0.15, siegeIn: 0.85 },   // 이동 중 대형 간격 / 도착 후 배율
      },
      campRespawn: 135,
      regenPerSec: 0.004,      // 비전투 체력 회복
      recallHp: 0.32,          // 이 체력 아래면 귀환
      recallGoldExtra: 250,    // 다음 아이템 가격 + 이 골드가 모이면 귀환 고려
      // 교전
      clusterLink: 0.07,       // 이 거리 안의 선수들을 한 무리로 묶음
      engageRange: 0.065,      // 적과 이 거리 안이면 교전 개시 판정
      fightRadius: 0.085,      // 교전 중심에서 이 거리 안이면 참여
      joinRange: 0.33,         // 아군 교전에 합류하러 가는 거리
      fightMaxTicks: 4, fightMaxTicksBig: 5,   // 교전 최대 길이(틱): 소규모 / 8명 이상
      fightSwing: 0.4,         // 교전마다 팀 집중력 (피해 배율 e^N(0,σ))
      dps: 0.046,              // 기본 초당 피해 (체력 1 = 한 명)
      powScale: 10,            // 파워 10 차이당 피해 e배
      focus: 0.6,              // 같은 대상을 집중 공격할 확률
      fleeHp: 0.25,            // 이 체력 아래면 도주
      fleeRatio: 0.65,         // 남은 전력이 상대의 이 비율 아래면 팀 전체 후퇴
      fleeRatioBig: 0.35,       // 8명 이상 큰 교전 후퇴 기준 (더 오래 버팀)
      bigFightDps: 2.6,         // 8명 이상 큰 교전 피해 배율 (본 교전)
      bigFightOpen: 1.6,        // 큰 교전 첫 교환(5초) 피해 배율
      fleeHpBig: 0.08,          // 큰 교전 개인 도주 체력
      lastFleeHp: 0.7, lastEscape: 0.4,   // 큰 교전에서 혼자 남으면 체력 70% 아래에서 빠지고, 잡힐 확률 40%
      mutualDisengage: 0.18,   // 큰 교전 첫 5초 뒤 팽팽하면 양 팀이 빠질 확률
      catchSmall: 0.3,         // 5명 이하 교전에서 잡힐 확률 배율 (도주가 쉬움)
      catchPerChaser: 0.05,    // 추격자 1명 늘 때마다 잡힐 확률 배율 +
      catchBase: 0.17,         // 도주자가 잡힐 기본 확률
      trade: { chance: 0.07, intensity: 0.45, fleeHp: 0.45 }, // 라인전 견제
      engage: { objective: 0.11, objTaking: { baron: 0.08, elder: 0.7 }, objTakingMin: { elder: 4 }, structure: 0.05, numbers: 0.07, gank: 0.25, roam: 0.02, late: 0.02 },
      avoidRatio: 0.8, avoidGap: 0.12, retreatSlack: 0.02, retreatBehind: 0.02, siegeChainRadius: 0.2, siegeChainRatio: 0.9,         // 전력비가 이 아래면 교전을 피해 물러남 (avoidGap: 교전 개시 거리 밖으로 이만큼만 물러난다 — 포탑까지 가지 않는다)
      // 킬 배분: 마무리 일격 = 그 대상에게 준 피해(기여) × 포지션 가중치 × 챔피언 성향
      // 오브젝트 준비 중 강가 장악: 둥지 근처(radius) 전력비로 control(둥지 앞 강가 전진)·push(상대 대기 지점까지 밀기)·hold·yield(더 뒤로)
      river: { radius: 0.35, controlEnter: 1.15, controlKeep: 0.9, pushRatio: 1.9, pushKeep: 1.6, yieldBelow: 0.7, yieldKeep: 0.8,
        boldBonus: 0.15, minHold: 10, controlDist: 0.08, yieldDist: 0.2, pushR: 0.22,
        pushKeys: ['dragon', 'grubs', 'herald'] },   // 밀어내기·뒤로 빠지기는 이 오브젝트만 (바론·장로는 강가 장악 / 대기까지 — 끝까지 버틴다)
      // 오브젝트 스탠스 (등장 1분 전 한 번 결정) · 진입·후퇴 히스테리시스 · 계획 최소 유지
      stance: {
        bias: { dragon: 3.8, baron: 1.4, elder: 8 },   // 정면 승부 기본 성향 (로지스틱 입력)
        importance: { dragon: 0, baron: 0.3, elder: 0.6 }, soulPoint: 0.9, stack: 0.3,
        advScale: 0.8,                // 유불리 점수 반영 배율
        w: { goldPerK: 0.25, level: 0.35, alive: 0.7, ult: 0.12, flash: 0.08, comp: 0.15, vision: 0.12 },
        tradeBelow: -0.4,             // 이보다 불리하면 교환·포기 쪽으로
        tradeShare: 0.7, contestShare: 0.6,
        tiltMental: 55, tiltEngage: 7.8, tiltChance: 0.18,   // 멘탈이 낮거나 공격적인 팀이 무리하게 싸울 확률
        scoreBase: 0.6, scoreSpan: 1.0, enterScore: 0.6, exitScore: 0.4, fightBonus: 0.15,
        holdSec: 20,                  // 오브젝트 계획 최소 유지 시간
        maxRetreats: 2,               // 한 번 등장 동안 같은 오브젝트 앞 후퇴 최대 횟수
        reenterSec: 30,               // 오브젝트 계획에서 빠진 뒤 같은 오브젝트로 다시 들어가기까지
        groupR: 0.12, groupDist: 0.22, groupUntilProg: 0.6,   // 장로·바론 견제: 모임 지점(둥지에서 0.22) 0.12 안에 4명 모일 때까지 대기 (처치 진행 60% 전까지만)
        contestKeepR: 0.3, defendKeepR: 0.28, defendMinSec: 12,   // 견제·수비 계획 유지 반경(들어올 때보다 넓게)·최소 시간
      },
      kill: {
        pos: { ADC: 0.68, MID: 0.59, JGL: 0.65, TOP: 0.66, SUP: 0.18 },
        dmgSup: 0.4,             // 딜 서폿(마법사·원딜·암살자형 서폿)은 서폿 중 높게
        dmgExp: 0.5,              // 피해 기여 반영 지수 (1 = 기여에 비례)
        cls: { apAssassin: 1.3, lethality: 1.25, mageBurst: 1.15, adcCrit: 1.1, adcLethal: 1.15, adcOnhit: 1.05, ezreal: 1.05, smolder: 1.05, yasuo: 1.15, gpCrit: 1.05,
               skirm: 1.1, mageControl: 1.0, mageBattle: 1.0, apFighter: 1.0, bruiser: 0.9, tank: 0.6, apTank: 0.65, tankSup: 0.55, enchant: 0.5 },
      },
      buffDps: { baron: 0, elder: 0.45, soul: 0.10, dragon: 0.025 }, // 피해 배율 가산 (바론 버프는 교전 피해를 올리지 않음)
      // 구조물
      towerRange: 0.05,
      towerDps: 0.035,         // 미니언 없이 포탑 아래 들어간 챔피언이 초당 잃는 체력
      champStructDps: 0.0085,  // 챔피언 1명 초당 구조물 피해 (구조물 체력 1)
      lateStructFrom: 1800, lateStructPerMin: 0.14,   // 30분 이후 1분마다 챔피언 구조물 피해 +14%
      veryLateFrom: 2700, veryLatePerMin: 0.25,       // 45분 이후 1분마다 +25% 추가 (끝없는 장기전 방지)
      minionStructDps: 0.0018, // 미니언 웨이브 초당 구조물 피해
      superMinionMult: 3,
      structHp: { tower: [1, 1.25, 1.35], inhib: 1.0, nexusTower: 1.1, nexus: 1.4 },
      fortifyUntil: 300,       // 이 시간 전에는 포탑 피해 -70%
      plateUntil: 720,         // 이 시간 전에는 외곽 포탑 피해 -35% (포탑 방패)
      grubsStructBonus: 0.06,  // 유충 1마리당 구조물 피해 +6%
      baronStructBonus: 0.04,  // 바론 버프 중 챔피언의 구조물 피해 +4%
      baronMinionMult: 1.1,    // 바론 버프 선수 근처 미니언의 구조물 피해 배율
      baronFarmMult: 1.08, baronDenyMult: 1.0,    // 바론 버프 중 강화 미니언: 버프 팀 파밍 +8%, 상대 파밍 그대로
      recallChannelBaron: 4,   // 바론 버프 중 귀환 채널링(초)
      closeLead: 2500,         // 기지가 열렸을 때 이만큼 앞서면 인원이 같아도 넥서스를 치러 간다
      reopenAt: 2400,          // 40분 이후: 앞선 팀은 되살아난 억제기도 다시 민다
      nexusMinAttackers: 3,    // 넥서스 공격 최소 인원 (상대 기지 안)
      // 웨이브
      wave: { every: 30, perWave: 6, trade: 0.05, towerKill: 0.4, max: 30 },   // 웨이브 크기: 30초마다 6마리, 초당 교환 비율, 포탑이 초당 줄이는 수
      wavePush: 0.012,         // 라인 앞 챔피언 전력 1당 웨이브 이동 (s/틱)
      waveMaxStep: 0.03,
      waveRelax: 0.006,        // 아무도 없을 때 가운데로 돌아가는 속도
      // 오브젝트 처치 시간 [최소, 최대] 초 (인원·골드가 많을수록 최소 쪽)
      objTime: { grubs: [30, 45], herald: [35, 50], dragon: [25, 40], baron: [40, 70], elder: [30, 45], atakhan: [35, 55] },
      baronEarlyMult: 1.3,     // 25분 이전 바론 처치 시간 배율
      baronFewMult: 1.2,       // 4명 미만 바론 처치 시간 배율
      setupLead: 60,           // 오브젝트 등장 이 시간 전부터 시야 장악
      objDrain: { baron: 0.015 }, objDrainFloor: 0.4,   // 오브젝트 치는 동안 초당 체력 감소 (하한)
      stealBase: 0.3,  stealPerMech: 0.004,
      heraldSpeed: 0.022, heraldStructDmg: 0.65, heraldHp: 1, heraldHoldSec: 240,
      // 장면·검사
      sceneRadius: 0.09,       // 장면 참여자 범위
      eventRadius: 0.17,       // 이벤트 참여자가 있어야 하는 거리
      historyTicks: 7,         // 버그 신고용 최근 상태 보관 (7틱 = 35초)
    },
    // 검사기 목표 범위
    validate: {
      earlyMidStackMax: 0.10,  // 0~14분 5명이 미드에 함께 있는 시간 비율 상한
      sideLaneMin: 0.35,       // 14분 이후 사이드 라인에 1명 이상 있는 시간 비율 하한
      durationMin: [27, 35],   // 평균 경기 시간(분)
      killsAvg: [18, 32],
      tfDeaths: { '0-1': [0.04, 0.18], '2-4': [0.33, 0.57], '5-7': [0.20, 0.40], ace: [0.08, 0.24] },
      killShare: { ADC: [0.27, 0.32], MID: [0.22, 0.27], JGL: [0.17, 0.22], TOP: [0.14, 0.19], SUP: [0.03, 0.08] },  // 팀 킬 중 포지션 비율
      supAssistRankMax: 2,     // 서폿 평균 어시스트가 팀 안에서 이 순위 안
      objCombosMin: 40,        // 바론·드래곤·장로 생성 장면 "상황+장소+인원" 조합 종류 하한
      objComboMaxShare: 0.10,  // 한 조합이 전체 생성 장면에서 차지하는 비율 상한
      recentTitleGames: 10,    // 최근 몇 경기 안에서 같은 장면 제목 금지
      objFightRate: { dragon: [0.35, 0.50], baron: [0.40, 0.55], elder: [0.70, 0.85] },  // 오브젝트 등장 중 한타로 이어지는 비율
      baronSwing: [1500, 3000],  // 바론 처치~버프 종료 동안 늘어나는 골드 격차 평균
      baronSwingP90: 4000,       // 그 상위 10% 하한
      baronWinRate: [0.70, 0.80],// 첫 바론 처치 팀 승률
      // 이동 자연스러움: 방향 전환 = 최고 속도의 turnMinFrac 이상 움직인 초끼리 reverseDeg 이상 꺾임, turnWindow초 안에 turnMax번이면 위반
      move: { turnMinFrac: 0.25, reverseDeg: 150, turnWindow: 5, turnMax: 3, laneWaveDist: [0.01, 0.06] },   // 라인전 라이너 ↔ 자기 웨이브 평균 거리 목표
    },
    objectives: {
      dragonSpawn: 300, dragonRespawn: 300,
      grubsSpawn: 480, grubsDespawn: 885,
      heraldSpawn: 900, heraldDespawn: 1185,
      baronSpawn: 1200, baronRespawn: 360, baronBuff: 180,
      elderRespawn: 360, elderBuff: 150,
      soulAt: 4,
      atakhanEnabled: false,   // 패치마다 바뀌는 오브젝트: 켜고 끌 수 있음
      atakhanSpawn: 1200,
      inhibRespawn: 300,
    },
    dragonTypes: ['화염', '대지', '바다', '바람', '화학공학', '마법공학'],
    dragonIds: { '화염': 'infernal', '대지': 'mountain', '바다': 'ocean', '바람': 'cloud', '화학공학': 'chemtech', '마법공학': 'hextech' },
  },

  // ---------------- 선택 장면 ----------------
  scene: {
    obj: {   // 바론·드래곤·장로 생성 장면
      radius: 0.3,      // 둥지 반경 (인원 계산·장면 참여자)
      chance: 0.65,     // 상황이 맞을 때 생성 장면을 쓸 확률 (나머지는 다른 장면)
      visionOnlyChance: 0.25,  // '등장 전 시야 싸움'만 성립할 때 생성 장면을 쓸 확률
      sitWeight: { theyTake: 3, weTake: 3, pickedEnemy: 3, pickedAlly: 3, standoff: 2.5, lateDouble: 2.5, buffSiege: 2, spawnVision: 0.8, sideOut: 0.6 },
    },
    // 교전 장면 뒤 실제로 깎이는 체력(비율). 결과 재생이 이 값을 그대로 보여 준다. floor 아래로는 내려가지 않는다
    wound: { me: { crit: 0.08, succ: 0.18, fail: 0.28, fumble: 0.34 }, foe: { crit: 0.34, succ: 0.22, fail: 0.06, fumble: 0 }, floor: 0.1 },
    perGameMin: 5, perGameMax: 8,
    rivalExtra: 2,             // 괴물 신인 라이벌이 출전하는 경기는 장면이 이만큼 더 나온다
    firstAt: 150,              // 2:30 이후부터
    timeLimitSec: 15,
    autoContinueSec: 4,
    bigEventShowSec: 2,
    clampMin: 5, clampMax: 95,
    statPer10: 1,              // 능력치 가중치 × (능력치-60)/10 × statPer10
    masteryPer10: 1.2,
    condPer10: 1.5,
    mentalPer10: 1.0,
    fatiguePer10: 1.5,
    goldPerK: 0.9, goldCap: 9,
    perMan: 6,
    noUlt: -12, noFlash: -9,
    exactDecision: 82,         // 판단력이 이 이상이면 정확한 확률 표시
    rangePerPoint: 0.55,       // 판단력 1 부족할 때마다 범위 폭 +0.55%p
    critShare: { low: 0.10, mid: 0.20, high: 0.35 },
    fumbleShare: { low: 0.10, mid: 0.25, high: 0.40 },
    ratingDelta: { crit: 0.9, success: 0.45, fail: -0.35, fumble: -0.8 },
    riskMult: { low: 0.7, mid: 1.0, high: 1.35 },
  },

  // ---------------- 평점 ----------------
  rating: {
    base: 6.45, win: 0.6, lose: -0.5,
    roleBase: { TOP: 0.12, JGL: 0.0, MID: -0.08, ADC: -0.12, SUP: 0.55 },
    kill: 0.22, death: -0.32, assist: 0.07,
    kpWeight: 1.4, kpAvg: 0.6,
    dmgWeight: 4.5,
    roleDmgAvg: { TOP: 0.21, JGL: 0.15, MID: 0.26, ADC: 0.28, SUP: 0.10 },
    visionWeight: 0.012, visionAvg: { TOP: 25, JGL: 40, MID: 30, ADC: 30, SUP: 80 },
    supportAssistBonus: 0.035,
    choiceWeight: 0.55,        // 선택 장면 누적 점수가 평점에 반영되는 비율
  },

  // ---------------- 선수 ----------------
  ovrWeights: {
    TOP: { laning: .22, teamfight: .18, mechanics: .2, decision: .14, vision: .06, mental: .08, pool: .06, stamina: .06 },
    JGL: { laning: .08, teamfight: .18, mechanics: .17, decision: .24, vision: .15, mental: .08, pool: .05, stamina: .05 },
    MID: { laning: .2, teamfight: .19, mechanics: .21, decision: .16, vision: .06, mental: .07, pool: .06, stamina: .05 },
    ADC: { laning: .19, teamfight: .23, mechanics: .23, decision: .13, vision: .04, mental: .08, pool: .05, stamina: .05 },
    SUP: { laning: .14, teamfight: .19, mechanics: .1, decision: .2, vision: .2, mental: .08, pool: .05, stamina: .04 },
  },
  tierOvr: { S: 83, A: 79.5, B: 77, C: 76, D: 71 }, // 1군 평균 OVR (팀 티어별)
  // 2군(LCK CL) OVR 분포: 평균 63, 범위 55~74. 팀마다 에이스 몇 명은 72~74 (1군 바로 아래). 티어가 높은 팀 2군이 조금 강함
  academy: { mean: 63, sd: 3, range: [55, 74], aceFrom: 72, slots: 50, tierShift: { S: 1, A: 0.5, B: 0, C: -1, D: -1.5 }, aces: { n: [4, 6], r: [72, 74] } },   // mean = 에이스 포함 전체 평균
  rookieMainOffset: -2,                               // 1군으로 바로 뽑는 신인 = 팀 평균 - 2
  regionOffset: { LCK: 0, LPL: 1.5, LEC: -2, LCS: -4, CBLOL: -6, LCP: -4 }, // 지역별 전력 보정 (국제대회 밸런스)
  tierThresholds: { S: 82, A: 78, B: 74, C: 70 },     // 시즌마다 1군 평균 OVR로 팀 티어 재계산
  // 능력치 범위 (모든 선수 공통) · 포지션 특성 (생성 때 조금 더함)
  statRange: [30, 99],
  posStatLean: { SUP: { vision: 5 }, JGL: { decision: 3 }, ADC: { mechanics: 3 } },
  // 내 선수 시작 OVR (난이도). 보통 = 2군 평균 근처. jitter: ±흔들림, spread: 능력치끼리 흩어진 정도
  // 플레이스타일 강점 때문에 오르는 OVR의 styleAllow(최대 styleAllowMax)만큼은 OVR로 인정 — 나머지 능력치가 2군 평균보다 크게 낮아지지 않게
  userStart: { ovr: { easy: 70, normal: 62, hard: 57 }, jitter: 0.6, spread: 1.5, styleAllow: 0.3, styleAllowMax: 0.8 },
  difficultyNames: { easy: '쉬움', normal: '보통', hard: '어려움' },
  // 옛 기준 (세이브 보정용 기록): 예전에는 내 선수만 목표 55로 만들고, 맞춘 뒤 플레이스타일 가감을 35~80 안에서 더했다
  legacyStats: { userStartAvg: 55, clamp: [35, 80], playstyles: {
    '라인전 괴물': { laning: 8, mechanics: 4, teamfight: -3, decision: -2 },
    '한타 장인': { teamfight: 8, mechanics: 2, laning: -3 },
    '운영형': { decision: 7, vision: 5, mechanics: -4, laning: -2 },
    '캐리형': { mechanics: 7, laning: 3, mental: -3, vision: -3 },
    '헌신형': { vision: 6, teamfight: 3, decision: 3, mechanics: -4, laning: -3 },
  } },
  // ---------------- 슈퍼스타 ----------------
  stars: {
    // 잠재력 등급 = 도달 가능한 최대 OVR
    potGrade: { S: [95, 99], A: [88, 94], B: [80, 87], C: [72, 79] },
    rookieOdds: { S: 0.04, A: 0.15, B: 0.41, C: 0.4 },     // 새 유망주 등급 확률
    rookieBoost: { S: 5, A: 2, B: 0, C: -1 },             // 등급별 데뷔 능력치 보정
    // LCK 1군 50명 OVR 분포 (게임 시작)
    lck: { n90: [4, 6], n85: [8, 12], nLow: [3, 6], r90: [90, 94], r85: [85, 89], rMid: [75, 84], rLow: [68, 74], maxPerTeam: 2, benchGap: [2, 5] },   // benchGap: 같은 포지션 경쟁 선수는 주전보다 이만큼 낮게
    tierW: { S: 5, A: 2, B: 1, C: 0.5, D: 0.3 },          // 90+ 배정 가중치 (팀 티어)
    overseas: { n: [3, 5], r: [90, 94], lecChance: 0.3 },  // 해외 슈퍼스타 (LPL 중심)
    spikeChance: 0.5, spike: [6, 12], spikeMax: 99,       // 한 가지 압도형: 핵심 능력치 1~2개가 튐
    starOvr: 90,                                           // 슈퍼스타 기준
    // 캐리 보정: 슈퍼스타가 솔로킬·한타·스틸의 주인공이 될 확률
    carry: { kill: 1.35, steal: 0.06, perOvr: 0.1 },
    topFrom: 87, topGrowth: 0.5,   // OVR 87 이상은 성장 속도 50%
    starAge: [21, 28], aceAge: [20, 27],   // 게임 시작 때 90+ / 85~89 선수 나이
    growK: 0.27,            // AI 성장: (잠재력 - OVR) × growK × 나이 보정 / 시즌
  },
  // 플레이스타일 = 강점 능력치 1~2개를 시작 OVR 기준보다 +5~10 (나머지는 OVR에 맞춰 고르게)
  playstyles: {
    '라인전 괴물': { laning: 9, mechanics: 6 },
    '한타 장인': { teamfight: 9, decision: 6 },
    '운영형': { decision: 9, vision: 6 },
    '캐리형': { mechanics: 9, laning: 6 },
    '헌신형': { vision: 9, teamfight: 6 },
  },

  // ---------------- 성장 ----------------
  growth: {
    baseGain: { train: 0.24, scrim: 0.10, replay: 0.19, solo: 0.08, match: 0.16 },
    ageFactor: { 17: 1.3, 18: 1.25, 19: 1.15, 20: 1.05, 21: 1.0, 22: 0.92, 23: 0.82, 24: 0.72, 25: 0.6, 26: 0.45, 27: 0.3, 28: 0.15 },
    declineStartAge: 26, declinePerYear: [0.6, 1.6, 2.6, 3.6, 4.6], // 26세부터 매년 하락폭
    masteryGain: { practice: 3.2, solo: 1.6, match: 2.2, scrim: 0.8 },
    potentialRange: [68, 99],
    growthRange: [0.75, 1.35],
    varianceRange: [1, 10],
    legacy: false,   // true 이면 예전 공식(나이 배율 하나·능력치 세 개만 하락) — tools/sim-career.mjs --curve --legacy 비교용
  },

  // ---------------- 에이징 커브·폼·메타 적응 (js/engine/aging.js) ----------------
  // docs/LONGTERM.md. 성장 배율/하락은 [나이, 값] 매듭의 선형 보간. 새 성장 공식은 growth.legacy = true 로 예전 공식을 쓸 수 있다 (비교용)
  aging: {
    physical: ['mechanics', 'stamina'],
    // 성장 배율 (훈련·경기·AI 연간 성장 공통)
    growth: {
      mechanics: [[17, 1.25], [20, 1.1], [24, 0.9], [25, 0.4], [27, 0.1], [29, 0]],      // 피지컬 20~24세가 가장 잘 오름
      stamina:   [[17, 1.25], [20, 1.1], [24, 0.9], [25, 0.4], [27, 0.1], [29, 0]],
      laning:    [[17, 1.25], [20, 1.1], [22, 1.0], [25, 0.55], [27, 0.15], [29, 0]],      // 22~25세 정점
      teamfight: [[17, 1.2], [21, 1.05], [23, 1.0], [26, 0.6], [28, 0.15], [30, 0]],       // 23~26세 정점
      decision:  [[17, 1.2], [22, 1.0], [26, 0.6], [28, 0.35], [30, 0.12], [32, 0]],        // 28세까지 계속
      vision:    [[17, 1.2], [22, 1.0], [26, 0.6], [28, 0.35], [30, 0.12], [32, 0]],
      mental:    [[17, 0.7], [22, 0.8], [28, 0.6], [34, 0.3]],                              // 훈련 효과는 낮고 경험(출전)으로 오름
      pool:      [[17, 1.2], [24, 0.9], [27, 0.5], [30, 0.1]],
    },
    // 해마다 자연 하락 평균 (실제 하락 = 평균 × 0.5~1.5)
    decline: {
      mechanics: [[25, 0], [26, 2], [28, 2.2], [29, 3], [34, 3]],                         // 26세부터 -1~-3, 29세 이후 -2~-4
      stamina:   [[25, 0], [26, 2], [28, 2.2], [29, 3], [34, 3]],
      laning:    [[26, 0], [27, 1.5], [29, 1.5], [30, 2.2], [34, 2.5]],                     // 27세부터 완만
      teamfight: [[27, 0], [28, 1.5], [30, 1.6], [31, 2], [34, 2.2]],
      decision:  [[30, 0], [31, 1.6], [33, 2.2], [34, 2.6]],                                // 31세 이후에야
      vision:    [[30, 0], [31, 1.6], [33, 2.2], [34, 2.6]],
      mental:    [[33, 0], [34, 0.3]],                                                      // 나이로는 거의 안 떨어짐
      pool:      [[30, 0], [31, 1.0], [33, 1.5]],
    },
    declineRange: [0.67, 1.33],
    // 상한(잠재력) 근처 훈련 효과: 남은 폭이 이 값 이하면 배율
    ceiling: [[2, 0.10], [5, 0.25], [10, 0.50]],
    capSlack: 3,                  // 능력치 상한 = 잠재력 + 이 값
    legacyHalf: 0.5,              // 기존 세이브: 첫 시즌 하락 폭 배율
    mentalPerSet: 0.025, mentalBig: 3,   // 멘탈: 출전 세트마다 경험치, 큰 경기(결승·국제대회) 배율
    mentalCapAge: 40,
    // 메타 적응: 안 쓴 챔피언 숙련도 하락
    recovery: { from: 28, perYear: 0.8, max: 5 },   // 베테랑은 회복이 느리다: 28세부터 밤 회복량 -0.8/년 (최대 -5)
    masteryIdleDays: 30, masteryDecay: 2, masteryFloor: 50,
  },
  // 폼(-10~+10): 최근 평점·훈련 성실도·피로의 목표값을 매일 조금씩 따라간다
  form: {
    range: 10, pull: 0.15, noise: 0.3,
    ratingRef: 6.5, ratingK: 2.5, ratingN: 5,
    activeDays: 7, activeRef: 2, activeK: 0.8, activeMin: -2, activeMax: 3,
    fatigueFrom: 50, fatigueK: 0.08, restBonus: 0.5, restUnder: 30,
  },
  // 리더십 (0~100, 종합 OVR에는 안 들어감): 출전 세트·우승·나이
  leadership: { base: 10, perSet: 0.02, setCap: 30, perTrophy: 3, trophyCap: 25, ageFrom: 22, perAge: 1.5, ageCap: 20, teamMental: 0.06, teamChem: 0.02, perMentor: 0.2, mentorCap: 10 },

  // ---------------- 장기 목표·베테랑 콘텐츠 (docs/LONGTERM.md) ----------------
  longterm: {
    retiredKeep: 80,                       // 은퇴한 AI 선수 통산 기록 보관 수 (기록실 순위 비교용)
    boardSize: 10,                         // 기록실 통산 순위 표시 수
    // 통산 기록 시작값(월드 생성·옛 세이브): 나이·종합으로 만든 대략의 커리어 (세트당 킬·어시스트)
    seed: { gamesPerYear: 80, kPerGame: { TOP: 2.6, JGL: 2.3, MID: 3.3, ADC: 3.9, SUP: 1.0 }, aPerGame: { TOP: 4.2, JGL: 6.5, MID: 5.0, ADC: 4.6, SUP: 8.6 }, pogPerGame: 0.05, titleRate: 0.012 },
    // 명예의 전당 점수와 등급
    hof: {
      title: { worlds: 300, msi: 150, fs: 100, lckpo: 120, lckCup: 40, other: 30 },
      award: { mvp: 80, finalsMvp: 100, allLck1: 40, allLck2: 25, allLck3: 15, rookie: 30, other: 8 },
      rank: { top1: 120, top3: 80, top10: 40 },      // 통산 순위 부문별 (킬·어시스트·POG·경기·우승)
      achievement: { bronze: 5, silver: 12, gold: 25, platinum: 50 },
      peakOvr: 2, years: 3,                           // 최고 종합 ×, 활동 연수 ×
      grades: [['브론즈', 0], ['실버', 500], ['골드', 1000], ['플래티넘', 1800], ['다이아', 2800], ['레전드', 4200]],
    },
    skinHue: '#f3c23c',                               // 우승 스킨 금색
    // 괴물 신인: 매 시즌 잠재력 S급 1~2명, 같은 포지션이면 라이벌
    rookies: { n: [1, 2], sameTeamChance: 0.5, samePosChance: 0.6, rivalSceneBoost: 1.6, rivalPostBoost: 3 },
    // 후배 멘토링 (26세 이상 활동)
    mentor: { minAge: 26, growthBase: 0.5, sessionFatigue: 4, mentorMental: 1, leaderXp: 1.0, stardom: 80, megaStar: 88 },
    // 포지션 전향 제안 (27세 이상 FA)
    posChange: { minAge: 27, chance: 0.5, map: { MID: ['SUP', 'JGL'], ADC: ['SUP', 'MID'], TOP: ['JGL', 'SUP'], JGL: ['SUP', 'TOP'], SUP: ['MID', 'JGL'] }, keep: ['decision', 'vision', 'teamfight', 'mental', 'pool', 'stamina'], lose: 6, newPool: 42 },
    // sim-career --curve 의 우승 통계 모델 (리그 전체를 돌리지 않으므로 근사): 팀 전력 잠재값 → 대회별 우승 확률
    sim: { teamTierByOvr: [[88, 'S'], [82, 'A'], [76, 'B'], [0, 'C']], tierBase: { S: 0.10, A: 0.058, B: 0.025, C: 0.009 }, yearSd: 0.95, comps: { lckCup: 1, lckpo: 1, fsGivenCup: 0.55, msiGivenQual: 0.30, worldsGivenQual: 0.30 }, qualMsi: 0.55, qualWorlds: 0.75, ovrSlope: 0.12 },
  },

  // ---------------- 이적시장 (js/engine/market.js, docs/MARKET.md) ----------------
  // 월즈 종료 다음 날부터 12월 말(fa.endDate)까지 날짜별로 진행. 대형 FA는 초반~중반, 남은 선수 정리는 마지막 주
  market: {
    bigOvr: 85,                                   // 대형 FA·속보 기준 OVR
    // 연봉 등급: 그 시점 1군 연봉 분포의 백분위 (내 계약만 정확한 금액)
    salaryGrades: [['일반 계약', 0], ['준수한 계약', 0.5], ['대형 계약', 0.8], ['역대급 계약', 0.95]],
    feeGrades: [['이적료 발생', 0], ['대형 이적료', 82], ['역대급 이적료', 88]],
    renew: { base: 0.62, perOvr: 0.012, oldAge: 29, oldPenalty: 0.12, min: 0.25, max: 0.95 },   // AI 재계약 확률
    renewSpread: [1, 0.7],                         // 재계약 발표 날짜: 시장 시작~70% 지점까지 퍼뜨림
    faEnterSpread: 0.3,                            // FA 선언은 시장 초반 30% 안에 퍼뜨림 (대형 FA는 첫 3일)
    // 하루 FA 영입 확률: 대형 FA는 55% 지점까지 높고, 일반은 서서히 늘며 마지막 주에는 정리
    hazard: { big: [0.22, 0.05], bigUntil: 0.55, normal: [0.12, 0.07], lastWeek: 0.35 },
    maxSignPerDay: 4,
    upgradeMargin: 1,                              // 주전보다 이만큼 높아야 영입(교체)
    upgradesLck: 3,                                // LCK 팀이 한 시장에서 할 수 있는 주전 교체(업그레이드) 영입 수
    trade: { perDay: 0.4, from: 0.1, to: 0.8, max: 10, margin: 2.5 },
    release: { perDay: 0.03 },
    rumor: { perDay: 0.25, minOvr: 72 },           // 가상 선수 이적설 (내 선수·가상 선수만)
    langRegionBonus: { same: 30, other: 0 },       // 같은 리그 팀 선호 점수
    news: { minOvr: 80 },                          // 뉴스로 내는 최소 OVR (LCK 관련·내 소식·대형은 항상)
    tickerKeep: 2,                                 // 속보 띠 배너: 최근 며칠 안의 소식
    eventsKeep: 400,                               // 시즌당 저장할 이적 소식 상한
  },

  // ---------------- 일상 ----------------
  daily: {
    // 하루 1개 활동: 효과(성장·숙련도·피로·멘탈·케미·팬·수입) = 예전 한 칸 × 이 배율
    // (처음 2.5 → 경기일에 활동이 없어 하루 활동량이 예전보다 적어서 tools/sim-career.mjs 비교로 3.0에 맞춤)
    ACTIVITY_DAY_MULTIPLIER: 3.0,
    streakFrom: 3, streakStep: 0.15, streakMin: 0.55,   // 같은 훈련 3일째부터 -15%씩, 최소 55%
    recoveryDay: { fatigue: 8, mental: 2, restMult: 1.3 }, // 경기 다음 날: 피로 -8, 멘탈 +2, 휴식 효과 ×1.3
    fatigueWarn: 70,                                       // 활동 선택 화면 경고 기준 (훈련 효과 감소·부상 위험)
    fatigue: { scrim: 8, train: 7, practice: 5, solo: 6, replay: 3, rest: -18, stream: 7, bond: 1, mentor: 4, match: 14 },
    // 활동 효과 보정(예전 3칸 vs 하루 1개 ±10%) 비교는 피로 모델과 분리해 예전 피로 기준으로 돌린다 — tools/sim-career.mjs (--advisor 없이)
    // 피로·컨디션이 실제로 영향을 주게 바꾼 뒤(nightRecovery·match.userPerf)에는 스크림 많은 시험 루틴이 부상·낮은 컨디션으로 비교가 틀어진다
    legacyFatigue: { nightRecovery: 18, userPerf: { condition: 0.06, conditionRef: 70, fatigue: 0.05, fatigueFrom: 40, mental: 0.03 } },
    nightRecovery: 14,         // 하룻밤 피로 회복 (처음 18 — 어떤 루틴으로도 피로가 쌓이지 않아 부상·피로 경고가 의미 없었다. tools/sim-career.mjs --advisor 로 맞춤)
    mental: { rest: 3, stream: 1, bond: 2, solo: 0, scrim: 0 },
    streamFans: [300, 1500], streamMoney: [300000, 1500000], streamControversy: 0.04,
    bondChem: [3, 7],
    soloWinBase: 0.55, soloLpWin: [18, 24], soloLpLoss: [15, 21],
  },
  // ---------------- 추천 루틴 (js/routine-advisor.js) ----------------
  // 7일 앞으로 실제 공식(daily.js)의 기댓값을 계산해 가장 점수가 높은 배치를 고른다.
  //  점수 = 약점 능력치 성장·숙련도·멘탈·감독 신뢰·스크림 점수 − 부상 확률 + 경기 당일 컨디션 − 피로 (플랜마다 가중치가 다름)
  advisor: {
    beam: 40,                           // 탐색 폭 (7일 × 활동 후보)
    restAbove: 70,                      // 이 피로를 넘을 것 같으면 그날은 휴식 (플랜마다 따로 지정 가능)
    metaTiers: ['OP', '1'],             // 챔피언 연습 후보: 이번 패치 이 티어 이상
    metaMastery: 60,                    // 숙련도가 이보다 낮은 메타 챔피언만
    chemLow: 40,                        // 케미가 이보다 낮은 팀원이 있으면 팀원과 시간 주 1회
    moneyLow: 3000000,                  // 자금이 이보다 적거나
    fansTarget: { academy: 2000, main: 15000 },   // 팬 수가 목표보다 적으면 개인 방송 주 1회
    matchGames: 2.4,                    // 경기 하루에 치르는 세트 수 평균 (Bo3) — 경기 경험 성장·감독 신뢰는 세트마다 적용
    defaultRating: 6.8,                 // 경기 기록이 아직 없을 때 예상 평점 (시뮬레이션에서 내 선수 평균 평점이 6.9~7.3)
    matchFatigueFrac: 0.8,              // 경기 하루 피로 = daily.fatigue.match × 이 값 (세트 수 평균)
    weakLow: 0.3,                       // 약점 2개 밖 능력치 훈련의 가치 비중
    maxPractice: 1,                     // 챔피언 연습은 주 1회까지
    epoch: '2026-01-05',                // 주 단위 격주 계산의 기준 월요일
    impPow: 1,                          // 능력치 가치에 포지션 중요도(OVR 가중치)를 반영하는 정도 (0이면 무시)
    gainSat: 2.0,                       // 한 능력치 경험치는 이만큼 쌓일수록 가치가 줄어듦 (약점 2개를 번갈아 훈련)
    plans: {
      // preRestAbove: 경기 전날 피로가 이보다 높을 때만 휴식 (−1 = 항상 휴식만, 101 = 휴식 없이 가벼운 리플레이)
      // comfort: 이 피로까지는 쌓여도 감점 없음 / fat: 그 위로 하루 피로 1당 감점 / short: 경기 날 피로가 fatigueTarget을 넘은 만큼 감점
      // gauge: 감독 신뢰·스크림 점수(콜업 게이지·주전 점수) 가치 (가중치는 lineup.w를 따름) / injury: 부상 확률 1.0당 감점
      balance: {
        name: '균형형', icon: '⚖', desc: '성장과 컨디션을 같이 챙김', restAbove: 70, fatigueTarget: 45, comfort: 35, preRestAbove: 35,
        w: { growth: 1.0, mastery: 0.04, mental: 0.04, gauge: 1.2, injury: 8, matchCond: 0.05, short: 0.05, endFatigue: 0.03, fat: 0.04 },
      },
      growth: {
        name: '성장 집중형', icon: '🔥', desc: '약점 능력치를 최대한 끌어올림 (피로·부상 위험)', restAbove: 90, fatigueTarget: 70, comfort: 70, preRestAbove: 101, softEvery: 2, ignoreTired: true,   // ignoreTired: 피로가 다음 훈련 효율을 깎는 것을 계산에 넣지 않고 훈련량으로 밀어붙임
        w: { growth: 1.8, mastery: 0.05, mental: 0, gauge: 0.5, injury: 1.2, matchCond: 0, short: 0, endFatigue: 0, fat: 0 },
      },
      condition: {
        name: '컨디션 관리형', icon: '🧘', desc: '다음 경기에 최상의 컨디션으로 나가게 함', restAbove: 55, fatigueTarget: 20, comfort: 15, preRestAbove: -1,
        w: { growth: 0.6, mastery: 0.03, mental: 0.08, gauge: 0.8, injury: 12, matchCond: 0.12, short: 0.15, endFatigue: 0.08, fat: 0.12 },
      },
    },
  },
  injury: { threshold: 72, perPoint: 0.004, days: [3, 14], types: ['손목 염증', '허리 통증', '어깨 결림', '목 디스크 증상'] },
  condition: { base: 75, fatigueWeight: 0.45, mentalWeight: 0.2 },

  // ---------------- 주전 결정 ----------------
  lineup: {
    w: { trust: 0.30, rating: 6.0, condition: 0.12, scrim: 0.25, ovr: 0.55 },
    noise: 3,
    callupMargin: 0.7,         // 2군 → 1군 콜업 기준 점수 차 (×10). 보통 난이도 콜업 6~10주 (tools/sim-callup.mjs)
    demoteBenchStreak: 4,      // 연속 벤치 시 강등 검토
    demoteRatingBelow: 6.0,
    reviewEveryDays: 7,
    starterGuarantee: 12,      // 주전 보장 계약 시 주전 점수 보너스
  },

  // ---------------- 패치 ----------------
  patch: {
    everyDays: 14,
    changesMin: 6, changesMax: 11,
    buffPower: [0.8, 2.2], nerfPower: [-2.2, -0.8],
    tierPower: { OP: 4.5, '1': 2.5, '2': 0.8, '3': -0.8, '4': -2.2 },
    tierShare: { OP: 0.06, '1': 0.16, '2': 0.33, '3': 0.30, '4': 0.15 },
    meanReversion: 0.15,
  },

  // ---------------- 상점 (돈 쓸 곳) ----------------
  // 금액은 모두 원. 가격은 tools/sim-career.mjs --shop 으로 "연봉 대비 감당 가능한 수준"을 보면서 맞춘다.
  shop: {
    settleDay: '25',                 // 매달 25일: 월급·광고 수입, 고정 지출(월세·스태프) 정산 (월급 지급일과 같다)
    weeksPerMonth: 4,                // 스태프 주급 → 월 지출
    maxFixedShare: 0.9,              // 새로 시작하는 고정 지출이 월급(월 환산)의 이만큼을 넘으면 계약할 수 없다
    // 주거: unlock = 계약 연봉(원) 이상이어야 열린다 (2군 신인은 숙소만)
    housing: {
      dorm:      { name: '숙소', icon: '🏢', rent: 0,          unlock: 0,     rest: 0,    mentalRegen: 0,     popDaily: 0,     desc: '구단 숙소 (무료)' },
      studio:    { name: '원룸', icon: '🏠', rent: 1500000,    unlock: 1.0e8, rest: 0.10, mentalRegen: 0.004, popDaily: 0,     desc: '조용한 개인 공간' },
      officetel: { name: '오피스텔', icon: '🏙', rent: 4000000, unlock: 3.0e8, rest: 0.20, mentalRegen: 0.012, popDaily: 0,     desc: '컨디션 관리가 쉬운 신축 오피스텔' },
      penthouse: { name: '고급 펜트하우스', icon: '🌇', rent: 15000000, unlock: 9.0e8, rest: 0.30, mentalRegen: 0.02, popDaily: 0.02, desc: '한강 뷰 펜트하우스 · 인기도가 서서히 오른다' },
    },
    // 개인 스태프 (주급). 등급 0 일반 / 1 숙련 / 2 최고급 — 비쌀수록 효과가 크다
    gradeNames: ['일반', '숙련', '최고급'],
    staff: {
      trainer:   { name: '개인 트레이너', icon: '🏋', week: [400000, 1200000, 3200000], fatigueCut: [0.10, 0.20, 0.30], injuryMult: [0.85, 0.70, 0.55], desc: '피로가 덜 쌓이고 부상 확률이 줄어든다' },
      psych:     { name: '심리 상담사', icon: '🧠', week: [400000, 1200000, 3200000], mentalLossCut: [0.20, 0.35, 0.50], regen: [0.008, 0.016, 0.028], formRegen: [0.010, 0.020, 0.035], desc: '멘탈 하락 폭이 줄고 슬럼프에서 빨리 돌아온다' },
      analyst:   { name: '개인 분석가', icon: '📊', week: [500000, 1500000, 3600000], replayBonus: [0.20, 0.35, 0.50], desc: '리플레이 분석 효과가 커지고, 경기 전 상대 정보를 알려 준다' },
      dietitian: { name: '영양사', icon: '🥗', week: [300000, 900000, 2400000], condFloor: [40, 48, 56], desc: '컨디션이 이 아래로는 잘 떨어지지 않는다' },
    },
    // 장비: 단계 0(기본)~4. price[i] = i단계로 올리는 값(원). perf = 단계당 경기력 보너스(OVR 점수). 다 합쳐 최대 약 +1.3
    equip: {
      mouse:    { name: '마우스',   icon: '🖱', price: [0, 300000, 1200000, 4000000, 12000000],  perf: 0.10, tiers: ['기본', '게이밍', '프로', '프로 에디션', '선수 전용'] },
      keyboard: { name: '키보드',   icon: '⌨', price: [0, 400000, 1500000, 5000000, 15000000],  perf: 0.08, tiers: ['기본', '게이밍', '기계식 프로', '커스텀', '선수 전용'] },
      monitor:  { name: '모니터',   icon: '🖥', price: [0, 800000, 3000000, 9000000, 25000000],  perf: 0.08, tiers: ['기본', '144Hz', '240Hz', '360Hz', '선수 전용'] },
      chair:    { name: '의자',     icon: '💺', price: [0, 600000, 2500000, 8000000, 20000000],  perf: 0.06, tiers: ['기본', '게이밍', '인체공학', '프리미엄', '선수 전용'] },
    },
    equipLife: [0, 240, 300, 360, 420],   // 단계별 수명(일). 지나면 낡아서 보너스가 줄어든다
    equipWornFloor: 0.3,                  // 아주 낡았을 때 남는 보너스 비율
    equipRepurchase: 0.8,                 // 같은 단계를 다시 사서 새것으로 바꿀 때 가격 비율
    camp: { name: '해외 부트캠프', icon: '✈', price: 25000000, days: 7, gainMult: 2, desc: '시즌 오프에만 · 일주일 동안 훈련 효과 2배' },
    events: {
      sponsor:  { name: '팬 이벤트 후원', icon: '🎁', price: 8000000,  fans: 1500, pop: 0.4, cooldown: 14, minFans: 0,    desc: '팬 이벤트를 후원해 팬이 늘어난다' },
      meeting:  { name: '팬미팅 개최',   icon: '🎤', price: 30000000, fans: 6000, pop: 1.5, cooldown: 45, minFans: 2000, desc: '단독 팬미팅 · 팬 수와 인기도가 크게 오른다' },
    },
    luxury: {
      outfit: { name: '명품 의류', icon: '👔', price: 4000000,  pop: 0.2 },
      watch:  { name: '시계',     icon: '⌚', price: 15000000, pop: 0.5 },
      car:    { name: '스포츠카', icon: '🚗', price: 60000000, pop: 1.5 },
      postRecent: 3,                      // 최근 이 일수 안에 이만큼 사면 커뮤니티에 "요즘 폼 떨어진 이유" 글이 올라온다
      postDays: 60,
    },
    donate: {
      small:  { name: '소액 기부',   icon: '💝', price: 5000000,   pop: 0.3, trust: 0.5, favor: 0 },
      mid:    { name: '정기 후원',   icon: '🤝', price: 20000000,  pop: 0.8, trust: 1,   favor: 1 },
      big:    { name: '대규모 기부', icon: '🏥', price: 100000000, pop: 2.0, trust: 2,   favor: 1 },
      cooldown: 7,
    },
    // 수입: 광고(인기도가 오르면 제안이 들어온다), 대회 상금 배분, 우승 보너스
    ads: {
      minPop: 15, maxBy: [[15, 1], [30, 2], [50, 3]],          // 인기도 → 동시 광고 수
      monthly: 1500000, popExp: 1.3, popRef: 20,               // 월 광고료 = monthly × (인기도/popRef)^popExp
      months: [3, 6], chance: 0.5,
      brands: ['스포츠 음료 "볼트"', '게이밍 기어 "루프"', '모바일 통신사 "넥스트"', '에너지 드링크 "스파크"', '패션 브랜드 "아웃라인"', '배달 앱 "오더온"'],
    },
    prize: {
      team: { lckCup: 1.2e8, fs: 3.0e8, lck12: 4.0e8, rtm: 1.0e8, msi: 1.5e9, lck34: 4.0e8, lckpo: 6.0e8, worlds: 3.0e9, cl12: 4.0e7, cl34: 4.0e7, clpo: 6.0e7 },   // 우승팀 상금
      rank: [1, 0.5, 0.3, 0.2, 0.12, 0.1, 0.08, 0.06],
      cut: { played: 0.12, bench: 0.04 },                     // 선수 몫
      championBonus: 0.08,                                    // 우승 보너스 = 연봉 × 이 값 (뛴 경우)
    },
    keep: 12,                                                 // 월별 수입·지출 기록 보관 개월
  },

  // ---------------- 연봉/계약 ----------------
  salary: {
    base: 30000000, growth: 1.118, popularityMult: 0.8, minAcademy: 25000000,
    starterMin: 60000000,
    buyoutMult: [1.5, 3.0],
    negotiate: { small: { raise: 0.1, accept: 0.75 }, mid: { raise: 0.2, accept: 0.5 }, big: { raise: 0.35, accept: 0.25 } },
    withdrawOnReject: 0.35,
    transferRequestAccept: 0.35,
    teamBudget: { S: 1.25, A: 1.1, B: 1.0, C: 0.9, D: 0.8 },                       // 팀 티어별 연봉 배율
    regionPay: { LCK: 1, LPL: 1.25, LEC: 0.95, LCS: 1.15, CBLOL: 0.6, LCP: 0.55 }, // 지역별 연봉 배율
  },
  fa: {
    startDate: '11-20', endDate: '12-28',
    offerInterest: 0.55,       // 팀별 제안 확률 기본
    overseasShare: 0.35,
    aiMoveChance: 0.35,        // 계약 만료 AI 선수가 이적할 확률
    retireAge: [26, 32],
    retireBase: 0.08, retirePerYear: 0.12,
  },

  // ---------------- 대회 ----------------
  competitions: {
    lckCup: { start: '01-14', groupBo: 3, playInBo: 3, playoffBo: 5, toFirstStand: 2 },
    firstStand: { start: '03-15', city: '상파울루', bo: 5 },
    lckR12: { start: '04-01', bo: 3 },
    roadToMsi: { start: '06-03', bo: 5, toMsi: 2 },
    msi: { start: '06-24', city: '대전', bo: 5 },
    lckR34: { start: '07-15', bo: 5 },
    lckPlayoffs: { start: '09-16', bo: 5, toWorlds: 4 },   // toWorlds: LCK 월즈 출전 팀 수
    worlds: { start: '10-13', city: '미국', finalCity: '뉴욕', bo: 5 },
    cl12: { start: '01-20', bo: 3 },
    cl34: { start: '06-01', bo: 3 },
    clPlayoffs: { start: '09-14', bo: 5 },
    matchDays: [3, 4, 5, 6, 0],     // 수목금토일
    seriesPerDay: 2,
    // 해외 지역 출전권 [First Stand, MSI, Worlds]
    regionSlots: {
      LPL: { fs: 2, msi: 2, worlds: 4 }, LEC: { fs: 1, msi: 2, worlds: 3 }, LCS: { fs: 1, msi: 2, worlds: 3 },
      CBLOL: { fs: 1, msi: 1, worlds: 1 }, LCP: { fs: 1, msi: 2, worlds: 3 },
    },
    worldsDirect: { LCK: 3, LPL: 3, LEC: 3, LCS: 2, LCP: 2, CBLOL: 1 }, // 스위스 직행. 나머지는 플레이-인 (스위스 16팀)
    msiDirect: { LCK: 1, LPL: 1, LEC: 1, LCP: 1 },                    // + First Stand 우승 지역 2번 시드
    regionNoise: 4.0,          // 해외 대표 선발 시 전력 노이즈
  },

  // ---------------- 랜덤 이벤트 ----------------
  events: { dailyChance: 0.16, cooldownDays: 2 },
  // 이벤트별 가중치는 data/events.js 의 weight 값 × 아래 배율
  eventWeightMult: 1.0,

  // ---------------- 커뮤니티 ----------------
  community: {
    koShare: 0.4,                        // 실제 로스터 선수를 한글 표기(예: 페이커)로 부를 확률
    postsMin: 3, postsMax: 5,            // 시리즈 하나 끝나면 올라오는 글 수
    commentsMin: 4, commentsMax: 8,      // 글 하나의 댓글 수
    repliesMax: 6,                       // 글 하나의 대댓글 최대 수
    fightAnti: 0.38, fightFan: 0.2, fightTeam: 0.3,   // 안티 댓글에 팬이 / 팬 댓글에 안티가 / 다른 팀 팬끼리 대댓글 싸움을 걸 확률
    cooldown: { t: 60, b: 40, c: 150, r: 80 },  // 같은 템플릿을 다시 쓰기까지: 제목 60글, 본문 40글, 댓글 150개, 대댓글 80개
    keepPosts: 40,                       // 게시판에 남기는 글 수
    fixedShare: 0.38,                    // 댓글 중 고정 유저(고닉)가 쓰는 비율
    fanAt: 40, antiAt: -40,              // 호감도가 이 값 이상이면 팬처럼, 이하면 안티처럼 행동
    favorStep: 6,                        // 시리즈 하나·인터뷰 하나로 바뀌는 호감도 최대폭
    favorRate: 0.6,                      // 경기 성적이 호감도에 주는 영향 배율
    favorPull: 0.015,                    // 시리즈마다 원래 호감도로 돌아가려는 비율 (안티는 압도적으로 잘해야 돌아섬)
    favorHyst: 15,                       // 팬·안티에서 벗어나려면 경계선보다 이만큼 더 넘어가야 함
    grudgingChance: 0.25,                // 내가 압도적으로 잘했을 때 안티가 "이번엔 인정함"을 남길 확률
    comebackGold: 3500,                  // 역전승·역전패로 치는 최대 골드 차
    defaultTone: 'spicy',                // 커뮤니티 수위 기본값 (mild 순한맛 / normal 보통 / spicy 매운맛)
  },
  fans: { winBase: 400, ratingMult: 250, pogBonus: 1500, trophyBonus: 20000 },

  // ---------------- 미니게임 (js/minigames/) ----------------
  // 주요 장면에서 선택지를 고르면 그 선택지에 연결된 미니게임이 시작된다. 점수(0~100)가 성공 확률에 더해진다:
  //   최종 확률 = 기본 확률 + (점수 - 50) × pFactor. 이후 대성공/성공/실패/대실패 판정은 기존 그대로.
  minigame: {
    startMs: 500, playMs: 3000, resultMs: 500, introMs: 1000,   // 시작 연출 0.5초 + 플레이 3.0초 + 결과 0.5초 = 4초 (처음 한 번만 안내 +1초). 뒤 연출까지 합쳐 6초 이내
    pFactor: 0.6,
    autoPenalty: 10, autoNoise: 6,            // 자동 모드: 능력치 기대 점수 - 10 (+ 작은 편차)
    diff: { zone: [0.75, 1.5], speed: [1.3, 0.8] },   // 능력치(0~1)가 높을수록 판정 구간 넓고 속도 느림
    expect: [38, 85],                         // 능력치 0 → 기대 점수 38, 능력치 1 → 85
    grades: { perfect: 90, great: 70, good: 40 },
    noRepeat: 2,                              // 같은 미니게임이 이만큼 연속하면 다음엔 다른 것
  },

  // ---------------- 구단 매니저 한서아 (연출·신뢰도) ----------------
  manager: {
    // 옷장: 팀 재킷 가슴 패치(512 이미지 기준 비율, x·y는 패치 중심, w는 폭, null이면 로고 없음). 표정마다 따로 맞춘다.
    // 디버그 모드 옷장의 "패치 위치 맞추기" 도구로 드래그해서 맞춘 뒤 값을 복사해 여기에 붙여 넣는다.
    look: {
      jacketTeams: ['GEN', 'T1', 'HLE', 'DK', 'KT', 'NS', 'BFX', 'BRO', 'DRX', 'DNS'],   // + 'GRAY'(소속 없음·해외)
      logoPx: 12,                                           // 로고를 이만큼 작은 격자로 줄였다가 키워 도트 느낌을 낸다
      // 실제 이미지(512×512)에서 빈 흰 패치를 찾아 맞춘 값: 안쪽 22×21px, 중심 (343, 317.5). 뿌듯(proud)은 엄지를 든 팔이 패치를 가려서 로고를 얹지 않는다(null)
      patch: {
        neutral:   { x: 0.67, y: 0.62, w: 0.044 },
        happy:     { x: 0.67, y: 0.62, w: 0.044 },
        surprised: { x: 0.67, y: 0.62, w: 0.044 },
        worried:   { x: 0.67, y: 0.62, w: 0.044 },
        annoyed:   { x: 0.67, y: 0.62, w: 0.044 },
        proud:     null,
      },
    },
    // 매니저 신뢰도 0~100: 시작값, 올리는 행동마다 증감
    trust: { start: 20, read: 1, advice: 2, ignore: -1, sincere: 2, careless: -1, win: 1, pog: 2, penta: 3, trophy: 4, callup: 2, story: 3 },
    // 단계별 보상 (신뢰도 이상)
    tier: { memo: 30, comfort: 50, negotiate: 70, story: 90 },
    comfortMental: 4,          // 신뢰 50+: 패배 후 위로 대사가 회복시키는 멘탈
    negotiateBonus: 0.12,      // 신뢰 70+: 연봉 협상 수락 확률 보너스
    // 브리핑 상황 판정
    tired: 70, lowMental: 40, lazyDays: 3, lazyFatigue: 35, streakWin: 3, streakLose: 2, lowRating: 5.5, patchDays: 3,
    // 대사 노출: 화면을 막는 연출은 튜토리얼과 큰 이벤트뿐. 나머지는 구석 토스트(3초) + 매니저 탭 메시지함
    toast: { ms: 3000, perDay: 2 },          // 하루 토스트 상한 (넘치는 건 메시지함에만)
    chatPerDay: 3,                           // 매니저 탭 그림을 눌러 듣는 잡담 하루 횟수
    inboxKeep: 200,                          // 메시지함에 남기는 개수
    freqDefault: 'normal',                   // 매니저 말 빈도 many(경기 전 응원까지 토스트) / normal / few(큰 이벤트·튜토리얼만)
    recentKeep: 3,             // 같은 상황에서 최근 몇 개 대사를 다시 안 뽑는지
    storyGapDays: 14,          // 개인 이야기 사이 최소 간격
    // 대사 속도(글자당 ms)와 자동 넘김
    charMs: { slow: 70, normal: 38, fast: 18, instant: 0 },
    auto: { base: 900, perChar: 50 },
    // 연출 시간(ms)·치수
    fx: { maskMs: 250, slideMs: 350, popMs: 200, faceMs: 150, moveMs: 400, orbitMs: 2000, pulseMs: 1500, bobMs: 3000, breathPx: 2, spotPad: 8, spotRadius: 12, mask: 0.6 },
    // 매니저 크기(화면 높이 비율)·잘림·말풍선 여백
    layout: { big: 0.55, small: 0.40, phone: 0.35, crop: 0.12, gap: 12, hit: 0.16, bubbleW: 460, bubbleWPhone: 0.94 },
  },

  ui: {
    msPerGameMinute: 4000,     // 1배속: 게임 1분 = 4초
    images: { concurrency: 6, retryDelays: [1000, 3000, 8000] },   // 이미지 동시 요청 수, 실패 후 다시 시도 간격(ms)
    speeds: [1, 2, 4],
    sceneShrinkMs: 600,
    showBigEvents: true,
    // 경기 미니맵: 궤적 길이(초), 이 거리보다 1초에 멀리 옮겨지면 보간 없이 바로(귀환·순간이동), 미니언 점 하나 = minionPer마리
    minimap: { trailSec: 20, jump: 0.05, minionPer: 2, minionMaxDots: 10, minionGap: 0.006 },
  },
};
