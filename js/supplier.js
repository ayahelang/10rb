/**
 * Supplier / Penitip panel
 */
(function () {
  let user = null;
  let products = [];
  let filteredProducts = [];
  let sales = [];
  let filteredSales = [];
  let photoData = null;
  let photoFileId = null;
  let priceTarget = null;
  let sortKey = 'created_at', sortDir = 'desc';
  let salesSortKey = 'sold_at', salesSortDir = 'desc';

  async function ensureAuth() {
    if (!Api.token) { location.href = 'login.html'; return false; }
    const res = await Api.me();
    if (!res.ok || !res.user || res.user.role !== 'supplier') {
      Api.setToken(null); location.href = 'login.html'; return false;
    }
    user = res.user;
    Utils.qs('#user-name').textContent = user.name || user.username;
    Utils.enablePasswordToggles();
    return true;
  }

  async function loadStats() {
    const res = await Api.stats();
    if (res.ok && res.stats) {
      Utils.qs('#st-sold').textContent = res.stats.totalSold || 0;
      Utils.qs('#st-profit').textContent = Utils.formatRp(res.stats.totalProfit || 0);
      const netEl = Utils.qs('#st-net');
      if (netEl) {
        if (res.stats.totalNet != null) netEl.textContent = Utils.formatRp(res.stats.totalNet);
        else netEl.textContent = 'Isi modal';
      }
      Utils.qs('#st-remain').textContent = res.stats.remaining || 0;
    }
  }

  async function loadProducts() {
    const res = await Api.myProducts();
    if (!res.ok) {
      Utils.qs('#product-tbody').innerHTML = '<tr><td colspan="9">Gagal memuat</td></tr>';
      return;
    }
    products = (res.products || []).map(p => Object.assign({}, p, {
      remaining: (Number(p.qty_approved) || 0) - (Number(p.qty_sold) || 0),
      qty_planned: Number(p.qty_planned) || 0,
      qty_approved: Number(p.qty_approved) || 0,
      qty_sold: Number(p.qty_sold) || 0,
      price: Number(p.price) || 10000
    }));
    applyProductFilter();
  }

  function applyProductFilter() {
    const q = (Utils.qs('#prod-search')?.value || '').toLowerCase().trim();
    const st = Utils.qs('#prod-status')?.value || '';
    const dt = Utils.qs('#prod-date')?.value || '';
    filteredProducts = products.filter(p => {
      if (st && p.status !== st) return false;
      if (dt && p.sale_date !== dt) return false;
      if (q && !(
        (p.name || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      )) return false;
      return true;
    });
    filteredProducts = Utils.sortBy(filteredProducts, sortKey, sortDir);
    renderProducts();
  }

  function renderProducts() {
    const tbody = Utils.qs('#product-tbody');
    if (!filteredProducts.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty">Tidak ada produk</td></tr>';
      return;
    }
    tbody.innerHTML = filteredProducts.map(p => {
      const remain = p.remaining;
      const statusBadge = {
        pending: '<span class="badge badge-warning">Menunggu</span>',
        approved: '<span class="badge badge-success">Disetujui</span>',
        partial: '<span class="badge badge-info">Sebagian</span>',
        rejected: '<span class="badge badge-danger">Ditolak</span>'
      }[p.status] || p.status;
      const canDrop = (p.status === 'approved' || p.status === 'partial') && remain > 0;
      const canPrint = p.status === 'approved' || p.status === 'partial';
      const youGet = p.price - 1000;
      const cost = (p.has_cost || (p.cost_price !== undefined && p.cost_price !== '')) ? Number(p.cost_price) : null;
      const img = Utils.driveImgUrl(p.photo_url || p.photo_file_id);
      return `<tr>
        <td>
          <div class="product-cell">
            <img class="thumb" src="${img}" alt="" loading="lazy" onerror="this.src='assets/placeholder.svg'" />
            <div>
              <strong>${Utils.escapeHtml(p.name)}</strong>
              <br><small style="color:var(--muted)">${Utils.escapeHtml(p.barcode || '')}</small>
              ${cost != null ? `<br><small style="color:#065f46;">Modal ${Utils.formatRp(cost)}${p.net_profit != null ? ' · Bersih ' + Utils.formatRp(p.net_profit) : ''}</small>` : ''}
            </div>
          </div>
        </td>
        <td>${Utils.formatDate(p.sale_date)}</td>
        <td>${p.qty_planned}</td>
        <td>${p.qty_approved}</td>
        <td>${p.qty_sold}</td>
        <td><strong>${remain}</strong></td>
        <td>${Utils.formatRp(p.price)}<br><small style="color:var(--muted)">Anda ${Utils.formatRp(youGet)}</small></td>
        <td>${statusBadge}</td>
        <td class="no-print" style="white-space:nowrap;">
          ${(remain <= 2 && (p.status === 'approved' || p.status === 'partial'))
            ? `<button type="button" class="btn btn-sm btn-primary" data-restock="${p.id}">Restock</button>`
            : `<button type="button" class="btn btn-sm btn-outline" data-edit="${p.id}">Edit</button>`}
          <button type="button" class="btn btn-sm btn-outline" data-cost="${p.id}">Modal</button>
          ${canDrop ? `<button type="button" class="btn btn-sm btn-outline" data-drop="${p.id}">Turun Harga</button>` : ''}
          ${canPrint ? `<button type="button" class="btn btn-sm btn-primary" data-print="${p.id}">Cetak</button>` : ''}
          <button type="button" class="btn btn-sm btn-outline" data-del="${p.id}" style="color:var(--danger);">Hapus</button>
        </td>
      </tr>`;
    }).join('');

    Utils.qsa('[data-edit]').forEach(b => b.addEventListener('click', () => openEdit(b.dataset.edit)));
    Utils.qsa('[data-restock]').forEach(b => b.addEventListener('click', () => openRestock(b.dataset.restock)));
    Utils.qsa('[data-drop]').forEach(b => b.addEventListener('click', () => openPriceDrop(b.dataset.drop)));
    Utils.qsa('[data-print]').forEach(b => b.addEventListener('click', () => printProof(b.dataset.print)));
    Utils.qsa('[data-cost]').forEach(b => b.addEventListener('click', () => editCost(b.dataset.cost)));
    Utils.qsa('[data-del]').forEach(b => b.addEventListener('click', () => delProduct(b.dataset.del)));
    calcPotential();
  }

  async function editCost(id) {
    const p = products.find(x => x.id === id);
    if (!p) return;
    const val = prompt('Harga modal per kemasan (rahasia, admin tidak melihat).\nKosongkan untuk hapus:', p.cost_price || '');
    if (val === null) return;
    const res = await Utils.backgroundSave(
      () => Api.updateProduct({ id, cost_price: val === '' ? '' : Number(val) }),
      'Harga modal disimpan'
    );
    if (res && res.ok) { loadProducts(); loadStats(); }
  }

  async function delProduct(id) {
    if (!confirm('Hapus produk ini? Foto di Drive juga akan dihapus.')) return;
    const res = await Utils.backgroundSave(() => Api.deleteProduct(id), 'Produk dihapus');
    if (res && res.ok) { loadProducts(); loadStats(); }
  }

  function openPriceDrop(id) {
    priceTarget = products.find(p => p.id === id);
    if (!priceTarget) return;
    Utils.qs('#pd-name').textContent = priceTarget.name + ' (saat ini ' + Utils.formatRp(priceTarget.price) + ')';
    Utils.qs('#pd-price').value = Math.max(1000, Number(priceTarget.price) - 1000);
    Utils.qs('#modal-price').classList.add('show');
  }
  window.closePriceModal = function () {
    Utils.qs('#modal-price').classList.remove('show');
    priceTarget = null;
  };
  Utils.qs('#btn-pd-ok')?.addEventListener('click', async () => {
    if (!priceTarget) return;
    const price = Number(Utils.qs('#pd-price').value);
    if (price < 1000) { Utils.toast('Minimal Rp1.000', 'error'); return; }
    const res = await Utils.backgroundSave(
      () => Api.priceDrop({ id: priceTarget.id, price }),
      'Harga diturunkan'
    );
    if (res && res.ok) { closePriceModal(); loadProducts(); loadStats(); }
  });

  function printProof(id) {
    const p = products.find(x => x.id === id);
    if (!p) return;
    const remain = p.remaining;
    const sold = p.qty_sold;
    const price = p.price;
    const supplierGet = sold * (price - 1000);
    const cost = Number(p.cost_price) || 0;
    const net = cost > 0 ? sold * (price - 1000 - cost) : null;
    const area = Utils.qs('#print-area');
    area.style.display = 'block';
    area.innerHTML = `<div style="font-family:sans-serif;padding:1.5rem;max-width:400px;margin:0 auto;border:2px solid #e11d48;border-radius:12px;">
      <h2 style="color:#e11d48;text-align:center;">Bukti Approval</h2>
      <p style="text-align:center;font-size:0.9rem;color:#666;">Toko Merona 10rb</p>
      <hr style="margin:1rem 0;border:none;border-top:1px dashed #ccc;" />
      <p><strong>Penitip:</strong> ${Utils.escapeHtml(user.name)}</p>
      <p><strong>Produk:</strong> ${Utils.escapeHtml(p.name)}</p>
      <p><strong>Barcode:</strong> ${Utils.escapeHtml(p.barcode)}</p>
      <p><strong>Tgl pasar:</strong> ${Utils.formatDate(p.sale_date)}</p>
      <p><strong>Disetujui:</strong> ${p.qty_approved} · <strong>Terjual:</strong> ${sold} · <strong>Sisa:</strong> ${remain}</p>
      <p><strong>Harga jual pembeli:</strong> ${Utils.formatRp(price)}</p>
      <p><strong>Jasa titip toko:</strong> ${Utils.formatRp(1000)}/kemasan</p>
      <p style="font-size:1.1rem;margin-top:1rem;"><strong>Hak terima Anda:</strong> ${Utils.formatRp(supplierGet)}</p>
      ${net != null ? `<p style="color:#065f46;"><strong>Estimasi bersih:</strong> ${Utils.formatRp(net)}</p>` : ''}
      <p style="font-size:0.8rem;color:#666;margin-top:1.5rem;text-align:center;">Tunjukkan ke admin saat pengambilan uang.</p>
      <p style="font-size:0.75rem;color:#999;text-align:center;">${new Date().toLocaleString('id-ID')}</p>
    </div>`;
    window.print();
    setTimeout(() => { area.style.display = 'none'; }, 500);
  }

  // Create / Edit product
  Utils.qs('#btn-new-product')?.addEventListener('click', () => openEdit(null));


  function openRestock(id) {
    const p = filteredProducts.find(x => x.id === id) || myProducts.find(x => x.id === id);
    if (!p) return;
    // Open form as new product (clear id so it creates new)
    Utils.qs('#p-id').value = '';
    Utils.qs('#p-name').value = p.name || '';
    Utils.qs('#p-desc').value = p.description || '';
    Utils.qs('#p-qty').value = p.qty_planned || 1;
    Utils.qs('#p-price').value = p.price || 10000;
    Utils.qs('#p-date').value = Utils.today();
    Utils.qs('#p-cost').value = p.cost_price || '';
    const title = Utils.qs('#product-form-title');
    if (title) title.textContent = 'Restock: ' + (p.name || '');
    Utils.qs('#modal-product').classList.add('show');
    Utils.toast('Form restock. Simpan akan membuat produk baru.', 'info', 2000);
  }

  function calcPotential() {
    let omzet = 0, totalModal = 0;
    let approvedQty = 0, pendingQty = 0, approvedVar = 0, pendingVar = 0;
    (products || []).forEach(p => {
      const qty = Number(p.qty_planned) || Number(p.qty_approved) || 0;
      // Potongan konsinyasi tetap 1000, meski harga diturunkan
      const youGet = (Number(p.price) || 10000) - 1000;
      omzet += youGet * qty;
      const c = Number(p.cost_price) || 0;
      totalModal += c * qty;
      if (p.status === 'approved' || p.status === 'partial') { approvedQty += qty; approvedVar++; }
      else if (p.status === 'pending') { pendingQty += qty; pendingVar++; }
    });
    const elP = Utils.qs('#st-profit-net');
    const detail = Utils.qs('#st-profit-detail');
    const profit = omzet - totalModal;
    if (elP) elP.textContent = Utils.formatRp(profit);
    // overlay detail
    const box = Utils.qs('#st-profit-box');
    if (box && !box._bound) {
      box._bound = true;
      box.addEventListener('click', function() {
        const totalQty = approvedQty + pendingQty;
        const html =
          '<div style="font-size:1.1rem;line-height:1.6;">' +
          '<div style="margin-bottom:0.6rem;">Disetujui: <strong>' + approvedVar + '</strong> varian · ' + approvedQty + ' qty</div>' +
          '<div style="margin-bottom:0.6rem;">Menunggu: <strong>' + pendingVar + '</strong> varian · ' + pendingQty + ' qty</div>' +
          '<div style="margin:0.5rem 0 0.8rem;font-size:1.25rem;font-weight:800;color:var(--primary);">Total: ' + (approvedVar+pendingVar) + ' varian · ' + totalQty + ' qty</div>' +
          '<div style="margin-bottom:0.4rem;"><strong>Potensi Omzet:</strong> ' + Utils.formatRp(omzet) + '</div>' +
          '<div><strong>Total Modal:</strong> ' + Utils.formatRp(totalModal) + '</div>' +
          '</div>';
        showOverlay('Detail Potensi Profit', html);
      });
    }
  }

  function showOverlay(title, html) {
    let ov = document.getElementById('detail-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'detail-overlay';
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:1rem;';
      ov.innerHTML = '<div style="background:#fff;border-radius:12px;padding:1.5rem 1.75rem;max-width:420px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,0.2);"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;"><strong id="ov-title" style="font-size:1.15rem;"></strong><button type="button" id="ov-close" style="background:none;border:none;font-size:1.4rem;cursor:pointer;line-height:1;">&times;</button></div><div id="ov-body"></div></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', function(e) { if (e.target === ov || e.target.id === 'ov-close') ov.style.display = 'none'; });
    }
    document.getElementById('ov-title').textContent = title;
    document.getElementById('ov-body').innerHTML = html;
    ov.style.display = 'flex';
  }
  function openEdit(id) {
    const p = id ? products.find(x => x.id === id) : null;
    Utils.qs('#product-modal-title').textContent = p ? 'Edit Produk' : 'Ajukan Produk Baru';
    Utils.qs('#btn-product-submit').textContent = p ? 'Simpan Perubahan' : 'Ajukan';
    Utils.qs('#p-reapprove-hint').style.display = p ? 'block' : 'none';
    Utils.qs('#p-id').value = p ? p.id : '';
    Utils.qs('#p-name').value = p ? p.name : '';
    Utils.qs('#p-desc').value = p ? (p.description || '') : '';
    Utils.qs('#p-qty').value = p ? p.qty_planned : 10;
    Utils.qs('#p-date').value = p ? p.sale_date : Utils.today();
    Utils.qs('#p-price').value = p ? p.price : 10000;
    Utils.qs('#p-cost').value = p && p.cost_price ? p.cost_price : '';
    photoData = null;
    photoFileId = null;
    const prev = Utils.qs('#p-preview');
    if (p && p.photo_url) {
      prev.src = p.photo_url;
      prev.style.display = 'block';
    } else {
      prev.style.display = 'none';
      prev.removeAttribute('src');
    }
    Utils.qs('#p-photo').value = '';
    Utils.qs('#modal-product').classList.add('show');
  }
  window.closeProductModal = function () {
    Utils.qs('#modal-product').classList.remove('show');
  };

  Utils.qs('#p-photo')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      Utils.toast('Mengompres gambar...', 'info', 2000);
      photoData = await Utils.resizeImage(file);
      const prev = Utils.qs('#p-preview');
      prev.src = photoData;
      prev.style.display = 'block';
      Utils.toast('Gambar siap (~' + Math.round((photoData.length * 0.75) / 1024) + ' KB)', 'success');
    } catch (err) {
      photoData = null;
      Utils.toast(err.message || 'Gagal proses gambar', 'error');
      e.target.value = '';
    }
  });

  Utils.qs('#form-product')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = Utils.qs('#p-id').value;
    const name = Utils.qs('#p-name').value.trim();
    const description = Utils.qs('#p-desc').value.trim();
    const qty_planned = Number(Utils.qs('#p-qty').value) || 0;
    const sale_date = Utils.qs('#p-date').value;
    const price = Number(Utils.qs('#p-price').value) || 10000;
    const costRaw = Utils.qs('#p-cost').value;
    const cost_price = costRaw !== '' ? Number(costRaw) : '';
    if (!name || qty_planned < 1) { Utils.toast('Lengkapi nama dan jumlah', 'error'); return; }

    let photo_url, photo_file_id;
    if (photoData) {
      Utils.showSaving();
      const up = await Api.upload(photoData);
      if (up.ok) { photo_url = up.url; photo_file_id = up.fileId || ''; }
      else { Utils.hideSaving(); Utils.toast('Upload foto gagal', 'error'); }
    }

    if (id) {
      const payload = { id, name, description, qty_planned, sale_date, price, cost_price };
      if (photo_url !== undefined) { payload.photo_url = photo_url; payload.photo_file_id = photo_file_id; }
      const res = await Utils.backgroundSave(() => Api.updateProduct(payload), 'Disimpan');
      if (res && res.ok) {
        if (res.reapprove) Utils.toast('Perlu approval ulang admin', 'info', 4000);
        closeProductModal(); loadProducts(); loadStats();
      }
    } else {
      const res = await Utils.backgroundSave(
        () => Api.submitProduct({ name, description, qty_planned, sale_date, price, cost_price, photo_url: photo_url || '', photo_file_id: photo_file_id || '' }),
        'Produk diajukan, menunggu approval'
      );
      if (res && res.ok) { closeProductModal(); loadProducts(); loadStats(); }
    }
  });

  // Sales report
  async function loadSales(opts = {}) {
    const params = {};
    if (opts.date) params.date = opts.date;
    if (opts.all) { /* no date filter */ }
    else if (!opts.date && Utils.qs('#sales-date')?.value) params.date = Utils.qs('#sales-date').value;
    const res = await Api.mySales(params);
    if (!res.ok) {
      Utils.qs('#sales-tbody').innerHTML = '<tr><td colspan="6">Gagal memuat</td></tr>';
      return;
    }
    sales = res.sales || [];
    applySalesFilter();
  }

  function applySalesFilter() {
    const q = (Utils.qs('#sales-search')?.value || '').toLowerCase().trim();
    filteredSales = sales.filter(s => !q || (s.product_name || '').toLowerCase().includes(q));
    filteredSales = Utils.sortBy(filteredSales, salesSortKey, salesSortDir);
    const tbody = Utils.qs('#sales-tbody');
    if (!filteredSales.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty">Belum ada transaksi pada filter ini</td></tr>';
      return;
    }
    tbody.innerHTML = filteredSales.map(s => `<tr>
      <td>${Utils.formatDate(s.sold_at)} ${Utils.formatTime(s.sold_at)}</td>
      <td>${Utils.escapeHtml(s.product_name)}</td>
      <td>${s.qty}</td>
      <td>${Utils.formatRp(s.supplier_receive)}</td>
      <td>${Utils.escapeHtml(s.admin_name)}</td>
      <td>${Utils.escapeHtml(s.note)}</td>
    </tr>`).join('');
  }

  Utils.qs('#btn-sales-today')?.addEventListener('click', () => {
    Utils.qs('#sales-date').value = Utils.today();
    loadSales({ date: Utils.today() });
  });
  Utils.qs('#btn-sales-all')?.addEventListener('click', () => {
    Utils.qs('#sales-date').value = '';
    loadSales({ all: true });
  });
  Utils.qs('#sales-date')?.addEventListener('change', () => loadSales({ date: Utils.qs('#sales-date').value }));
  Utils.qs('#sales-search')?.addEventListener('input', Utils.debounce(applySalesFilter, 200));

  // Filters products
  Utils.qs('#prod-search')?.addEventListener('input', Utils.debounce(applyProductFilter, 200));
  Utils.qs('#prod-status')?.addEventListener('change', applyProductFilter);
  Utils.qs('#prod-date')?.addEventListener('change', applyProductFilter);

  // Sort
  Utils.enableTableSort(Utils.qs('#prod-table'), (key, dir) => {
    sortKey = key; sortDir = dir; applyProductFilter();
  });
  Utils.enableTableSort(Utils.qs('#sales-table'), (key, dir) => {
    salesSortKey = key; salesSortDir = dir; applySalesFilter();
  });

  // Tabs
  Utils.qsa('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      Utils.qsa('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const name = tab.dataset.tab;
      ['list', 'report', 'settle', 'notif', 'profile'].forEach(t => {
        const el = Utils.qs('#tab-' + t);
        if (el) el.style.display = t === name ? 'block' : 'none';
      });
      if (name === 'notif') loadNotif();
      if (name === 'profile') fillProfile();
      if (name === 'report') {
        if (!Utils.qs('#sales-date').value) Utils.qs('#sales-date').value = Utils.today();
        loadSales({ date: Utils.qs('#sales-date').value });
      }
      if (name === 'settle') {
        if (!Utils.qs('#settle-date').value) Utils.qs('#settle-date').value = Utils.today();
        loadSettlePreview();
        loadSettleHistory();
      }
    });
  });

  function fillProfile() {
    Utils.qs('#pf-username').value = user.username || '';
    Utils.qs('#pf-name').value = user.name || '';
    Utils.qs('#pf-phone').value = user.phone || '';
    Utils.qs('#pf-password').value = '';
    Utils.qs('#pf-password2').value = '';
    setTimeout(() => Utils.enablePasswordToggles(Utils.qs('#tab-profile')), 50);
  }

  Utils.qs('#form-profile')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = Utils.qs('#pf-name').value.trim();
    const phone = String(Utils.qs('#pf-phone').value || '').trim(); // keep leading zero
    const password = Utils.qs('#pf-password').value;
    const password2 = Utils.qs('#pf-password2').value;
    if (password && password !== password2) { Utils.toast('Password tidak sama', 'error'); return; }
    if (password && password.length < 6) { Utils.toast('Password min 6 karakter', 'error'); return; }
    const data = { op: 'self', name, phone };
    if (password) data.password = password;
    const res = await Utils.backgroundSave(() => Api.crudUser(data), 'Profil disimpan');
    if (res && res.ok) {
      user.name = name; user.phone = phone;
      Utils.qs('#user-name').textContent = name;
    }
  });


  // ===== Rekap & Tanda Tangan =====
  let sigPad = null;

  function initSigPad() {
    const canvas = Utils.qs('#sig-canvas');
    if (!canvas || canvas.dataset.ready) return;
    canvas.dataset.ready = '1';
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    let drawing = false;
    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      const t = e.touches ? e.touches[0] : e;
      return { x: (t.clientX - r.left) * (canvas.width / r.width), y: (t.clientY - r.top) * (canvas.height / r.height) };
    };
    const start = (e) => { e.preventDefault(); drawing = true; const p = pos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
    const move = (e) => { if (!drawing) return; e.preventDefault(); const p = pos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); };
    const end = () => { drawing = false; };
    canvas.addEventListener('mousedown', start);
    canvas.addEventListener('mousemove', move);
    canvas.addEventListener('mouseup', end);
    canvas.addEventListener('mouseleave', end);
    canvas.addEventListener('touchstart', start, { passive: false });
    canvas.addEventListener('touchmove', move, { passive: false });
    canvas.addEventListener('touchend', end);
    sigPad = { canvas, ctx, clear() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }, isEmpty() {
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return false;
      return true;
    }, toDataURL() {
      // white background for print clarity
      const tmp = document.createElement('canvas');
      tmp.width = canvas.width; tmp.height = canvas.height;
      const tctx = tmp.getContext('2d');
      tctx.fillStyle = '#fff';
      tctx.fillRect(0, 0, tmp.width, tmp.height);
      tctx.drawImage(canvas, 0, 0);
      return tmp.toDataURL('image/jpeg', 0.72);
    }};
  }

  function buildStatement(preview) {
    const when = new Date();
    const tgl = when.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    const jam = when.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const amount = Utils.formatRp(preview.amount_due || 0);
    const remain = preview.total_remain_qty || 0;
    return 'Dengan ini saya menyatakan telah menerima pembayaran konsinyasi sebesar ' + amount
      + ' dan menerima pengembalian produk sejumlah ' + remain
      + ' kemasan. Tanggal/jam: ' + tgl + ' ' + jam + ' WIB.';
  }

  async function loadSettlePreview() {
    const date = Utils.qs('#settle-date')?.value || Utils.today();
    const box = Utils.qs('#settle-preview');
    const signBox = Utils.qs('#settle-sign-box');
    box.innerHTML = '<p class="hint">Memuat rekap...</p>';
    const res = await Api.settlementPreview({ date });
    if (!res.ok) {
      box.innerHTML = '<p class="hint">' + Utils.escapeHtml(res.error || 'Gagal memuat') + '</p>';
      signBox.style.display = 'none';
      return;
    }
    const items = res.items || [];
    const rows = items.length
      ? '<div class="table-wrap"><table><thead><tr><th>Produk</th><th>Terjual</th><th>Sisa</th><th>Bagian Anda</th></tr></thead><tbody>'
        + items.map(it => `<tr>
          <td>${Utils.escapeHtml(it.name)}</td>
          <td>${it.qty_sold}</td>
          <td>${it.remaining}</td>
          <td>${Utils.formatRp(it.amount_due)}</td>
        </tr>`).join('')
        + '</tbody></table></div>'
      : '<p class="hint">Tidak ada produk approved untuk tanggal ini.</p>';
    box.innerHTML = `
      <h3>Rekap ${Utils.escapeHtml(res.sale_date)} — ${Utils.escapeHtml(res.supplier_name || '')}</h3>
      <div class="settlement-row"><span>Total terjual</span><strong>${res.total_sold_qty || 0} kemasan</strong></div>
      <div class="settlement-row"><span>Sisa dikembalikan toko</span><strong>${res.total_remain_qty || 0} kemasan</strong></div>
      <div class="settlement-amount">Nominal diserahkan toko: ${Utils.formatRp(res.amount_due || 0)}</div>
      ${rows}
      ${res.already_signed ? '<p class="hint" style="color:var(--success,#059669);">✓ Sudah ditandatangani untuk tanggal ini.</p>' : ''}
    `;
    if (res.already_signed || !items.length) {
      signBox.style.display = 'none';
    } else {
      signBox.style.display = 'block';
      const statement = buildStatement(res);
      Utils.qs('#settle-statement').textContent = statement;
      initSigPad();
      if (sigPad) sigPad.clear();
    }
  }

  async function loadSettleHistory() {
    const el = Utils.qs('#settle-history-list');
    if (!el) return;
    const res = await Api.listSettlements();
    if (!res.ok) { el.innerHTML = '<div class="empty">Gagal memuat</div>'; return; }
    const list = res.settlements || [];
    if (!list.length) { el.innerHTML = '<div class="empty">Belum ada rekap ditandatangani</div>'; return; }
    el.innerHTML = list.map(s => `
      <div class="settlement-card">
        <div class="settlement-meta">${Utils.formatDate(s.sale_date)} · ditandatangani ${Utils.formatDate(s.signed_at)} ${Utils.formatTime(s.signed_at)}</div>
        <div class="settlement-row"><span>Terjual</span><strong>${s.total_sold_qty} kemasan</strong></div>
        <div class="settlement-row"><span>Sisa dikembalikan</span><strong>${s.total_remain_qty} kemasan</strong></div>
        <div class="settlement-amount">${Utils.formatRp(s.amount_due)}</div>
        <p class="hint">${Utils.escapeHtml(s.statement_text || '')}</p>
        ${s.signature_url ? `<img src="${Utils.driveImgUrl(s.signature_url, 'w400')}" alt="TTD" style="max-width:240px;background:#fff;border:1px solid #eee;border-radius:8px;" />` : ''}
      </div>`).join('');
  }

  Utils.qs('#btn-settle-load')?.addEventListener('click', () => { loadSettlePreview(); loadSettleHistory(); });
  Utils.qs('#btn-sig-clear')?.addEventListener('click', () => { if (sigPad) sigPad.clear(); });
  Utils.qs('#btn-settle-submit')?.addEventListener('click', async () => {
    if (!sigPad || sigPad.isEmpty()) { Utils.toast('Tanda tangan dulu', 'error'); return; }
    const date = Utils.qs('#settle-date').value || Utils.today();
    const statement = Utils.qs('#settle-statement').textContent;
    Utils.showSaving(0, 'Mengunggah tanda tangan...');
    const dataUrl = sigPad.toDataURL();
    const up = await Api.upload(dataUrl);
    if (!up.ok) {
      Utils.hideSaving();
      Utils.toast(up.error || 'Upload TTD gagal', 'error');
      return;
    }
    const res = await Utils.backgroundSave(() => Api.submitSettlement({
      date,
      statement_text: statement,
      signature_url: up.url,
      signature_file_id: up.fileId || ''
    }), 'Rekap berhasil ditandatangani');
    if (res && res.ok) {
      loadSettlePreview();
      loadSettleHistory();
    }
  });

  async function loadNotif() {
    const res = await Api.notifications();
    const el = Utils.qs('#notif-list');
    if (!res.ok || !res.notifications?.length) {
      el.innerHTML = '<div class="empty">Belum ada notifikasi</div>'; return;
    }
    el.innerHTML = res.notifications.map(n => `
      <div class="card" style="margin-bottom:0.75rem;padding:0.9rem;">
        <div style="font-size:0.8rem;color:var(--muted);">${Utils.formatDate(n.created_at)} ${Utils.formatTime(n.created_at)}</div>
        <div>${Utils.escapeHtml(n.message)}</div>
      </div>`).join('');
  }

  Utils.qs('#btn-refresh')?.addEventListener('click', () => {
    Utils.toast('Memuat ulang...', 'info', 1200);
    loadProducts(); loadStats();
    const active = Utils.qs('.tab.active')?.dataset.tab;
    if (active === 'report') loadSales({ date: Utils.qs('#sales-date').value || undefined, all: !Utils.qs('#sales-date').value });
    if (active === 'notif') loadNotif();
    if (active === 'settle') { loadSettlePreview(); loadSettleHistory(); }
  });
  Utils.qs('#btn-logout')?.addEventListener('click', () => { Api.setToken(null); location.href = 'login.html'; });

  (async () => {
    if (!(await ensureAuth())) return;
    const slot = Utils.qs('#autorefresh-slot');
    if (slot) AutoRefresh.mountSelect(slot);
    loadStats().catch(() => {});
    loadProducts().catch(() => {});
    AutoRefresh.start(() => {
      loadProducts();
      loadStats();
      const active = Utils.qs('.tab.active')?.dataset.tab;
      if (active === 'report') {
        const d = Utils.qs('#sales-date')?.value;
        loadSales(d ? { date: d } : { all: true });
      }
      if (active === 'notif') loadNotif();
    });
  })();
})();
