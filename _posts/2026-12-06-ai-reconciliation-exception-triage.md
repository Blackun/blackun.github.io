---
layout: post
title: "[정산 × AI 시리즈 ①] 정산 예외 8%를 AI로 분류하기 — 수수료 차감·시차·분할 정산 원인 분석"
date: 2026-12-06 00:10:00 +0900
category: AI
tags: [정산-AI-시리즈, 정산, AI, Java, SpringBoot]
---

> **📌 정산 × AI 실전 아키텍처 시리즈**
>
> 1. **정산 예외(Exception) 8%를 AI로 분류하기 — 수수료 차감·시차·분할 정산 원인 분석** *(현재 글)*
> 2. 이중 결제·중복 정산 막기 — 의도 기반 멱등성 키와 Append-only 원장 *(예정)*
> 3. AI 분류기 2주 쉐도우 모드 & 감사 로그(Audit Trail) 검증기 *(예정)*

정산 시스템을 운영하다 보면 흔히 부딪히는 벽이 있습니다. "거래 ID·금액·날짜로 맞추는 룰 엔진을 잘 짜 뒀는데, 왜 매일 오후가 다 가도록 수기 대조를 하고 있지?"

대부분의 사고나 야근은 전체의 90%가 아니라, **룰 매칭을 빠져나간 나머지 8~10%의 예외(Exception) 건**에서 나옵니다. PG사 수수료 선차감(Fee Netting), 정산 주기 시차, 수백 건의 결제가 한 번에 묶여 입금되는 분할·합산 정산(1:N), 부분 취소나 환율 차이까지 겹치면 단순 `==` 비교 규칙은 힘을 잃습니다.

그렇다고 AI에게 원장(Ledger)을 직접 맡길 수는 없습니다. 현실적인 해법은 **결정적인 룰로 90% 이상을 먼저 잠그고, 남은 8% 예외의 '원인 분류와 설명'만 AI에게 맡기는 구조**입니다.

---

### 1. 실제 도입 사례와 수치

최근 결제·핀테크 현장에서 이 하이브리드 구조를 적용해 성과를 낸 두 가지 사례가 눈에 띕니다.

**① 동남아 라이선스 결제사 사례 (Tech JDI, 2026-10-23 공개)**
- **규모**: 일 약 12만 건 거래 (4개 PG사, 2개 은행, 내부 원장 대조)
- **구조**: 1단계 표준 스키마 정규화 → 2단계 정확 일치 룰 매칭 → 3단계 ML 유사 후보 매칭 → 4단계 **GenAI 예외 분석기(Amazon Bedrock)**
- **성과**: 자동 매칭률 약 **60% → 92%** 상승, 일일 정산 시간 **약 6시간 → 1시간 미만**으로 단축, 월말 마감 **7영업일 → 3영업일** 단축 (3주 쉐도우 모드 검증 기준 분석가 판단 대비 **99.6%** 일치)
- 출처: [AI Reconciliation on AWS for a Fintech Company (Tech JDI)](https://techjdi.com/case-study/ai-reconciliation-aws-fintech)

**② 독일 프랑크푸르트 PSP 'Traxpay' 사례 (VAUG)**
- **규모**: 월 40만 건 이상 (3개 은행, 4개 PSP, 내부 원장)
- **성과**: 자동 매칭률 **92%**, 수동 검토 시간 **70% 감소**, 월말 마감 **3영업일 → 4시간** 단축, 모든 매칭·예외 판단의 **감사 추적(Audit Trail) 100%** 확보
- 출처: [A Reconciliation Agent That Closes the Books in Hours, Not Days (VAUG)](https://vaug.in/case-studies/reconciliation-agent-frankfurt-payments/)

---

### 2. 핵심 설계: AI는 '분류와 초안'만, 원장 반영은 '사람의 승인'으로

두 사례가 공통으로 지킨 철칙은 하나입니다. **AI가 예외 건을 임의로 상계 처리하거나 원장에 바로 쓰지 않는다**는 점입니다.

1. **룰 엔진 선처리 (Deterministic First)**: 거래 ID, 금액, 날짜가 정확히 일치하는 건은 기존 배치로 비용 0원에 처리합니다.
2. **예외 큐(Exception Queue) 적재**: 불일치 건만 모아 관련 원장·PG 정산 행·취소 이력을 컨텍스트로 묶습니다.
3. **AI 원인 라벨링 + 평문 설명**: LLM이 원인을 분류하고 담당자가 바로 판단할 수 있는 근거 문장과 조정 분개 초안을 만듭니다.
4. **원클릭 승인 & 감사 로그**: 담당자는 대시보드에서 AI가 붙여 둔 설명과 근거를 보고 '승인' 또는 '재분류'만 누릅니다.

---

### 3. Java 25 · Spring Boot 환경에서 예외 분류기 구현하기

#### ① 배치 구조 분리: 집계 배치 '중간'이 아니라 '뒷단 비동기 큐'로

가장 먼저 주의할 점은 **기존 정산집계배치의 Step/Chunk 중간에 LLM API를 동기(Sync) 호출로 끼워 넣지 않는 것**입니다.

- **지연·타임아웃 격리**: 수만 건을 처리하는 집계 배치 중간에 외부 LLM 호출이 들어가면 응답 지연이나 레이트 리밋 한 번에 전체 정산 배치가 멈출 수 있습니다.
- **DB 커넥션·재시도 보호**: 배치 트랜잭션이 외부 API 응답을 기다리느라 커넥션을 오래 물고 있게 되고, 배치 실패 후 재실행(Retry) 시 LLM 중복 호출·과금이 발생합니다.

실무에서는 **집계 배치가 불일치 건을 `exception_queue` 테이블(또는 메시지 큐)에 적재만 하고 정상 종료**한 뒤, **별도 비동기 워커나 후속 잡이 큐에서 꺼내 AI 분류를 수행**하도록 분리합니다. 이렇게 해야 AI 서버에 장애가 나도 정산 집계 본체는 절대 멈추지 않습니다.

#### ② 분류 결과 모델 고정 (Java 25 Record & Enum)

LLM이 자유 텍스트가 아닌 고정 스키마로 답하도록 타입을 먼저 잠급니다.

```java
public enum ExceptionCause {
    FEE_NETTING,        // PG 수수료 선차감
    SETTLEMENT_TIMING,  // 영업일·마감 시차
    SPLIT_BATCH,        // 다건 합산·분할 정산 (1:N)
    PARTIAL_REFUND,     // 부분 취소 누락
    DUPLICATE,          // 중복 반영 의심
    UNKNOWN             // 분류 불가 (수기 확인)
}

public record TriageSuggestion(
    ExceptionCause cause,
    BigDecimal estimatedDifference,
    String reasoning,          // 담당자용 한국어 설명
    double confidence
) {}
```

#### ③ Structured Output 호출 + BigDecimal 검증 가드레일

후속 비동기 워커에서는 **AI가 추론한 금액·원인을 Java 코드가 `BigDecimal`로 한 번 더 검증**하고, 원장에 쓰지 않은 채 `PENDING_APPROVAL` 상태로만 저장합니다.

```java
@Service
public class ReconciliationExceptionTriageService {

    private final ChatClient chatClient;
    private final ExceptionQueueRepository queueRepository;

    public ReconciliationExceptionTriageService(
            ChatClient.Builder chatClientBuilder,
            ExceptionQueueRepository queueRepository) {
        this.chatClient = chatClientBuilder.build();
        this.queueRepository = queueRepository;
    }

    public void triage(UnmatchedTransaction tx) {
        // 1. LLM에게 원인 분류와 근거 초안만 요청 (Structured Output)
        TriageSuggestion suggestion = chatClient.prompt()
            .system("""
                당신은 결제 정산 예외 분석가입니다.
                원장 데이터와 PG 정산 내역의 불일치 원인을 분류하고 근거를 설명하세요.
                숫자를 지어내지 말고 주어진 레코드 안에서만 판단하세요.
                """)
            .user(tx.toPromptContext())
            .call()
            .entity(TriageSuggestion.class);

        // 2. 금액 정합성은 LLM을 믿지 않고 Java BigDecimal로 재검증
        BigDecimal actualDiff = tx.ledgerAmount().subtract(tx.pgSettlementAmount()).abs();
        boolean amountVerified = switch (suggestion.cause()) {
            case FEE_NETTING ->
                actualDiff.compareTo(suggestion.estimatedDifference().abs()) == 0
                && actualDiff.compareTo(tx.maxAllowedFee()) <= 0;
            case SETTLEMENT_TIMING ->
                actualDiff.compareTo(BigDecimal.ZERO) == 0;
            default -> false;
        };

        // 3. 검증 실패 시 UNKNOWN으로 낮추고, 성공해도 '승인 대기'로만 저장 (원장 반영 X)
        ExceptionCause finalCause = amountVerified ? suggestion.cause() : ExceptionCause.UNKNOWN;

        queueRepository.save(ExceptionTicket.pendingApproval(
            tx.transactionId(),
            finalCause,
            actualDiff,
            suggestion.reasoning(),
            amountVerified
        ));
    }
}
```

#### ④ 실무 도입 팁: 2주간 쉐도우 모드(Shadow Mode) 운영
- 처음부터 담당자 화면에 AI 제안을 노출하지 말고, `ExceptionTicket`을 백그라운드 로그로만 쌓아 기존 담당자의 수기 분류 결과와 비교합니다.
- `FEE_NETTING`이나 `SETTLEMENT_TIMING`처럼 일치율이 95% 이상 검증된 유형부터 단계적으로 승인 큐에 올리는 것이 안전합니다.

---

### 마무리

정산 자동화의 완성도는 "AI가 얼마나 똑똑한가"보다 **"어디까지를 룰로 잠그고, 남은 8%를 사람이 가장 빠르게 처리하게 만드느냐"**에서 갈립니다. 매일 아침 6시간씩 엑셀을 뒤지던 일을 '원인별로 분류된 예외 큐 30분 리뷰'로 바꾸는 것, 그게 지금 당장 정산 시스템에 AI를 가장 안전하게 붙이는 방법입니다.
