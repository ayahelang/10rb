/**
 * Public catalog logic
 */
(function () {
  let products = [];
  let selectedProduct = null;

  const elCatalog = Utils.qs('#catalog');
  const elDate = Utils.qs('#filter-date');
  const elQ = Utils.qs('#filter-q');

  if (elDate) elDate.value = Utils.today();

  async function load() {
    elCatalog.innerHTML = '<div class="empty">Memuat...</div>';
    const date = elDate ? elDate.value : Utils.today();
    const res = await Api.products({ date, all: 'false' });
    if (!res.ok) {
      elCatalog.innerHTML = '<div class="empty">Gagal memuat. Coba Refresh.</div>';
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
        + 'Produk baru harus disetujui admin toko dulu sebelum tampil di katalog. '
        + 'Pastikan tanggal pasar produk sama dengan tanggal yang dipilih, lalu klik Refresh.'
        + '</p></div>';
      return;
    }
    elCatalog.innerHTML = list.map(p => {
      const remaining = p.remaining != null ? p.remaining : ((Number(p.qty_approved)||0) - (Number(p.qty_sold)||0));
      const price = Number(p.price) || 10000;
      const orig = Number(p.original_price) || price;
      const dropped = price < orig;
      const soldOut = remaining <= 0;
      const img = p.photo_url || 'assets/placeholder.svg';
      const badges = [
        dropped ? '<span class="badge badge-danger">Turun Harga</span>' : '',
        soldOut ? '<span class="badge badge-soldout">Habis</span>' : ''
      ].filter(Boolean).join(' ');
      return `
        <article class="card">
          <img class="card-img" src="${img}" alt="${escapeHtml(p.name)}" loading="lazy" onerror="this.src='assets/placeholder.svg'" />
          <div class="card-body">
            <div class="card-title">${escapeHtml(p.name)}</div>
            <div class="card-meta">
              ${escapeHtml(p.supplier_name || 'Penitip')} · Sisa ${Math.max(0, remaining)}
              ${badges}
            </div>
            <div class="price-row">
              <div>
                <span class="price ${dropped ? 'dropped' : ''}">${Utils.formatRp(price)}</span>
                ${dropped ? `<small style="text-decoration:line-through;color:var(--muted);margin-left:0.35rem;">${Utils.formatRp(orig)}</small>` : ''}
              </div>
              ${soldOut
                ? '<button type="button" class="btn btn-sm" disabled style="opacity:0.6;">Habis</button>'
                : `<button type="button" class="btn btn-primary btn-sm" data-id="${p.id}">Pre-Order</button>`}
            </div>
          </div>
        </article>`;
    }).join('');

    Utils.qsa('[data-id]', elCatalog).forEach(btn => {
      btn.addEventListener('click', () => openPreOrder(btn.dataset.id));
    });
  }

  function escapeHtml(s) {
    const d = document.createElement('div');
    d.textContent = s || '';
    return d.innerHTML;
  }

  function openPreOrder(id) {
    selectedProduct = products.find(p => p.id === id);
    if (!selectedProduct) return;
    Utils.qs('#po-product-name').textContent = selectedProduct.name + ' — ' + Utils.formatRp(selectedProduct.price);
    Utils.qs('#modal-preorder').classList.add('show');
  }

  window.closeModal = function () {
    Utils.qs('#modal-preorder').classList.remove('show');
    selectedProduct = null;
  };

  Utils.qs('#btn-po-submit')?.addEventListener('click', async () => {
    if (!selectedProduct) return;
    const name = Utils.qs('#po-name').value.trim();
    const phone = Utils.qs('#po-phone').value.trim();
    const qty = Number(Utils.qs('#po-qty').value) || 1;
    const pay = Utils.qs('#po-pay').value;
    if (!name || !phone) {
      Utils.toast('Isi nama dan nomor HP', 'error');
      return;
    }
    const res = await Utils.backgroundSave(
      () => Api.preOrder({
        product_id: selectedProduct.id,
        buyer_name: name,
        buyer_phone: phone,
        qty,
        payment_method: pay
      }),
      'Pre-order terkirim! Admin akan hubungi Anda.'
    );
    if (res && res.ok) closeModal();
  });

  Utils.qs('#btn-refresh')?.addEventListener('click', () => {
    Utils.toast('Memuat ulang...', 'info', 1500);
    load();
  });
  elDate?.addEventListener('change', load);
  elQ?.addEventListener('input', Utils.debounce(render, 250));

  // initial
  load();
})();
