import { api } from './api';

const pendingPaymentKey = 'honu-pending-payment';

export async function interviewCheckout(plan) {
  const order = await api('/billing/orders', { plan });
  await api('/billing/orders/' + encodeURIComponent(order.sessionId));
  const receipt = { sessionId: order.sessionId };
  try { sessionStorage.setItem(pendingPaymentKey, JSON.stringify(receipt)); } catch { /* Keep the checkout session in the page until redirect. */ }
  window.location.assign(order.checkoutUrl);
  return null;
}
