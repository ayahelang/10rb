/**
 * Utilities - format, toast, image resize, debounce save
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

  // show useful tip while saving
  showSaving(tipIndex) {
    const tips = CONFIG.SAVE_TIPS;
    const tip = tips[(tipIndex || Math.floor(Math.random() * tips.length)) % tips.length];
    let overlay = document.getElementById('save-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'save-overlay';
      overlay.innerHTML = `
        <div class="save-box">
          <div class="spinner"></div>
          <p class="save-title">Menyimpan data...</p>
          <p class="save-tip"></p>
        </div>`;
      document.body.appendChild(overlay);
    }
    overlay.querySelector('.save-tip').textContent = tip;
    overlay.classList.add('show');
  },

  hideSaving() {
    const overlay = document.getElementById('save-overlay');
    if (overlay) overlay.classList.remove('show');
  },

  // resize image client-side before upload
  async resizeImage(file, maxWidth = 800, maxHeight = 800, quality = 0.75) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type.startsWith('image/')) {
        reject(new Error('Bukan file gambar'));
        return;
      }
      // skip if already small
      if (file.size < 150 * 1024) {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
        return;
      }
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        let w = img.width, h = img.height;
        if (w > maxWidth) { h = h * maxWidth / w; w = maxWidth; }
        if (h > maxHeight) { w = w * maxHeight / h; h = maxHeight; }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Gagal load gambar')); };
      img.src = url;
    });
  },

  debounce(fn, ms = 400) {
    let t;
    return function (...args) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, args), ms);
    };
  },

  // background save wrapper: max 10s feel, show tip
  async backgroundSave(promiseFactory, successMsg) {
    const start = Date.now();
    Utils.showSaving();
    try {
      const res = await promiseFactory();
      const elapsed = Date.now() - start;
      // ensure at least brief feedback, but not force long wait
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
  }
};
