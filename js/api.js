/**
 * API client - all calls go to Google Apps Script
 * Saves happen in background, never long localStorage
 */
const Api = {
  token: null,

  init() {
    // short-lived only for session (cleared on close or < 10s write)
    try {
      const t = sessionStorage.getItem('tm_token');
      if (t) this.token = t;
    } catch (_) {}
  },

  setToken(t) {
    this.token = t;
    try {
      if (t) sessionStorage.setItem('tm_token', t);
      else sessionStorage.removeItem('tm_token');
    } catch (_) {}
  },

  async call(action, data = {}, method = 'POST') {
    const body = Object.assign({ action, token: this.token }, data);
    const opts = {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoid preflight
      body: JSON.stringify(body),
      redirect: 'follow'
    };
    // Apps Script often needs no-cors or specific; use text/plain to reduce CORS issues
    try {
      const res = await fetch(CONFIG.API_URL + '?action=' + encodeURIComponent(action), opts);
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); } catch { json = { ok: false, error: 'Invalid response' }; }
      return json;
    } catch (err) {
      console.error(err);
      return { ok: false, error: 'Koneksi gagal. Coba lagi.' };
    }
  },

  // convenience
  login(username, password) {
    return this.call('login', { username, password });
  },
  register(data) {
    return this.call('register', data);
  },
  me() {
    return this.call('me');
  },
  products(params = {}) {
    return this.call('products', params);
  },
  myProducts() {
    return this.call('myproducts');
  },
  submitProduct(data) {
    return this.call('submitproduct', data);
  },
  approveProduct(data) {
    return this.call('approveproduct', data);
  },
  sale(data) {
    return this.call('sale', data);
  },
  priceDrop(data) {
    return this.call('pricedrop', data);
  },
  preOrder(data) {
    return this.call('preorder', data);
  },
  users() {
    return this.call('users');
  },
  crudUser(data) {
    return this.call('cruduser', data);
  },
  stats() {
    return this.call('stats');
  },
  upload(imageBase64) {
    return this.call('upload', { image: imageBase64 });
  },
  notifications() {
    return this.call('notifications');
  },
  listPhotos() {
    return this.call('listphotos');
  },
  deletePhotos(fileIds) {
    return this.call('deletephotos', { fileIds });
  },
  updateProduct(data) {
    return this.call('updateproduct', data);
  },
  deleteProduct(id) {
    return this.call('deleteproduct', { id });
  },
  mySales(params = {}) {
    return this.call('mysales', params);
  },
  storeProfile() {
    return this.call('storeprofile');
  },
  crudStoreProfile(data) {
    return this.call('crudstoreprofile', data);
  },
  preOrders() {
    return this.call('preorders');
  },
  approvePreOrder(data) {
    return this.call('approvepreorder', data);
  },
  paymentSettings() {
    return this.call('paymentsettings');
  },
  setPaymentSettings(data) {
    return this.call('setpaymentsettings', data);
  },
  ping() {
    return this.call('ping');
  },
  requestPasswordReset(data) {
    return this.call('requestpasswordreset', data);
  },
  confirmPasswordReset(data) {
    return this.call('confirmpasswordreset', data);
  },
  settlementPreview(params = {}) {
    return this.call('settlementpreview', params);
  },
  submitSettlement(data) {
    return this.call('submitsettlement', data);
  },
  listSettlements(params = {}) {
    return this.call('listsettlements', params);
  },
  deleteSettlements(ids) {
    return this.call('deletesettlements', { ids });
  },
  backupSettlements(params = {}) {
    return this.call('backupsettlements', params);
  }
};

Api.init();
