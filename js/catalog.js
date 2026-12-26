/**
 * Public catalog + pre-order with payment proof
 */
(function () {
  let products = [];
  let selectedProduct = null;
  let proofData = null;

  const elCatalog = Utils.qs('#catalog');
  const elDate = Utils.qs('#filter-date');
  const elQ = Utils.qs('#filter-q');

  if (elDate) elDate.value = Utils.today();

  async function load() {
    elCatalog.innerHTML = '<div class="empty" style="grid-column:1/-1;">Memuat...</div>';
    const date = elDate ? elDate.value : Utils.today();
    const res = await Api.products({ date, all: 'false' });
    if (!res.ok) {
      elCatalog.innerHTML = '<div class="empty" style="grid-column:1/-1;">Gagal memuat. Coba Refresh.</div>';
      return;
    }
    products = res.products || [];
    render();
  }

  function render() {
    const q = (elQ && elQ.value || '').toLowerCase().trim();
    let list = products;
    if (q) {
      list = list.filter(p =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.supplier_name || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    }
    if (!list.length) {
      const d = elDate ? elDate.value : '';
      elCatalog.innerHTML = '<div class="empty" style="grid-column:1/-1;text-align:center;padding:2rem 1rem;">'
        + '<p><strong>Belum ada produk untuk tanggal ini' + (d ? ' (' + d + ')' : '') + '.</strong></p>'
        + '<p style="font-size:0.9rem;max-width:420px;margin:0.5rem auto;color:var(--muted);">'
        + 'Produk harus disetujui admin dulu. Pastikan tanggal pasar sama, lalu Refresh.'
        + '</p></div>';
      return;
    }
    elCatalog.innerHTML = list.map(p => {
      const remaining = p.remaining != null ? p.remaining : ((Number(p.qty_approved)||0) - (Number(p.qty_sold)||0));
      const price = Number(p.price) || 10000;
      const orig = Number(p.original_price) || price;
      const dropped = price < orig;
      const soldOut = remaining <= 0;
      const img = Utils.driveImgUrl(p.photo_url || p.photo_file_id);
      const badges = [
        dropped ? '<span class="badge badge-danger">Turun Harga</span>' : '',
        soldOut ? '<span class="badge badge-soldout">Habis</span>' : ''
      ].filter(Boolean).join(' ');
      return `
        <article class="card">
          <img class="card-img" src="${img}" alt="${Utils.escapeHtml(p.name)}" loading="lazy"
            onerror="this.onerror=null;this.src='assets/placeholder.svg'" />
          <div class="card-body">
            <div class="card-title">${Utils.escapeHtml(p.name)}</div>
            <div class="card-meta">
              ${Utils.escapeHtml(p.supplier_name || 'Penitip')} · Sisa ${Math.max(0, remaining)}
              ${badges}
            </div>
            <div class="price-row">
              <div>
                <span class="price ${dropped ? 'dropped' : ''}">${Utils.formatRp(price)}</span>
                ${dropped ? `<small style="text-decoration:line-through;color:var(--muted);margin-left:0.35rem;">${Utils.formatRp(orig)}</small>` : ''}
              </div>
              <div style="display:flex;gap:0.35rem;align-items:center;">
                <button type="button" class="btn-icon" data-info="${p.id}" title="Info detail">ℹ</button>
                ${soldOut
                  ? '<button type="button" class="btn btn-sm" disabled style="opacity:0.6;">Habis</button>'
                  : `<button type="button" class="btn btn-primary btn-sm" data-id="${p.id}">Pre-Order</button>`}
              </div>
            </div>
          </div>
        </article>`;
    }).join('');

    Utils.qsa('[data-id]', elCatalog).forEach(btn => {
      btn.addEventListener('click', () => openPreOrder(btn.dataset.id));
    });
    Utils.qsa('[data-info]', elCatalog).forEach(btn => {
      btn.addEventListener('click', () => openInfo(btn.dataset.info));
    });
  }

  function openInfo(id) {
    const p = products.find(x => x.id === id);
    if (!p) return;
    const remaining = p.remaining != null ? p.remaining : ((Number(p.qty_approved)||0)-(Number(p.qty_sold)||0));
    const approved = Number(p.qty_approved) || 0;
    const sold = Number(p.qty_sold) || 0;
    Utils.qs('#info-title').textContent = p.name;
    Utils.qs('#info-body').innerHTML = `
      <p><strong>Penitip:</strong> ${Utils.escapeHtml(p.supplier_name || '-')}</p>
      <p><strong>Deskripsi:</strong> ${Utils.escapeHtml(p.description || 'Tidak ada deskripsi')}</p>
      <p><strong>Stok awal (disetujui):</strong> ${approved} kemasan</p>
      <p><strong>Sudah laku (hingga kini):</strong> ${sold} kemasan</p>
      <p><strong>Sisa:</strong> ${Math.max(0, remaining)} kemasan</p>
      <p><strong>Tanggal pasar:</strong> ${Utils.formatDate(p.sale_date)}</p>
      <p><strong>Terakhir di-update:</strong> ${Utils.formatDate(p.updated_at)} ${Utils.formatTime(p.updated_at)}</p>
      <p class="hint">Waktu update/approve menunjukkan seberapa segar data stok produk ini.</p>
    `;
    Utils.qs('#modal-info').classList.add('show');
  }
  window.closeInfo = function () {
    Utils.qs('#modal-info').classList.remove('show');
  };

  function openPreOrder(id) {
    selectedProduct = products.find(p => p.id === id);
    if (!selectedProduct) return;
    proofData = null;
    const price = Number(selectedProduct.price) || 10000;
    Utils.qs('#po-product-name').textContent = selectedProduct.name;
    Utils.qs('#po-unit-price').textContent = Utils.formatRp(price);
    Utils.qs('#po-qty').value = 1;
    updatePoTotal();
    Utils.qs('#po-name').value = '';
    Utils.qs('#po-phone').value = '';
    Utils.qs('#po-proof').value = '';
    const prev = Utils.qs('#po-proof-preview');
    if (prev) { prev.style.display = 'none'; prev.removeAttribute('src'); }
    // payment from server (fallback CONFIG)
    fillPaymentUI();
    Utils.qs('#modal-preorder').classList.add('show');
  }

  function updatePoTotal() {
    if (!selectedProduct) return;
    const qty = Number(Utils.qs('#po-qty').value) || 1;
    const price = Number(selectedProduct.price) || 10000;
    Utils.qs('#po-total').textContent = Utils.formatRp(qty * price);
  }

  window.closeModal = function () {
    Utils.qs('#modal-preorder').classList.remove('show');
    selectedProduct = null;
  };

  Utils.qs('#po-qty')?.addEventListener('input', updatePoTotal);

  Utils.qs('#po-proof')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      Utils.toast('Mengompres bukti...', 'info', 1500);
      proofData = await Utils.resizeImage(file, { maxBytes: 100 * 1024, hardMax: 500 * 1024, maxWidth: 1000, maxHeight: 1000 });
      const prev = Utils.qs('#po-proof-preview');
      if (prev) { prev.src = proofData; prev.style.display = 'block'; }
      Utils.toast('Bukti siap diunggah', 'success');
    } catch (err) {
      proofData = null;
      Utils.toast(err.message || 'Gagal proses gambar', 'error');
      e.target.value = '';
    }
  });

  Utils.qs('#btn-po-submit')?.addEventListener('click', async () => {
    if (!selectedProduct) return;
    const name = Utils.qs('#po-name').value.trim();
    const phone = Utils.normalizePhoneInput(Utils.qs('#po-phone').value);
    const qty = Number(Utils.qs('#po-qty').value) || 1;
    const pay = Utils.qs('#po-pay').value;
    if (!name || !phone) { Utils.toast('Isi nama dan nomor HP/WA', 'error'); return; }
    if (!proofData) { Utils.toast('Upload bukti transfer dulu', 'error'); return; }

    Utils.showSaving(0, 'Menyiapkan data...');
    let proof_url = '', proof_file_id = '';
    const up = await Api.upload(proofData);
    if (!up.ok) {
      Utils.hideSaving();
      Utils.toast(up.error || 'Upload bukti gagal', 'error');
      return;
    }
    proof_url = up.url;
    proof_file_id = up.fileId || '';

    const res = await Utils.backgroundSave(
      () => Api.preOrder({
        product_id: selectedProduct.id,
        buyer_name: name,
        buyer_phone: phone,
        qty,
        payment_method: pay,
        payment_proof_url: proof_url,
        payment_proof_file_id: proof_file_id
      }),
      'Pre-order terkirim! Admin akan verifikasi pembayaran.'
    );
    if (res && res.ok) closeModal();
  });

  Utils.qs('#btn-refresh')?.addEventListener('click', () => {
    Utils.toast('Memuat ulang...', 'info', 1500);
    load();
  });
  elDate?.addEventListener('change', load);
  elQ?.addEventListener('input', Utils.debounce(render, 250));

  Utils.qs('#btn-store-profile')?.addEventListener('click', () => {
    const box = Utils.qs('#store-profile-box');
    if (!box) return;
    box.style.display = box.style.display === 'none' ? 'block' : 'none';
    if (box.style.display !== 'none' && !box.dataset.loaded) {
      loadStoreProfile();
      box.dataset.loaded = '1';
    }
  });

  let paymentCache = null;
  async function fillPaymentUI() {
    if (!paymentCache) {
      try {
        const res = await Api.paymentSettings();
        if (res.ok && res.payment) paymentCache = res.payment;
      } catch (_) {}
      if (!paymentCache && CONFIG.PAYMENT) {
        paymentCache = {
          qris_url: CONFIG.PAYMENT.qris_image,
          dana: CONFIG.PAYMENT.dana,
          gopay: CONFIG.PAYMENT.gopay
        };
      }
    }
    const pay = paymentCache || {};
    const qris = Utils.qs('#po-qris');
    if (qris && pay.qris_url) {
      qris.src = Utils.driveImgUrl(pay.qris_url);
      qris.style.display = 'block';
    }
    const dl = Utils.qs('#po-qris-dl');
    if (dl && pay.qris_url) { dl.href = pay.qris_url; }
    if (Utils.qs('#po-dana')) Utils.qs('#po-dana').textContent = pay.dana || '-';
    if (Utils.qs('#po-gopay')) Utils.qs('#po-gopay').textContent = pay.gopay || '-';
  }

  // store profile photos gallery
  async function loadStoreProfile() {
    const box = Utils.qs('#store-profile-box');
    if (!box) return;
    try {
      const res = await Api.storeProfile();
      if (!res.ok || !res.profiles || !res.profiles.length) {
        box.innerHTML = '<p class="hint" style="text-align:center;">Profil toko belum diisi admin.</p>';
        return;
      }
      const p = res.profiles[0];
      let photos = [];
      try {
        if (p.photos_json) photos = JSON.parse(p.photos_json) || [];
        else if (p.photo_url) photos = [{ url: p.photo_url }];
      } catch (_) {}
      const gallery = photos.length
        ? '<div class="photo-grid" style="margin:0.75rem 0;">' + photos.map(ph =>
            `<div class="photo-item"><img src="${Utils.driveImgUrl(ph.url || ph.fileId)}" alt="Lokasi toko" loading="lazy" /></div>`
          ).join('') + '</div>'
        : '';
      box.innerHTML = `
        <div class="store-card">
          <h3>${Utils.escapeHtml(p.title || 'Toko Merona 10rb')}</h3>
          <p><strong>Jam buka:</strong> ${Utils.escapeHtml(p.open_hours || '06.00–12.00 WIB')}</p>
          <p><strong>Alamat:</strong> ${Utils.escapeHtml(p.address || '-')}</p>
          <p>${Utils.escapeHtml(p.area_desc || '')}</p>
          <p><strong>Sekitar:</strong> ${Utils.escapeHtml(p.nearby || '-')}</p>
          <p><strong>Lalu lintas:</strong> ${Utils.escapeHtml(p.traffic_note || '-')}</p>
          ${gallery}
          ${p.maps_url ? `<p><a class="maps-link" href="${Utils.escapeHtml(p.maps_url)}" target="_blank" rel="noopener">Buka Google Maps</a></p>` : ''}
        </div>`;
    } catch (_) {
      box.innerHTML = '';
    }
  }

  load();
  fillPaymentUI();
})();
