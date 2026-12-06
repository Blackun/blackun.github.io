---
layout: post
title: "[정산 × AI 시리즈 ②] 이중 결제·중복 정산 막기 — 의도 기반 멱등성 키와 Append-only 원장"
date: 2026-12-07 00:00:00 +0900
category: AI
tags: [정산-AI-시리즈, 정산, AI, Java, SpringBoot]
---

> **📌 정산 × AI 실전 아키텍처 시리즈**
>
> 1. [정산 예외(Exception) 8%를 AI로 분류하기 — 수수료 차감·시차·분할 정산 원인 분석](https://blackun.github.io/2026/12/06/ai-reconciliation-exception-triage/) *(완료)*
> 2. **이중 결제·중복 정산 막기 — 의도 기반 멱등성 키와 Append-only 원장** *(현재 글)*
> 3. 2주 쉐도우 모드와 감사 로그 — AI 정산 보조 시스템 운영 검증 체크리스트 *(예정)*

1편에서는 룰 엔진을 빠져나간 8%의 예외를 AI로 분류하고, 원장 반영은 사람의 승인으로 남겨 두는 구조를 다뤘습니다. 그런데 그 승인 이후가 남아 있습니다. **승인된 조정 분개를 원장에 쓰고, PG·은행으로 실제 지급을 내보내는 순간**입니다.

여기서부터는 사고의 무게가 완전히 달라집니다. 분류를 잘못하면 담당자가 다시 고르면 그만이지만, 지급이 두 번 나가면 돈은 이미 상대 계좌에 있습니다. 환불도, 회수도, 규제 대응도 따라붙습니다. 결제 시스템에서 **잃어버린 결제는 불편이고, 두 번 나간 결제는 사고**입니다. 비대칭입니다.

그래서 이 글은 "한 번만 실행되어야 하는 일을 시스템이 어떻게 보장하는가"에 대한 이야기입니다. AI 에이전트를 붙이든, 배치를 재실행하든, 사람이 승인 버튼을 두 번 누르든 결과가 같아야 합니다.

---

### 1. 왜 에이전트와 재시도 로직은 돈을 두 번 보낼까?

#### AI 에이전트와 비결정적 재시도의 함정 (Formance 사례)

Formance의 분석 *Why AI Agents Double-Pay, and How Idempotency Fixes It*은 이 사고를 아주 짧게 요약합니다.

> 에이전트가 공급업체 지급을 보냈는데 결제 레일이 응답 없이 타임아웃됐다. 에이전트는 성공했는지 알 수 없어 **새 요청**을 만들었다. 두 요청 모두 통과했고, 인보이스는 1건인데 법인 계좌(omnibus account)에서는 돈이 2번 빠져나갔다. 멱등성 계층은 이 중복을 잡지 못했다. **완전히 다른 두 요청으로 보였기 때문**이다.

왜 다른 요청으로 보일까요. 글에서 짚는 원인은 네 가지입니다.

- **비결정적 플래너**: 같은 작업을 다시 계획하면 지급 설명 문구나 인보이스 항목 순서가 조금씩 달라집니다. 요청 본문을 그대로 비교하는 중복 검사는 이 작은 차이에 그대로 뚫립니다.
- **프레임워크의 도구 호출 재시도**: 네트워크 오류 때마다 새 호출 ID를 발급합니다. 중복 검사가 그 ID에 의존하면, 재시도가 일어나는 순간 검사가 무력화됩니다.
- **재전송되는 웹훅**: 제공자가 성공 응답을 못 받아 웹훅을 다시 보내면, 원 요청과 다른 코드 경로에서 같은 지급이 다시 시작됩니다.
- **중복 실행된 크론**: 스케줄러가 한 번 더 깨어나면 에이전트는 처음부터 다시 계획하고, 아무 의심 없이 실행합니다.

핵심은 이렇습니다. **전송 계층은 최소 한 번(at-least-once)을 보장할 뿐이고, 원장은 최대 한 번(at-most-once)만 기록해야 합니다.** 이 둘을 이어 주는 것이 멱등성이고, 그 멱등성이 성립하려면 **같은 지급의 모든 재시도가 같은 키를 들고 와야** 합니다. 그래서 Formance는 키를 `vendor:event:{id}` 형태로 **불변 이벤트 ID에서 파생**하라고 권합니다. 키는 오케스트레이션 계층이 계산하고 모델은 키를 보지 못합니다. 프롬프트 문구를 고쳐 쓰는 것으로는 키가 바뀌지 않습니다.

#### 일 100만 건(1M+) 결제 플랫폼의 교훈 (Sumanta, 2026-10-28)

볼륨이 커지면 같은 문제가 더 자주, 더 조용히 터집니다. *Case study: a payments platform at 1M+ transactions a day* (2026-10-28 공개)는 일 100만 건 이상을 처리하는 결제 플랫폼에서 실제로 중복 과금이 발생한 과정과 수습을 정리했습니다.

- 모바일 클라이언트는 타임아웃마다 재시도했고, PG는 느리게 응답하다가 **뒤늦게 성공**했습니다. 플랫폼은 그 타임아웃을 곧바로 `FAILED`로 처리했고, 뒤늦게 도착한 성공은 아무도 보지 않는 곳에 남았습니다.
- 해법의 출발은 상태 모델을 고치는 것이었습니다. **타임아웃은 실패가 아니라 `UNKNOWN`** 입니다. `UNKNOWN`은 성공도 실패도 아니고, "정보가 없다"는 뜻입니다. 이 상태는 오직 **PG에 조회해서** 해소합니다. 눈먼 재시도로 해소하지 않습니다.
- 클라이언트가 보내는 `Idempotency-Key`(입구)와 PG로 전달할 때 쓰는 제공자 측 키를 **분리**하고, 제공자 키는 우리 지급 ID에서 파생했습니다.
- 지급 행과 아웃박스 행을 **같은 Postgres 트랜잭션**에 쓰고, CDC 릴레이가 커밋된 것만 Kafka로 내보냈습니다. 이벤트를 소비하는 원장·알림도 이벤트 ID 기준으로 멱등하게 만들었습니다.
- 마지막으로 제공자 정산 파일과 원장을 자동 대사하고, 예외만 사람에게 넘겼습니다. 앞선 1편의 예외 큐가 바로 이 자리입니다.

정리하면 **`UNKNOWN` 상태 + 분리된 키 + DB `UNIQUE` 제약 + Transactional Outbox** 네 가지가 한 세트입니다. 하나만 빠져도 구멍이 남습니다.

---

### 2. 핵심 원칙 2가지: 의도 기반 파생 키 + Append-only 원장

#### 요청 단위가 아니라 '의도(Intent)'에서 키를 파생한다 (Paul Buzakov, 2026-09-10)

Paul Buzakov의 *Idempotency in a Payment Pipeline*은 제목부터가 주장입니다. **"요청을 재시도하라"는 재시도 정책이 아니라 아키텍처**라는 것입니다. 이 글에서 가장 실무적인 부분은 키를 만드는 규칙입니다.

재시도 루프 안에서 랜덤 UUID를 새로 발급하는 코드는 흔합니다.

```java
for (var attempt = 0; attempt < 3; attempt++) {
    var key = UUID.randomUUID().toString();   // 시도마다 새 키 → 멱등성 검사 무력화
    try {
        return client.pay(request, key);
    } catch (TimeoutException e) {
        // 다음 시도는 완전히 새로운 요청이 된다
    }
}
```

키는 루프 밖에, 가능하면 프로세스 밖에, 첫 시도 전에 의도와 함께 저장돼야 합니다. 그리고 결제 파이프라인에서는 **하이브리드**가 정답입니다. 입구에서는 클라이언트 키를 받고, 이후 모든 단계는 원래 의도에서 **고정 규칙으로** 키를 파생합니다.

```text
payment_intent_id  = 클라이언트가 보낸 UUID (또는 입구에서 발급)
ledger_entry_key   = payment_intent_id + ":debit"
scheme_message_key = payment_intent_id + ":auth:1"
notification_key   = payment_intent_id + ":webhook:settled"
```

정산에서는 원천 비즈니스 이벤트가 그 자리를 대신합니다. 예를 들어 `settlement_batch_id + merchant_id + line_no`가 의도 ID가 되고, 하위 단계는 `intent_id:debit`, `intent_id:payout:1`처럼 규칙으로만 파생합니다. 이렇게 하면 **어느 단계에서 재실행해도 키가 스스로 재생성**됩니다. 키를 따로 저장하거나 다음 단계로 넘길 필드가 늘지 않고, 어제의 저널을 다시 재생해도 새로 생기는 원장 행은 0건입니다.

주의할 함정도 분명합니다.

- **요청 본문 해시**는 쓰면 안 됩니다. 본문에는 타임스탬프·논스·직렬화 순서가 섞여 있어 한 바이트만 달라져도 새 요청이 되고, 반대로 정말 똑같은 두 건의 정상 결제(같은 사람에게 5만 원을 두 번)를 하나로 합쳐 버립니다.
- **시간 기반 키**(`accountId-yyyyMMddHHmmss`)는 재시도가 다음 초로 넘어가는 순간 깨집니다. **계좌+금액 기반 키**는 급여·구독 같은 정기 결제를 중복으로 오판합니다.
- 키의 유일성 범위는 전역이 아니라 `(tenant_id, endpoint, key)`입니다. 범위가 전역이면 다른 가맹점이 같은 키를 썼을 때 **남의 거래 응답을 돌려주는** 정보 유출이 됩니다.
- 같은 키에 다른 본문이 오면 조용히 처리하지 말고 `409`/`422`로 거절해야 합니다. 여기서 예전 응답을 돌려주는 것이 가장 위험합니다. 클라이언트는 새 금액으로 결제가 됐다고 믿게 됩니다.

그리고 구현에서 가장 중요한 한 줄. **확인하고 쓰는(check-then-act) 대신, 바로 쓰고 DB가 유일성을 강제하게** 해야 합니다. 같은 키의 두 요청이 동시에 들어오면 둘 다 확인을 통과해 둘 다 실행됩니다. 타임아웃은 부하가 몰릴 때 몰려오기 때문에, 이 경쟁 조건은 정확히 최악의 순간에 터집니다.

#### 원장에는 `UPDATE`가 없다 (Append-only + 역분개)

잔액 컬럼을 이렇게 고치는 코드는 흔합니다.

```sql
update account set balance = balance - 100 where id = ?;
```

이 한 줄이 지워 버리는 것은 숫자 하나가 아닙니다. **두 번 차감된 것인지, 한 번 차감됐는데 금액이 달랐던 것인지 구분할 흔적**입니다. 사고가 난 뒤에 "원래 얼마였더라"를 복원할 방법이 없습니다.

대신 원장은 `INSERT`만 허용합니다.

```sql
insert into ledger_entry (tenant_id, entry_key, account_id, direction, amount, source_ref)
values (?, ?, ?, 'DEBIT', 100, ?);
-- unique index on (tenant_id, entry_key)
```

이렇게 하면 잔액은 저장하는 값이 아니라 **계산되는 값**이 됩니다. `CREDIT 합 − DEBIT 합`으로 언제든 다시 만들 수 있고, 속도가 필요하면 물리화(materialized)하되 원본과 어긋나지 않는지 검증할 수 있습니다. 얻는 것이 많습니다. 항목 중복 제거가 곧 효과 중복 제거가 되고, 적용 순서가 문제되지 않으며(덧셈은 교환법칙이 성립합니다), 특정 시점의 상태를 재구성할 수 있고, 모든 행이 `source_ref`로 출처를 밝힙니다.

대가는 분명합니다. 볼륨은 줄지 않고 늘기만 합니다. 잔액 조회가 비싸지고, 실수를 고치는 방법이 "그 행을 수정"이 아니라 **"새 행을 추가"** 입니다. 비즈니스 쪽에는 "그냥 고쳐 주세요"가 안 된다는 것을 설명해야 합니다.

그래서 오지급·취소는 기존 행을 고치지 않고, **반대 부호의 역분개(Reversal) 행**을 새로 쌓습니다. Buzakov가 강조하는 차이는 용어가 아니라 **보고**입니다. 롤백 후에는 분개가 하나 사라지지만, 보상(compensation) 후에는 두 개가 남습니다. 원본과 반대 방향, 둘 다 명세서에 보입니다. 감사자는 "무슨 일이 있었고 무엇으로 상쇄했는지"를 한눈에 봅니다.

---

### 3. Java 25 · Spring Boot 구현 예시

#### ① 의도 키는 record로, 상태는 enum으로

먼저 키를 타입으로 잠급니다. 문자열을 여기저기서 이어 붙이다 보면, 어느 순간 한 곳에서만 구분자가 달라집니다.

```java
import java.util.Objects;

/**
 * 정산 한 줄(line)을 가리키는 원천 비즈니스 이벤트.
 * 재시도해도 값이 변하지 않으므로 모든 멱등성 키를 여기서 파생한다.
 */
public record SettlementIntentKey(
        String settlementBatchId,   // 정산 배치 ID (예: 2026-12-05-01)
        String merchantId,          // 가맹점 ID
        long lineNo                 // 배치 안의 라인 번호
) {
    public SettlementIntentKey {
        Objects.requireNonNull(settlementBatchId, "settlementBatchId");
        Objects.requireNonNull(merchantId, "merchantId");
        if (lineNo <= 0) {
            throw new IllegalArgumentException("lineNo must be positive");
        }
    }

    /** 하위 단계 키는 규칙으로만 파생한다: intent_id:debit, intent_id:payout:1 ... */
    public String derive(String stage) {
        var intentId = "%s:%s:%d".formatted(settlementBatchId, merchantId, lineNo);
        return intentId + ":" + stage;
    }
}
```

상태는 `FAILED`와 `UNKNOWN`을 반드시 분리합니다. 그리고 전이 규칙을 enum 안에 두면, "타임아웃을 실패로 바꾸는" 실수를 컴파일 타임 이후 첫 실행에서 바로 잡을 수 있습니다.

```java
import java.util.EnumSet;
import java.util.Set;

public enum PayoutStatus {
    PENDING,     // 의도만 기록됨 (외부 호출 전)
    IN_FLIGHT,   // PG·은행에 전송, 응답 대기
    UNKNOWN,     // 타임아웃·모호한 응답 — 실패가 아니라 '정보 없음'
    SUCCEEDED,
    FAILED,
    REVERSED;

    private static final Set<PayoutStatus> AFTER_IN_FLIGHT =
            EnumSet.of(SUCCEEDED, UNKNOWN, FAILED);

    public boolean canTransitionTo(PayoutStatus next) {
        return switch (this) {
            case PENDING   -> next == IN_FLIGHT || next == FAILED;
            case IN_FLIGHT -> AFTER_IN_FLIGHT.contains(next);
            case UNKNOWN   -> next == SUCCEEDED || next == FAILED;  // 조회로만
            case SUCCEEDED -> next == REVERSED;
            case FAILED, REVERSED -> false;
        };
    }
}
```

#### ② UNKNOWN을 상태로 인정하는 지급 서비스

핵심은 세 가지입니다. 의도를 먼저 쓰고(`saveAndFlush`로 `UNIQUE` 제약을 즉시 확인), 같은 트랜잭션에서 원장을 남기고, 모호한 응답은 `UNKNOWN`으로 남긴 뒤 **조회로만** 확정합니다.

```java
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class IdempotentPayoutService {

    private final PayoutRepository payouts;
    private final PayoutStatusHistoryRepository history;
    private final LedgerRepository ledger;
    private final PayoutGateway gateway;   // PG·은행 어댑터
    private final TransactionTemplate tx;

    public IdempotentPayoutService(PayoutRepository payouts,
                                   PayoutStatusHistoryRepository history,
                                   LedgerRepository ledger,
                                   PayoutGateway gateway,
                                   PlatformTransactionManager txManager) {
        this.payouts = payouts;
        this.history = history;
        this.ledger = ledger;
        this.gateway = gateway;
        this.tx = new TransactionTemplate(txManager);
    }

    /** 입구: 같은 의도면 몇 번을 호출해도 결과는 하나다. */
    public PayoutResult requestPayout(SettlementIntentKey intent,
                                      PayoutCommand command) {
        String payoutKey = intent.derive("payout:1");

        try {
            return tx.execute(
                    status -> claimAndDebit(payoutKey, intent, command));
        } catch (DataIntegrityViolationException concurrentRetry) {
            // 동시 재시도가 먼저 UNIQUE(idempotency_key)를 잡았다.
            // 새로 만들지 않고, 기존 결과를 그대로 돌려준다.
            return payouts.findByIdempotencyKey(payoutKey)
                    .map(PayoutResult::of)
                    .orElseThrow(() -> concurrentRetry);
        }
    }

    private PayoutResult claimAndDebit(String payoutKey,
                                       SettlementIntentKey intent,
                                       PayoutCommand command) {
        // 1) '의도'를 먼저 기록한다. saveAndFlush가 즉시 INSERT를 보내
        //    DB의 UNIQUE(idempotency_key) 제약을 이 트랜잭션 안에서 확인한다.
        Payout payout = payouts.saveAndFlush(
                Payout.pending(payoutKey, intent, command));

        // 2) 원장 차감도 같은 트랜잭션, 같은 파생 규칙의 키로만 남긴다.
        ledger.save(LedgerEntry.debit(
                intent.derive("debit"),
                command.tenantId(),
                command.accountId(),
                command.amount(),
                payoutKey));

        return PayoutResult.of(payout);
    }

    /** PG 응답이 모호할 때: FAILED로 단정하지 않고 UNKNOWN으로 남긴다. */
    public void onProviderTimeout(String payoutKey) {
        tx.executeWithoutResult(status -> {
            Payout payout = payouts.findByIdempotencyKey(payoutKey).orElseThrow();
            if (payout.status() != PayoutStatus.IN_FLIGHT) {
                return;   // 늦게 도착한 응답이 이미 상태를 확정했다
            }
            payout.transitionTo(PayoutStatus.UNKNOWN);
            history.save(PayoutStatusChange.of(payout, "provider timeout"));
        });
    }

    /** UNKNOWN은 오직 외부 조회 결과로만 확정한다. 여기서 다시 송금하지 않는다. */
    public void resolveUnknown(String payoutKey) {
        Payout payout = payouts.findByIdempotencyKey(payoutKey).orElseThrow();
        if (payout.status() != PayoutStatus.UNKNOWN) {
            return;
        }

        ProviderOutcome outcome =
                gateway.queryByProviderKey(payout.providerKey());
        tx.executeWithoutResult(status -> {
            Payout current =
                    payouts.findByIdempotencyKey(payoutKey).orElseThrow();
            switch (outcome) {
                case SUCCEEDED -> current.transitionTo(PayoutStatus.SUCCEEDED);
                case FAILED -> current.transitionTo(PayoutStatus.FAILED);
                // PG에 흔적이 없음이 '확인된' 경우에만 실패로 확정한다.
                case NOT_FOUND -> current.transitionTo(PayoutStatus.FAILED);
                case STILL_UNKNOWN -> {
                    // 아직 모른다. 상태는 그대로 두고 알림만 올린다.
                }
            }
        });
    }
}
```

`providerKey`도 파생값입니다. `intent.derive("provider")`로 만들면, 우리 쪽 재시도든 PG 쪽 재전송이든 같은 키가 나갑니다. `NOT_FOUND`를 `FAILED`로 내리는 판단은 **조회가 확실히 답했을 때만** 하세요. 조회 자체가 타임아웃이면 그건 `STILL_UNKNOWN`입니다.

#### ③ 원장 엔티티는 INSERT만 허용한다

```java
import jakarta.persistence.*;
import org.hibernate.annotations.Immutable;
import java.math.BigDecimal;

@Entity
@Table(name = "ledger_entry",
       uniqueConstraints = @UniqueConstraint(
           name = "uk_ledger_entry_key",
           columnNames = {"tenant_id", "entry_key"}))
@Immutable   // 이 엔티티에 대한 UPDATE 문을 만들지 않는다
public class LedgerEntry {

    public enum Direction {
        DEBIT, CREDIT;

        public Direction opposite() {
            return this == DEBIT ? CREDIT : DEBIT;
        }
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "tenant_id", nullable = false, updatable = false)
    private String tenantId;

    @Column(name = "entry_key", nullable = false, updatable = false)
    private String entryKey;

    @Column(name = "account_id", nullable = false, updatable = false)
    private String accountId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false, length = 8)
    private Direction direction;

    @Column(nullable = false, updatable = false, precision = 19, scale = 4)
    private BigDecimal amount;

    @Column(name = "source_ref", nullable = false, updatable = false)
    private String sourceRef;      // 이 돈이 어디서 왔는지 (지급 키·PG 정산 행)

    @Column(name = "reversal_of", updatable = false)
    private String reversalOf;     // 역분개라면 원본 entry_key

    protected LedgerEntry() {}     // JPA

    private LedgerEntry(String tenantId, String entryKey, String accountId,
                        Direction direction, BigDecimal amount,
                        String sourceRef, String reversalOf) {
        this.tenantId = tenantId;
        this.entryKey = entryKey;
        this.accountId = accountId;
        this.direction = direction;
        this.amount = amount;
        this.sourceRef = sourceRef;
        this.reversalOf = reversalOf;
    }

    public static LedgerEntry debit(String entryKey, String tenantId,
                                    String accountId, BigDecimal amount,
                                    String sourceRef) {
        return new LedgerEntry(tenantId, entryKey, accountId,
                Direction.DEBIT, amount, sourceRef, null);
    }

    /** 오지급·취소: 원본 행을 고치지 않고, 반대 방향의 새 행을 쌓는다. */
    public static LedgerEntry reversalOf(LedgerEntry original,
                                         String reversalEntryKey) {
        return new LedgerEntry(
                original.tenantId, reversalEntryKey, original.accountId,
                original.direction.opposite(), original.amount,
                original.sourceRef, original.entryKey);
    }
}
```

잔액은 저장하지 않고 조회로 만듭니다. 필요하면 별도 테이블에 물리화하되, 원본에서 재계산해 검증할 수 있어야 합니다.

```sql
select coalesce(sum(case direction when 'CREDIT' then amount else -amount end), 0)
from ledger_entry
where tenant_id = ? and account_id = ?;
```

#### ④ 실무 포인트: Redis는 1차 방어, 최종 보장은 DB `UNIQUE`

- **Redis `SET key NX EX`는 캐시로만** 씁니다. 재시도 폭풍을 흡수하는 데는 탁월하지만, 복제가 비동기라 페일오버 순간 승인된 쓰기가 사라질 수 있고, 원장 트랜잭션과 공유되지 않으며, 키가 조용히 만료돼 사고 회고 때 "중복 제거가 실제로 됐는지" 증명할 수 없습니다.
- **최종 보장은 관계형 DB의 `UNIQUE(idempotency_key)` 제약과 트랜잭션**에 둡니다. 멱등성 레코드와 원장 행은 **같은 트랜잭션**에서 커밋돼야 합니다. 둘을 나누면, 한쪽만 커밋된 창이 생기고 그 창은 100만 건 규모에서 반드시 한 번은 걸립니다.
- **원장 테이블의 `UNIQUE` 위반은 "방어 성공"이 아니라 "상위에 버그가 있다"는 신호**입니다. 이 카운터는 따로 모니터링하고, 목표는 0이어야 합니다. 0이 아닌 값은 중복이 다른 경로(배치 재실행, 수기 업로드)로 들어오고 있다는 뜻입니다.
- **키 보존 기간은 가장 긴 재시도 채널**을 덮어야 합니다. HTTP 재시도는 초 단위, 브로커 재전달은 시간, PG 웹훅 재시도는 하루, 정산 파일 재제출은 며칠, 담당자의 수동 재처리는 몇 주입니다. 파일이 이틀 뒤에도 재제출될 수 있다면 24시간 창은 의미가 없습니다. 그래서 **TTL이 없는 자연 키(원장의 `UNIQUE`)** 를 한 겹 더 둡니다.
- 그리고 1편과 연결되는 지점입니다. **AI 예외 분류 워커가 재실행되거나, 승인 버튼이 두 번 눌리거나, 조정 분개 배치가 겹쳐 돌아도**, `SettlementIntentKey`가 같으면 원장에는 단 한 줄만 남습니다. AI가 개입하는 지점이 늘어날수록 이 보장이 더 중요해집니다.

---

### 참고 출처

- Formance, *Why AI Agents Double-Pay, and How Idempotency Fixes It* — [formance.com/blog/industry-analysis/ai-agent-duplicate-payments-idempotency](https://www.formance.com/blog/industry-analysis/ai-agent-duplicate-payments-idempotency)
- Sumanta Mukhopadhyay, *Case study: a payments platform at 1M+ transactions a day* (2026-10-28) — [asksumanta.com/case-studies/payments-platform-1m-transactions-a-day](https://asksumanta.com/case-studies/payments-platform-1m-transactions-a-day/)
- Paul Buzakov, *Idempotency in a Payment Pipeline: "Retry the Request" Is Architecture, Not a Retry Policy* (2026-09-10) — [medium.com/@paulbuzakov](https://medium.com/@paulbuzakov/idempotency-in-a-payment-pipeline-retry-the-request-is-architecture-not-a-retry-policy-0130bbf1ade3)

### 마무리

이중 지급을 막는 일은 "재시도를 잘 짜는 일"이 아닙니다. **재시도가 몇 번 일어나도 결과가 하나가 되도록 데이터 구조를 잡는 일**입니다. 의도에서 키를 파생하고, 모호한 응답을 `UNKNOWN`으로 인정하고, 원장에는 `INSERT`만 하고, 최종 보장을 DB 제약에 두는 것. 이 네 가지가 갖춰지면 에이전트가 몇 번을 다시 계획하든 돈은 한 번만 나갑니다.

다음 3편에서는 이 구조를 실제로 켜기 전에 **2주간 쉐도우 모드로 돌리며 무엇을 로그로 남기고, 어떤 지표를 보고 승인 단계를 올릴지** — AI 정산 보조 시스템의 운영 검증 체크리스트를 정리하겠습니다.
