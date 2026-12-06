// Wallet preferences: scoped on this device; no drag handlers.
(function () {
  function legacyKey() {
    return window.TB_CONST?.LS_KEYS?.wallet_order || "travelbudget_wallet_order_v2";
  }
  function scopedKey() {
    const user = (typeof sbUser !== 'undefined' && sbUser?.id) || window.sbUser?.id;
    const travel = window.state?.activeTravelId;
    return user && travel ? legacyKey() + ":" + user + ":" + travel : null;
  }
  window.sortWalletsBySavedOrder = function (wallets) {
    const list = [...wallets];
    const key = scopedKey();
    if (!key) return list;
    try {
      const ids = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem(legacyKey()) ?? '[]');
      if (!Array.isArray(ids)) return list;
      const ranks = new Map(ids.map((id, i)=>[String(id),i]));
      return list.sort((a,b)=>(ranks.get(String(a.id))??Infinity)-(ranks.get(String(b.id))??Infinity));
    } catch (_) { return list; }
  };
  window.saveWalletOrderLocally = function (ids) {
    const key = scopedKey();
    if (!key || !Array.isArray(ids)) return false;
    try { localStorage.setItem(key,JSON.stringify(ids)); return true; } catch (_) { return false; }
  };
})();
