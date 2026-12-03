/**
 * 이용권(구독) 결제 — 클라이언트 쪽은 화면만. 가격·금액·승인·권한은 모두 서버(DB 함수 + 결제 Edge Function)가 정한다.
 *
 * 공개 전 검증 단계: 이 기기에서 `?pay=preview` 로 한 번 연 경우에만 이용권 화면이 보인다 (`?pay=off` 로 숨김).
 * 서버 결제 모드가 'disabled' 이면 구매 버튼은 꺼진다 (기본값). 실제 결제('live')는 서버가 허용하지 않는다.
 */
import { payCall, rpc } from './client';

const FLAG = 'biblenote:pay-preview';
function readFlag(): boolean {
  try {
    const url = new URL(location.href);
    const q = url.searchParams.get('pay');
    if (q === 'preview') localStorage.setItem(FLAG, 'on');
    if (q === 'off') localStorage.removeItem(FLAG);
    if (q) {
      url.searchParams.delete('pay');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    }
    return localStorage.getItem(FLAG) === 'on';
  } catch {
    return false;
  }
}
const ON = readFlag();
export const payPreview = () => ON;

export type PayMode = 'disabled' | 'mock' | 'toss_test';
export interface Plan {
  code: string;
  name: string;
  period_days: number;
  price_krw: number | null;
  on_sale: boolean;
  features: string[];
}
export interface Order {
  order_no: string;
  plan_code: string;
  plan_name: string;
  period_days: number;
  amount: number;
  currency: 'KRW';
  provider: 'mock' | 'toss_test';
  status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELED' | 'REFUNDED' | 'EXPIRED';
  fail_code: string | null;
  created_at: string;
  expires_at: string;
  paid_at: string | null;
  refunded_at: string | null;
  grant_ends_at: string | null;
  email?: string;
}
export interface PaySummary {
  settings: { mode: PayMode; order_ttl: string };
  counts: Partial<Record<Order['status'], number>>;
  paid_total: number;
  refunded_total: number;
  monthly: { month: string; paid: number; refunded: number; orders: number }[];
  recent: Order[];
}

export const STATUS_KO: Record<Order['status'], string> = {
  PENDING: '결제 대기', PAID: '결제 완료', FAILED: '실패', CANCELED: '취소', REFUNDED: '환불', EXPIRED: '주문 만료',
};
export const won = (n: number) => n.toLocaleString('ko-KR') + '원';

const idemKey = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return 'k' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

export const loadPlans = (uid: string) => rpc<{ mode: PayMode; plans: Plan[] }>('bn_plans', {}, uid);
export const loadOrders = (uid: string) => rpc<Order[]>('bn_pay_orders', {}, uid);
export const cancelOrder = (uid: string, orderNo: string) => rpc<Order>('bn_pay_cancel_order', { order_no: orderNo }, uid);
export const loadSummary = (uid: string) => rpc<PaySummary>('bn_pay_admin_summary', {}, uid);
/** 주문 생성 — 금액은 서버가 요금제 설정에서 정해 돌려준다 */
export const createOrder = (uid: string, planCode: string) => rpc<Order>('bn_pay_create_order', { plan_code: planCode, idem_key: idemKey() }, uid);

/** 가짜 PG 결제창 (mock 모드) — 실제 PG 의 successUrl/failUrl 이 받는 값과 같은 모양을 돌려준다 */
export const mockAuthorize = (uid: string, orderId: string, amount: number, outcome: 'success' | 'fail') =>
  payCall<{ paymentKey?: string; orderId: string; amount?: number; code?: string; message?: string }>('/mock/authorize', { orderId, amount, outcome }, uid);
export const confirmPayment = (uid: string, r: { paymentKey: string; orderId: string; amount: number }) =>
  payCall<{ status: 'PAID'; duplicate: boolean; order: Order }>('/confirm', r, uid);
export const reportFailure = (uid: string, orderId: string, code: string, message: string) =>
  payCall<{ status: 'FAILED' }>('/fail', { orderId, code, message }, uid);
export const adminRefund = (uid: string, orderId: string, reason: string) =>
  payCall<{ status: 'REFUNDED'; order: Order }>('/admin/refund', { orderId, reason }, uid);
