/**
 * Utilities - format, toast, image optimize (~500KB), password toggle, debounce
 */
const Utils = {
  formatRp(n) {
    return 'Rp' + Number(n || 0).toLocaleString('id-ID');
  },

  formatDate(d) {
    if (!d) return '-';
    const dt = new Date(d);
    return dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  },

  formatTime(d) {
    if (!d) return '';
    return new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  },

  formatSize(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  },

  today() {
    return new Date().toISOString().slice(0, 10);
  },

  toast(msg, type = 'info', duration = 3000) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.className = 'toast show ' + type;
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), duration);
  },

  showSaving(tipIndex, title) {
    const tips = CONFIG.SAVE_TIPS;
    const tip = tips[(tipIndex || Math.floor(Math.random() * tips.length)) % tips.length];
    let overlay = document.getElementById('save-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'save-overlay';
      overlay.innerHTML = `
        <div class="save-box">
          <div class="spinner"></div>
          <p class="save-title" id="save-title-text">Menyiapkan data...</p>
          <p class="save-tip"></p>
        </div>`;
      document.body.appendChild(overlay);
    }
    const titleEl = overlay.querySelector('#save-title-text') || overlay.querySelector('.save-title');
    if (titleEl) titleEl.textContent = title || 'Menyiapkan data...';
    overlay.querySelector('.save-tip').textContent = tip;
    overlay.classList.add('show');
  },

  hideSaving() {
    const overlay = document.getElementById('save-overlay');
    if (overlay) overlay.classList.remove('show');
  },

  /**
   * Compress image to target ~500KB (hard reject if source > 2MB and still too large after compress)
   * Returns dataURL jpeg
   */
  async resizeImage(file, opts = {}) {
    // Target simpan ke Drive < 100KB; sumber maks 500KB
    const maxBytes = opts.maxBytes || 100 * 1024;
    const hardMax = opts.hardMax || 500 * 1024;
    const maxW = opts.maxWidth || 800;
    const maxH = opts.maxHeight || 800;

    if (!file || !file.type.startsWith('image/')) {
      throw new Error('Bukan file gambar');
    }
    if (file.size > hardMax) {
      throw new Error('File terlalu besar (maks 500 KB). Pilih/kompres foto lebih kecil dulu.');
    }

    const loadImg = (src) => new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Gagal memuat gambar'));
      img.src = src;
    });

    const toDataURL = (img, w, h, quality) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/jpeg', quality);
    };

    const dataUrlSize = (dataUrl) => Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await loadImg(objectUrl);
      let w = img.width, h = img.height;
      if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
      if (h > maxH) { w = Math.round(w * maxH / h); h = maxH; }

      // iterative quality until under maxBytes
      let quality = 0.85;
      let dataUrl = toDataURL(img, w, h, quality);
      let size = dataUrlSize(dataUrl);

      while (size > maxBytes && quality > 0.35) {
        quality -= 0.1;
        dataUrl = toDataURL(img, w, h, quality);
        size = dataUrlSize(dataUrl);
      }

      // if still too big, shrink dimensions
      while (size > maxBytes && w > 400) {
        w = Math.round(w * 0.8);
        h = Math.round(h * 0.8);
        dataUrl = toDataURL(img, w, h, Math.max(quality, 0.5));
        size = dataUrlSize(dataUrl);
      }

      if (size > maxBytes * 1.15) {
        throw new Error('Tidak bisa mengompres di bawah 100KB. Coba foto lebih sederhana atau resolusi lebih rendah.');
      }

      return dataUrl;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  },

  /** Attach show/hide password toggles to all password inputs in container */
  enablePasswordToggles(root = document) {
    root.querySelectorAll('input[type="password"]').forEach(input => {
      if (input.dataset.toggleReady) return;
      input.dataset.toggleReady = '1';
      const wrap = document.createElement('div');
      wrap.className = 'password-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'password-toggle';
      btn.setAttribute('aria-label', 'Tampilkan password');
      btn.innerHTML = '👁';
      btn.addEventListener('click', () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.innerHTML = show ? '🙈' : '👁';
        btn.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
      });
      wrap.appendChild(btn);
    });
  },

  debounce(fn, ms = 400) {
    let t;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), ms);
    };
  },

  async backgroundSave(promiseFactory, successMsg) {
    const start = Date.now();
    Utils.showSaving();
    try {
      const res = await promiseFactory();
      const elapsed = Date.now() - start;
      if (elapsed < 600) await new Promise(r => setTimeout(r, 600 - elapsed));
      Utils.hideSaving();
      if (res && res.ok) {
        Utils.toast(successMsg || res.message || 'Tersimpan', 'success');
      } else {
        Utils.toast((res && res.error) || 'Gagal menyimpan', 'error');
      }
      return res;
    } catch (e) {
      Utils.hideSaving();
      Utils.toast('Gagal: ' + (e.message || e), 'error');
      return { ok: false };
    }
  },

  qs(sel, ctx = document) { return ctx.querySelector(sel); },
  qsa(sel, ctx = document) { return Array.from(ctx.querySelectorAll(sel)); },

  generateBarcodeValue() {
    return 'TM' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
  },

  /** Reliable display URL for Google Drive images */
  driveImgUrl(urlOrId, size) {
    if (!urlOrId) return 'assets/placeholder.svg';
    let id = '';
    const s = String(urlOrId);
    if (/^[a-zA-Z0-9_-]{20,}$/.test(s) && !s.includes('/')) id = s;
    else {
      const m = s.match(/[?&]id=([a-zA-Z0-9_-]+)/) || s.match(/\/d\/([a-zA-Z0-9_-]+)/) || s.match(/[?&]id%3D([a-zA-Z0-9_-]+)/);
      if (m) id = m[1];
    }
    if (!id) return s; // external url
    const sz = size || 'w600';
    return 'https://drive.google.com/thumbnail?id=' + id + '&sz=' + sz;
  },

  /** Keep leading zero on phone input display */
  normalizePhoneInput(val) {
    return String(val || '').replace(/[^0-9+]/g, '');
  },

  /** Clickable WhatsApp link */
  waLink(phone, label) {
    if (!phone) return '-';
    const num = String(phone).replace(/\D/g, '');
    if (!num) return this.escapeHtml(phone);
    let wa = num;
    if (wa.startsWith('0')) wa = '62' + wa.slice(1);
    if (!wa.startsWith('62')) wa = '62' + wa;
    const text = label || phone;
    return '<a href="https://wa.me/' + wa + '" target="_blank" rel="noopener" class="wa-link">' + this.escapeHtml(text) + '</a>';
  },

  escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  },

  /**
   * Make table headers sortable. opts: { onSort(key, dir) }
   * Headers need data-sort="fieldName"
   */
  enableTableSort(table, onSort) {
    if (!table) return;
    table.querySelectorAll('th[data-sort]').forEach(th => {
      th.style.cursor = 'pointer';
      th.title = 'Klik untuk sortir';
      if (!th.querySelector('.sort-ind')) {
        const ind = document.createElement('span');
        ind.className = 'sort-ind';
        ind.textContent = ' ⇅';
        th.appendChild(ind);
      }
      th.addEventListener('click', () => {
        const key = th.dataset.sort;
        const dir = th.dataset.dir === 'asc' ? 'desc' : 'asc';
        table.querySelectorAll('th[data-sort]').forEach(h => {
          h.dataset.dir = '';
          const i = h.querySelector('.sort-ind');
          if (i) i.textContent = ' ⇅';
        });
        th.dataset.dir = dir;
        const i = th.querySelector('.sort-ind');
        if (i) i.textContent = dir === 'asc' ? ' ↑' : ' ↓';
        onSort(key, dir);
      });
    });
  },

  sortBy(list, key, dir) {
    const mul = dir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      let va = a[key], vb = b[key];
      if (va == null) va = '';
      if (vb == null) vb = '';
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * mul;
      return String(va).localeCompare(String(vb), 'id', { numeric: true }) * mul;
    });
  }
};

/** Device-local auto refresh (session preference only on this device) */
const AutoRefresh = {
  KEY: 'tm_autorefresh_sec',
  _timer: null,
  _fn: null,

  getSeconds() {
    try {
      const v = localStorage.getItem(this.KEY);
      if (v === null || v === '') return 0;
      return Number(v) || 0;
    } catch (_) { return 0; }
  },

  setSeconds(sec) {
    try {
      localStorage.setItem(this.KEY, String(sec || 0));
    } catch (_) {}
    this.restart();
  },

  start(fn) {
    this._fn = fn;
    this.restart();
  },

  restart() {
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    const sec = this.getSeconds();
    if (sec > 0 && this._fn) {
      this._timer = setInterval(() => {
        try { this._fn(); } catch (e) { console.warn(e); }
      }, sec * 1000);
    }
  },

  stop() {
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  },

  /** Build a select control; mount into containerEl */
  mountSelect(containerEl) {
    if (!containerEl) return;
    const sel = document.createElement('select');
    sel.className = 'form-control autorefresh-select';
    sel.title = 'Auto refresh (hanya di perangkat ini)';
    sel.innerHTML = `
      <option value="0">Auto-refresh: Mati</option>
      <option value="30">Tiap 30 detik</option>
      <option value="60">Tiap 1 menit</option>
      <option value="300">Tiap 5 menit</option>
      <option value="1800">Tiap 30 menit</option>`;
    sel.value = String(this.getSeconds() || 0);
    sel.addEventListener('change', () => {
      this.setSeconds(Number(sel.value) || 0);
      Utils.toast(sel.value === '0' ? 'Auto-refresh dimatikan' : 'Auto-refresh: ' + sel.options[sel.selectedIndex].text, 'info', 2000);
    });
    containerEl.appendChild(sel);
  }
};

/** Guest cart — localStorage only, auto-expire 24h (no sheet clutter) */
const Cart = {
  KEY: 'tm_cart_v1',
  TTL_MS: 24 * 60 * 60 * 1000,

  _read() {
    try {
      const raw = localStorage.getItem(this.KEY);
      if (!raw) return [];
      const data = JSON.parse(raw);
      const items = Array.isArray(data) ? data : (data.items || []);
      const now = Date.now();
      const fresh = items.filter(it => it && it.addedAt && (now - it.addedAt) < this.TTL_MS);
      if (fresh.length !== items.length) this._write(fresh);
      return fresh;
    } catch (_) { return []; }
  },

  _write(items) {
    try { localStorage.setItem(this.KEY, JSON.stringify(items)); } catch (_) {}
  },

  list() { return this._read(); },

  count() {
    return this._read().reduce((s, it) => s + (Number(it.qty) || 0), 0);
  },

  total() {
    return this._read().reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.qty) || 0), 0);
  },

  add(product, qty) {
    qty = Math.max(1, Number(qty) || 1);
    const items = this._read();
    const i = items.findIndex(x => x.productId === product.id);
    if (i >= 0) {
      items[i].qty = (Number(items[i].qty) || 0) + qty;
      items[i].addedAt = Date.now();
      items[i].price = Number(product.price) || items[i].price;
      items[i].name = product.name || items[i].name;
    } else {
      items.push({
        productId: product.id,
        name: product.name || '',
        price: Number(product.price) || 10000,
        qty,
        addedAt: Date.now()
      });
    }
    this._write(items);
    return items;
  },

  setQty(productId, qty) {
    const items = this._read();
    const i = items.findIndex(x => x.productId === productId);
    if (i < 0) return items;
    qty = Number(qty) || 0;
    if (qty <= 0) items.splice(i, 1);
    else { items[i].qty = qty; items[i].addedAt = Date.now(); }
    this._write(items);
    return items;
  },

  remove(productId) {
    this._write(this._read().filter(x => x.productId !== productId));
  },

  clear() { this._write([]); }
};
