export const cardNetworks = Object.freeze(['visa', 'mastercard', 'amex', 'unionpay', 'other']);
const networkNames = {visa:'Visa',mastercard:'Mastercard',amex:'American Express',unionpay:'UnionPay'};
const marks = {
  visa: '<rect width="36" height="24" rx="5" fill="#162660"/><text x="18" y="16" fill="white" font-size="11" font-style="italic">VISA</text>',
  mastercard: '<rect width="36" height="24" rx="5" fill="#18254c"/><circle cx="14" cy="12" r="7" fill="#eb001b"/><circle cx="22" cy="12" r="7" fill="#ff9a16" fill-opacity=".95"/>',
  amex: '<rect width="36" height="24" rx="5" fill="#1365aa"/><text x="18" y="15" fill="white" font-size="8">AMEX</text>',
  unionpay: '<rect width="36" height="24" rx="5" fill="#08787b"/><path d="M5 0h10l-5 24H5a5 5 0 0 1-5-5V5a5 5 0 0 1 5-5" fill="#b82830"/><path d="M15 0h11l-5 24H10z" fill="#184985"/><text x="18" y="14" fill="white" font-size="6.5">UnionPay</text>',
  generic: '<rect x="5" y="4" width="26" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6 9h24M10 15h6" stroke="currentColor" stroke-width="2"/>',
};
export function normalizeCardNetwork(value) {
  return cardNetworks.includes(value) ? value : null;
}
export function cardNetworkName(value) {
  return networkNames[normalizeCardNetwork(value)] || '';
}
export function cardNetworkMark(value) {
  return `<svg class="tb-card-network-icon" width="36" height="24" viewBox="0 0 36 24" aria-hidden="true" focusable="false" font-family="system-ui,sans-serif" font-weight="800" text-anchor="middle">${marks[normalizeCardNetwork(value)] || marks.generic}</svg>`;
}
