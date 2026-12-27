/**
 * Public catalog + pre-order with payment proof
 * + Load more ("Tampilkan lagi") agar katalog ringan
 */
(function () {
  let products = [];
  let selectedProduct = null;
  let proofData = null;
  let visibleCount = 12; // ~1 layar
  const PAGE_SIZE = 12;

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
    visibleCount = PAGE_SIZE;
    render(true);
  }

  function getFilteredList() {
    const q = (elQ && elQ.value || '').toLowerCase().trim();
    let list = products;
    if (q) {
      list = list.filter(p =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.supplier_name || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    }
    return list;
  }

  function render(reset) {
    if (reset) visibleCount = PAGE_SIZE;
    const list = getFilteredList();

    if (!list.length) {
      const d = elDate ? elDate.value : '';
      elCatalog.innerHTML = '<div class="empty" style="grid-column:1/-1;text-align:center;padding:2rem 1rem;">'
        + '<p><strong>Belum ada produk untuk tanggal ini' + (d ? ' (' + d + ')' : '') + '.</strong></p>'
        + '<p style="font-size:0.9rem;max-width:420px;margin:0.5rem auto;color:var(--muted);">'
        + 'Klik tanggal di atas pindahkan ke hari besok atau lusa biasanya sudah ada rencana produk yg akan dipasarkan dan lokasi toko-nya.'
        + '</p></div>';
      return;
    }

    const show = list.slice(0, visibleCount);
    const remaining = list.length - show.length;

    elCatalog.innerHTML = show.map(p => {
      const isPending = p.status === 'pending';
      const remainingStock = p.remaining != null ? p.remaining : ((Number(p.qty_approved)||0) - (Number(p.qty_sold)||0));
      const price = Number(p.price) || 10000;
      const orig = Number(p.original_price) || price;
      const dropped = price < orig;
      const soldOut = !isPending && remainingStock <= 0;
      // check if this is a restock (newer product with same name+supplier that still has older stock)
      const isNew = !isPending && products.some(other =>
        other.id !== p.id && other.name === p.name && other.supplier_id === p.supplier_id &&
        (other.remaining || 0) > 0 && String(other.created_at||'') < String(p.created_at||'')
      );
      const img = Utils.driveImgUrl(p.photo_url || p.photo_file_id, 'w400');
      const badges = [
        dropped ? '<span class="badge badge-danger">Turun Harga</span>' : '',
        soldOut ? '<span class="badge badge-soldout">Habis</span>' : '',
        isPending ? '<span class="badge badge-warning">Menunggu</span>' : ''
      ].filter(Boolean).join(' ');
      return `
        <article class="card product-card">
          <div class="card-img-wrap">
            ${isNew ? '<span class="badge-new">NEW</span>' : ''}
            <img class="card-img" src="${img}" alt="${Utils.escapeHtml(p.name)}" loading="lazy"
              onerror="this.onerror=null;this.src='assets/placeholder.svg'" />
            ${soldOut || isPending ? '' : `<button type="button" class="btn btn-outline btn-sm cart-overlay" data-cart="${p.id}" title="Tambah ke keranjang">🛒</button>`}
          </div>
          <div class="card-body">
            <div class="card-title-row">
              <div class="card-title">${Utils.escapeHtml(p.name)}</div>
              <button type="button" class="btn-icon ${isPending ? 'btn-icon-warning' : ''}" data-info="${p.id}" title="Info detail">ℹ</button>
            </div>
            <div class="card-meta">
              ${Utils.escapeHtml(p.supplier_name || 'Penitip')} · Sisa ${isPending ? (p.qty_planned||0) : Math.max(0, remainingStock)}
              ${badges}
            </div>
            <div class="price-row">
              <div>
                <span class="price ${dropped ? 'dropped' : ''}">${Utils.formatRp(price)}</span>
                ${dropped ? `<small style="text-decoration:line-through;color:var(--muted);margin-left:0.35rem;">${Utils.formatRp(orig)}</small>` : ''}
              </div>
              <div>
                ${isPending
                  ? '<button type="button" class="btn btn-sm" disabled style="opacity:0.5;background:#e5e7eb;color:#6b7280;">Pre-Order</button>'
                  : soldOut
                    ? '<button type="button" class="btn btn-sm" disabled style="opacity:0.6;">Habis</button>'
                    : `<button type="button" class="btn btn-primary btn-sm" data-id="${p.id}">Pre-Order</button>`}
              </div>
            </div>
          </div>
        </article>`;
    }).join('') + (remaining > 0
      ? `<div style="grid-column:1/-1;text-align:center;padding:1.25rem 0 0.5rem;">
           <button type="button" id="btn-load-more" class="btn btn-outline">
             Tampilkan lagi (${remaining} tersisa)
           </button>
           <p class="hint" style="margin-top:0.5rem;">Menampilkan ${show.length} dari ${list.length} produk</p>
         </div>`
      : (list.length > PAGE_SIZE
          ? `<div style="grid-column:1/-1;text-align:center;padding:0.75rem 0;"><p class="hint">Semua ${list.length} produk ditampilkan</p></div>`
          : ''));

    Utils.qsa('[data-id]', elCatalog).forEach(btn => {
      btn.addEventListener('click', () => openPreOrder(btn.dataset.id));
    });
    Utils.qsa('[data-info]', elCatalog).forEach(btn => {
      btn.addEventListener('click', () => openInfo(btn.dataset.info));
    });
    Utils.qsa('[data-cart]', elCatalog).forEach(btn => {
      btn.addEventListener('click', () => {
        const p = products.find(x => x.id === btn.dataset.cart);
        if (!p) return;
        Cart.add(p, 1);
        updateCartBadge();
        Utils.toast(p.name + ' masuk keranjang', 'success', 1800);
      });
    });

    Utils.qs('#btn-load-more')?.addEventListener('click', () => {
      visibleCount += PAGE_SIZE;
      render(false);
      // scroll sedikit ke tombol agar UX lebih nyaman
      const btn = Utils.qs('#btn-load-more');
      if (btn) btn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  function updateCartBadge() {
    const el = Utils.qs('#cart-count');
    if (!el) return;
    const n = Cart.count();
    el.textContent = String(n);
    el.style.display = n > 0 ? 'inline-flex' : 'none';
  }

  function renderCartModal() {
    const list = Cart.list();
    const box = Utils.qs('#cart-list');
    const totalEl = Utils.qs('#cart-total');
    if (!box) return;
    if (!list.length) {
      box.innerHTML = '<p class="hint" style="text-align:center;">Keranjang kosong. Tambah produk lewat ikon 🛒 di kartu.</p>';
      if (totalEl) totalEl.textContent = Utils.formatRp(0);
      Utils.qs('#cart-checkout-form').style.display = 'none';
      return;
    }
    box.innerHTML = list.map(it => `
      <div class="cart-row">
        <div class="cart-row-info">
          <strong>${Utils.escapeHtml(it.name)}</strong>
          <span class="hint">${Utils.formatRp(it.price)} × </span>
          <input type="number" min="1" value="${it.qty}" data-cqty="${it.productId}" class="form-control cart-qty" />
        </div>
        <div class="cart-row-actions">
          <span>${Utils.formatRp((it.price||0)*(it.qty||0))}</span>
          <button type="button" class="btn btn-sm btn-outline" data-crm="${it.productId}">Hapus</button>
        </div>
      </div>`).join('');
    if (totalEl) totalEl.textContent = Utils.formatRp(Cart.total());
    Utils.qsa('[data-cqty]', box).forEach(inp => {
      inp.addEventListener('change', () => {
        Cart.setQty(inp.dataset.cqty, inp.value);
        renderCartModal();
        updateCartBadge();
      });
    });
    Utils.qsa('[data-crm]', box).forEach(btn => {
      btn.addEventListener('click', () => {
        Cart.remove(btn.dataset.crm);
        renderCartModal();
        updateCartBadge();
      });
    });
  }

  let cartProofData = null;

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
      <p><strong>Stok awal (disetujui):</strong> ${approved} kemasan ${p.status === 'pending' ? '<span class="badge badge-warning">BELUM DI-APPROVE</span> ' + (p.qty_planned || 0) + ' kemasan' : ''}</p>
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
  // Reset pagination saat keyword berubah
  elQ?.addEventListener('input', Utils.debounce(() => render(true), 250));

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


  // Cart UI
  Utils.qs('#btn-cart')?.addEventListener('click', () => {
    renderCartModal();
    fillPaymentUI();
    const pay = paymentCache || {};
    if (Utils.qs('#cart-dana')) Utils.qs('#cart-dana').textContent = pay.dana || '-';
    if (Utils.qs('#cart-gopay')) Utils.qs('#cart-gopay').textContent = pay.gopay || '-';
    const q = Utils.qs('#cart-qris');
    if (q && pay.qris_url) { q.src = Utils.driveImgUrl(pay.qris_url); q.style.display = 'block'; }
    const dl = Utils.qs('#cart-qris-dl');
    if (dl && pay.qris_url) dl.href = pay.qris_url;
    Utils.qs('#modal-cart')?.classList.add('show');
  });
  Utils.qs('#btn-cart-clear')?.addEventListener('click', () => {
    Cart.clear();
    renderCartModal();
    updateCartBadge();
  });
  Utils.qs('#btn-cart-checkout')?.addEventListener('click', () => {
    if (!Cart.list().length) { Utils.toast('Keranjang kosong', 'error'); return; }
    Utils.qs('#cart-checkout-form').style.display = 'block';
  });
  Utils.qs('#cart-proof')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      cartProofData = await Utils.resizeImage(file);
      const prev = Utils.qs('#cart-proof-preview');
      if (prev) { prev.src = cartProofData; prev.style.display = 'block'; }
    } catch (err) { Utils.toast(err.message, 'error'); }
  });
  Utils.qs('#btn-cart-submit')?.addEventListener('click', async () => {
    const items = Cart.list();
    if (!items.length) return;
    const name = Utils.qs('#cart-name')?.value.trim();
    const phone = Utils.normalizePhoneInput(Utils.qs('#cart-phone')?.value || '');
    const method = Utils.qs('#cart-pay')?.value || 'QRIS';
    if (!name || !phone) { Utils.toast('Isi nama & nomor WA', 'error'); return; }
    if (!cartProofData) { Utils.toast('Unggah bukti transfer', 'error'); return; }
    Utils.showSaving(0, 'Mengirim pre-order...');
    let ok = 0, fail = 0;
    for (const it of items) {
      Utils.showSaving(0, 'Pre-order: ' + (it.name || '') + '...');
      try {
        const res = await Api.preOrder({
          product_id: it.productId,
          buyer_name: name,
          buyer_phone: phone,
          qty: it.qty,
          payment_method: method,
          payment_proof_base64: cartProofData
        });
        if (res.ok) ok++; else fail++;
      } catch (_) { fail++; }
    }
    Utils.hideSaving();
    if (ok) {
      Cart.clear();
      updateCartBadge();
      Utils.qs('#modal-cart')?.classList.remove('show');
      cartProofData = null;
      // Tampilkan konfirmasi ke pembeli
      const box = Utils.qs('#po-success-body');
      if (box) {
        // ambil nomor admin dari payment settings
        let adminWa = '';
        try {
          const pay = await Api.call('paymentsettings');
          if (pay && pay.ok && pay.payment && pay.payment.admin_wa) adminWa = pay.payment.admin_wa;
        } catch (_) {}
        const waLink = adminWa ? ('https://wa.me/62' + adminWa.replace(/^0/, '').replace(/\D/g, '')) : '';
        box.innerHTML = '<p style="font-size:1.05rem;margin:0 0 0.75rem;"><strong>Pre-order berhasil dikirim!</strong></p>' +
          '<p>Pesanan Anda sudah disampaikan ke toko. Toko akan mengecek bukti transfer.</p>' +
          '<p>Setelah pembayaran diverifikasi, toko akan mengirimkan <strong>struk pengambilan</strong> ke WhatsApp Anda untuk pengambilan barang di toko.</p>' +
          (waLink ? '<p style="margin-top:0.75rem;">Jika belum menerima struk, hubungi admin toko:<br><a href="' + waLink + '" target="_blank" rel="noopener" class="btn btn-outline btn-sm" style="margin-top:0.35rem;">📱 WA Admin (' + Utils.escapeHtml(adminWa) + ')</a></p>' : '') +
          '<p class="hint" style="margin-top:0.75rem;">Silakan pantau WhatsApp Anda.</p>';
      }
      const modal = Utils.qs('#modal-po-success');
      if (modal) modal.classList.add('show');
      load();
    } else {
      Utils.toast('Gagal mengirim pre-order', 'error');
    }
  });

  updateCartBadge();

  load();
  fillPaymentUI();
})();
