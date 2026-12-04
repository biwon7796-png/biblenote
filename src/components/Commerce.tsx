import { useEffect, useState } from 'react';
import type { CloudProfile } from '../sync/cloudPlans';
import {
  adminRefund, cancelOrder, confirmPayment, createOrder, loadOrders, loadPlans, loadSummary, mockAuthorize, reportFailure,
  STATUS_KO, won, type Order, type PayMode, type PaySummary, type Plan,
} from '../sync/commerce';

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleString('ko-KR') : '—');
const MODE_NOTE: Record<PayMode, string> = {
  disabled: '결제 준비 중 — 판매 가격이 정해지지 않았고, 아직 결제를 받지 않습니다.',
  mock: '시험 결제 모드 — 실제 결제가 아닙니다. 돈이 나가지 않으며 카드 정보를 받지 않습니다.',
  toss_test: '토스페이먼츠 테스트 모드 — 실제 결제가 아닙니다.',
};

/** 이용권 · 결제 (검증용 미리보기). 이 기기의 성경 연구 기능은 이용권과 상관없이 모두 무료로 계속 쓸 수 있다. */
export function Commerce({ profile, checkPlan, toast }: { profile: CloudProfile; checkPlan: () => Promise<void>; toast: (m: string) => void }) {
  const uid = profile.user_id;
  const [mode, setMode] = useState<PayMode | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [checkout, setCheckout] = useState<Order | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try { await action(); }
    catch (error) { toast((error as Error).message); }
    finally { setBusy(false); }
  }
  const reloadOrders = async () => setOrders(await loadOrders(uid));
  useEffect(() => {
    void run(async () => {
      const p = await loadPlans(uid);
      setMode(p.mode);
      setPlans(p.plans);
    });
  }, [uid]);

  function buy(plan: Plan) {
    setResult(null);
    void run(async () => {
      const order = await createOrder(uid, plan.code);
      setCheckout(order);
    });
  }
  function pay(outcome: 'success' | 'fail') {
    const order = checkout;
    if (!order) return;
    void run(async () => {
      // 가짜 결제창 → (성공) 승인 요청 / (실패) 실패 기록. 금액 확인·권한 부여는 서버가 한다.
      const back = await mockAuthorize(uid, order.order_no, order.amount, outcome);
      if (back.paymentKey && back.amount !== undefined) {
        const done = await confirmPayment(uid, { paymentKey: back.paymentKey, orderId: back.orderId, amount: back.amount });
        await checkPlan();
        setResult({ ok: true, text: `시험 결제 완료 · ${done.order.plan_name} · ${won(done.order.amount)} (실제 결제 아님)` });
      } else {
        await reportFailure(uid, order.order_no, back.code ?? 'UNKNOWN', back.message ?? '');
        setResult({ ok: false, text: `결제하지 않았습니다 · ${back.message ?? back.code ?? ''}` });
      }
      setCheckout(null);
      await reloadOrders();
    });
  }

  return (
    <section className="pay" data-testid="commerce" aria-label="이용권">
      <h4 className="pay-title">이용권</h4>
      {mode && <p className={`pay-mode m-${mode}`} data-testid="pay-mode">{MODE_NOTE[mode]}</p>}
      <div className="pay-plans" role="list" aria-label="요금제 비교">
        <article className="pay-plan" role="listitem">
          <h5>무료 · 이 기기</h5>
          <p className="pay-price">0원</p>
          <ul>
            <li>성경 읽기 · 연구 노트 · 설교 작업실 · 서재</li>
            <li>백업 파일 저장 · 복원 · 오프라인</li>
            <li>허용된 계정은 클라우드 자료 읽기 · 내보내기</li>
          </ul>
          <p className="sheet-note">지금 쓰는 모든 기능은 계속 무료입니다.</p>
        </article>
        {plans.map((plan) => (
          <article className="pay-plan" role="listitem" key={plan.code} data-plan={plan.code}>
            <h5>{plan.name}</h5>
            <p className="pay-price">{plan.price_krw === null ? '가격 미정' : won(plan.price_krw)}<small> · {plan.period_days}일</small></p>
            <ul>{plan.features.map((f) => <li key={f}>{f}</li>)}</ul>
            <button className={plan.on_sale && mode !== 'disabled' ? 'btn primary' : 'btn'} type="button" disabled={busy || !plan.on_sale || mode === 'disabled' || !!checkout}
              onClick={() => buy(plan)}>
              {plan.on_sale && mode !== 'disabled' ? (mode === 'mock' ? '시험 결제로 구매' : '구매') : '판매 전'}
            </button>
          </article>
        ))}
      </div>

      {checkout && (
        <div className="pay-checkout" role="dialog" aria-label="결제" data-testid="checkout">
          <p className="pay-badge">{checkout.provider === 'mock' ? '시험 결제 — 실제 결제 아님' : '테스트 결제 — 실제 결제 아님'}</p>
          <p className="sheet-note">
            주문 {checkout.order_no.slice(0, 11)}… · {checkout.plan_name}
            <br />결제 금액 <strong>{won(checkout.amount)}</strong> (서버가 정한 금액) · {checkout.period_days}일 이용
            <br />주문 유효 시각 {date(checkout.expires_at)}
          </p>
          {checkout.provider === 'mock' ? (
            <div className="btn-row">
              <button className="btn primary" type="button" disabled={busy} onClick={() => pay('success')}>시험 결제 승인</button>
              <button className="btn" type="button" disabled={busy} onClick={() => pay('fail')}>결제 취소</button>
            </div>
          ) : (
            <div className="btn-row">
              <p className="sheet-note">토스페이먼츠 결제창 연결은 테스트 키 확인 후 진행합니다 (보류).</p>
              <button className="btn" type="button" disabled={busy} onClick={() => void run(async () => { await cancelOrder(uid, checkout.order_no); setCheckout(null); await reloadOrders(); })}>주문 취소</button>
            </div>
          )}
        </div>
      )}
      {result && <p className={`pay-result ${result.ok ? 'ok' : 'no'}`} role="status" data-testid="pay-result">{result.text}</p>}

      <details className="sync-more" onToggle={(e) => { if (e.currentTarget.open && !orders) void run(reloadOrders); }}>
        <summary>결제 내역</summary>
        {orders && (orders.length ? (
          <ul className="pay-orders" aria-label="결제 내역">
            {orders.map((o) => (
              <li key={o.order_no} data-status={o.status}>
                {date(o.created_at)} · {o.plan_name} · {won(o.amount)} · <b>{STATUS_KO[o.status]}</b>
                {o.provider === 'mock' && ' (시험)'}
                {o.status === 'PAID' && o.grant_ends_at && <> · 이용 기한 {date(o.grant_ends_at)}</>}
                {o.status === 'PENDING' && <button className="link-btn" type="button" disabled={busy}
                  onClick={() => void run(async () => { await cancelOrder(uid, o.order_no); if (checkout?.order_no === o.order_no) setCheckout(null); await reloadOrders(); })}>주문 취소</button>}
              </li>
            ))}
          </ul>
        ) : <p className="sheet-note">결제 내역이 없습니다.</p>)}
      </details>

      <details className="sync-more">
        <summary>해지 · 환불 안내 (검토용 초안)</summary>
        <div className="pay-draft">
          <p><b>미확정 초안 — 법률 검토 전입니다.</b></p>
          <ul>
            <li>이용권은 정해진 기간 동안 클라우드 동기화(쓰기)를 여는 단건 결제이며, 자동으로 다시 결제되지 않습니다.</li>
            <li><b>구독은 끝나도, 당신의 말씀 연구는 남습니다.</b> 개인 연구 자료의 소유권은 사용자에게 있습니다. 이용권은 연구 자료가 아니라 클라우드 저장 · 동기화 · 관리 서비스에 대한 요금입니다.</li>
            <li>기간이 끝나거나 환불되어도 이 기기의 연구 자료 열람 · 작성 · 수정과 백업 · 내보내기는 그대로 됩니다. 기간 만료를 이유로 연구 자료를 지우거나 잠그지 않습니다.</li>
            <li>만료 뒤 클라우드에 올려 둔 자료는 내려받기 · 내보내기만 되고, 새 업로드와 자동 동기화는 멈춥니다. 다시 이용하면 이 기기에서 고친 내용부터 이어서 동기화됩니다.</li>
            <li>만료 뒤 클라우드 보존 기간 · 보존 전용 상품: <b>미정</b> (Captain 결정).</li>
            <li>환불 기준 · 기간 · 방법: <b>미정</b> (Captain 결정 및 전자상거래법 검토 필요).</li>
            <li>문의처 · 사업자 정보: <b>미정</b>.</li>
          </ul>
        </div>
      </details>
      <details className="sync-more">
        <summary>이용약관 · 개인정보 처리 (검토용 초안)</summary>
        <div className="pay-draft">
          <p><b>미확정 초안 — 효력 없음.</b> 사업자 정보 · 시행일 · 책임 제한 조항은 정해지지 않았습니다.</p>
          <ul>
            <li>결제 정보: 카드 번호 등 결제 수단 정보는 BibleNote 가 받거나 저장하지 않습니다. 결제 대행사가 처리하고, BibleNote 는 주문 번호 · 금액 · 결제 상태 · 결제 대행사가 준 결제 식별값만 보관합니다.</li>
            <li>관리자는 주문 · 결제 상태만 볼 수 있고, 개인 성경 연구 노트 내용은 결제 관리 화면에 나오지 않습니다.</li>
            <li>성경 번역본 이용 권리 · 보관 기간 · 제3자 제공: <b>미정</b>.</li>
          </ul>
        </div>
      </details>
      {profile.is_admin && <PayAdmin uid={uid} toast={toast} />}
    </section>
  );
}

function PayAdmin({ uid, toast }: { uid: string; toast: (m: string) => void }) {
  const [summary, setSummary] = useState<PaySummary | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try { await action(); }
    catch (error) { toast((error as Error).message); }
    finally { setBusy(false); }
  }
  const reload = async () => setSummary(await loadSummary(uid));
  return (
    <details className="sync-more" data-testid="pay-admin" onToggle={(e) => { if (e.currentTarget.open && !summary) void run(reload); }}>
      <summary>결제 관리</summary>
      <button className="btn" type="button" disabled={busy} onClick={() => void run(reload)}>결제 현황 새로고침</button>
      {summary && <>
        <p className="sheet-note">
          모드 {summary.settings.mode} · 결제 {summary.counts.PAID ?? 0}건 {won(summary.paid_total)} · 환불 {summary.counts.REFUNDED ?? 0}건 {won(summary.refunded_total)}
          · 실패 {summary.counts.FAILED ?? 0} · 대기 {summary.counts.PENDING ?? 0} · 만료 {summary.counts.EXPIRED ?? 0}
        </p>
        {!!summary.monthly.length && <ul aria-label="월별">{summary.monthly.map((m) => <li key={m.month}>{m.month} · 결제 {won(m.paid)} · 환불 {won(m.refunded)} · {m.orders}건</li>)}</ul>}
        <ul className="pay-orders" aria-label="최근 주문">
          {summary.recent.map((o) => (
            <li key={o.order_no} data-status={o.status}>
              {date(o.created_at)} · {o.email ?? '삭제된 계정'} · {o.plan_name} · {won(o.amount)} · <b>{STATUS_KO[o.status]}</b>
              {o.status === 'PAID' && <button className="link-btn" type="button" disabled={busy} onClick={() => {
                if (!confirm(`${o.email} 의 ${won(o.amount)} 결제를 환불합니다. 이용 기간도 그만큼 줄어듭니다.`)) return;
                void run(async () => { await adminRefund(uid, o.order_no, '관리자 환불'); await reload(); toast('환불했습니다'); });
              }}>환불</button>}
            </li>
          ))}
        </ul>
      </>}
    </details>
  );
}
