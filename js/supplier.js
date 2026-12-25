/**
 * Supplier / Penitip panel
 */
(function () {
  let user = null;
  let products = [];
  let photoData = null;
  let photoFileId = null;
  let priceTarget = null;

  async function ensureAuth() {
    if (!Api.token) { location.href = 'login.html'; return false; }
    const res = await Api.me();
    if (!res.ok || !res.user || res.user.role !== 'supplier') {
      Api.setToken(null);
      location.href = 'login.html';
      return false;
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
        netEl.textContent = res.stats.totalNet != null ? Utils.formatRp(res.stats.totalNet) : '—';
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
    products = res.products || [];
    renderProducts();
  }

  function renderProducts() {
    const tbody = Utils.qs('#product-tbody');
    if (!products.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty">Belum ada produk. Klik "+ Ajukan Produk"</td></tr>';
      return;
    }
    products.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    tbody.innerHTML = products.map(p => {
      const remain = (Number(p.qty_approved) || 0) - (Number(p.qty_sold) || 0);
      const statusBadge = {
        pending: '<span class="badge badge-warning">Menunggu</span>',
        approved: '<span class="badge badge-success">Disetujui</span>',
        partial: '<span class="badge badge-info">Sebagian</span>',
        rejected: '<span class="badge badge-danger">Ditolak</span>'
      }[p.status] || p.status;
      const canDrop = (p.status === 'approved' || p.status === 'partial') && remain > 0;
      const canPrint = p.status === 'approved' || p.status === 'partial';
      const cost = p.cost_price !== undefined && p.cost_price !== '' ? Number(p.cost_price) : null;
      const net = p.net_profit != null ? Utils.formatRp(p.net_profit) : (cost != null ? Utils.formatRp(0) : '—');
      return `<tr>
        <td><strong>${esc(p.name)}</strong><br><small style="color:var(--muted)">${esc(p.barcode || '')}</small>
          ${cost != null ? `<br><small style="color:#065f46;">Modal: ${Utils.formatRp(cost)} · Bersih: ${net}</small>` : ''}
        </td>
        <td>${Utils.formatDate(p.sale_date)}</td>
        <td>${p.qty_planned || 0}</td>
        <td>${p.qty_approved || 0}</td>
        <td>${p.qty_sold || 0}</td>
        <td><strong>${remain}</strong></td>
        <td>${Utils.formatRp(p.price)}</td>
        <td>${statusBadge}</td>
        <td class="no-print">
          <button type="button" class="btn btn-sm btn-outline" data-cost="${p.id}">Modal</button>
          ${canDrop ? `<button type="button" class="btn btn-sm btn-outline" data-drop="${p.id}">Turun Harga</button>` : ''}
          ${canPrint ? `<button type="button" class="btn btn-sm btn-primary" data-print="${p.id}">Cetak Bukti</button>` : ''}
        </td>
      </tr>`;
    }).join('');

    Utils.qsa('[data-drop]').forEach(btn => {
      btn.addEventListener('click', () => openPriceDrop(btn.dataset.drop));
    });
    Utils.qsa('[data-print]').forEach(btn => {
      btn.addEventListener('click', () => printProof(btn.dataset.print));
    });
    Utils.qsa('[data-cost]').forEach(btn => {
      btn.addEventListener('click', () => editCost(btn.dataset.cost));
    });
  }

  function esc(s) {
    const d = document.createElement('div');
    d.textContent = s || '';
    return d.innerHTML;
  }

  async function editCost(id) {
    const p = products.find(x => x.id === id);
    if (!p) return;
    const val = prompt(
      'Harga modal per kemasan untuk "' + p.name + '"\n(Data rahasia, admin toko tidak bisa melihat)\n\nKosongkan untuk hapus:',
      p.cost_price !== undefined && p.cost_price !== '' ? p.cost_price : ''
    );
    if (val === null) return;
    const res = await Utils.backgroundSave(
      () => Api.updateProduct({ id, cost_price: val === '' ? '' : Number(val) }),
      'Harga modal disimpan (rahasia)'
    );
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
    if (price < 1000) {
      Utils.toast('Minimal Rp1.000 agar toko tetap dapat bagian', 'error');
      return;
    }
    const res = await Utils.backgroundSave(
      () => Api.priceDrop({ id: priceTarget.id, price }),
      'Harga diturunkan. Admin mendapat notifikasi.'
    );
    if (res && res.ok) {
      closePriceModal();
      loadProducts();
      loadStats();
    }
  });

  function printProof(id) {
    const p = products.find(x => x.id === id);
    if (!p) return;
    const remain = (Number(p.qty_approved) || 0) - (Number(p.qty_sold) || 0);
    const sold = Number(p.qty_sold) || 0;
    const price = Number(p.price) || 10000;
    const supplierGet = sold * (price - 1000);
    const cost = Number(p.cost_price) || 0;
    const net = cost > 0 ? sold * (price - 1000 - cost) : null;
    const area = Utils.qs('#print-area');
    area.style.display = 'block';
    area.innerHTML = `
      <div style="font-family:sans-serif;padding:1.5rem;max-width:400px;margin:0 auto;border:2px solid #e11d48;border-radius:12px;">
        <h2 style="color:#e11d48;text-align:center;margin-bottom:0.5rem;">Bukti Approval</h2>
        <p style="text-align:center;font-size:0.9rem;color:#666;">Toko Merona 10rb</p>
        <hr style="margin:1rem 0;border:none;border-top:1px dashed #ccc;" />
        <p><strong>Penitip:</strong> ${esc(user.name)}</p>
        <p><strong>Produk:</strong> ${esc(p.name)}</p>
        <p><strong>Barcode:</strong> ${esc(p.barcode)}</p>
        <p><strong>Tanggal:</strong> ${Utils.formatDate(p.sale_date)}</p>
        <p><strong>Disetujui:</strong> ${p.qty_approved} kemasan</p>
        <p><strong>Terjual:</strong> ${sold} kemasan</p>
        <p><strong>Sisa / dikembalikan:</strong> ${remain} kemasan</p>
        <p><strong>Harga jual:</strong> ${Utils.formatRp(price)}</p>
        <p style="font-size:1.1rem;margin-top:1rem;"><strong>Hak terima penitip:</strong> ${Utils.formatRp(supplierGet)}</p>
        ${net != null ? `<p style="font-size:0.9rem;color:#065f46;"><strong>Estimasi bersih (setelah modal):</strong> ${Utils.formatRp(net)}</p>` : ''}
        <p style="font-size:0.8rem;color:#666;margin-top:1.5rem;text-align:center;">Cetak / tunjukkan ke admin saat pengambilan uang sore hari.</p>
        <p style="font-size:0.75rem;color:#999;text-align:center;">${new Date().toLocaleString('id-ID')}</p>
      </div>`;
    window.print();
    setTimeout(() => { area.style.display = 'none'; }, 500);
  }

  Utils.qs('#btn-new-product')?.addEventListener('click', () => {
    Utils.qs('#p-date').value = Utils.today();
    photoData = null;
    photoFileId = null;
    Utils.qs('#p-preview').style.display = 'none';
    Utils.qs('#form-product').reset();
    Utils.qs('#p-date').value = Utils.today();
    Utils.qs('#p-price').value = 10000;
    Utils.qs('#modal-product').classList.add('show');
  });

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
      Utils.toast('Gambar siap diunggah (~' + Math.round((photoData.length * 0.75) / 1024) + ' KB)', 'success');
    } catch (err) {
      photoData = null;
      Utils.toast(err.message || 'Gagal proses gambar', 'error');
      e.target.value = '';
    }
  });

  Utils.qs('#form-product')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = Utils.qs('#p-name').value.trim();
    const desc = Utils.qs('#p-desc').value.trim();
    const qty = Number(Utils.qs('#p-qty').value) || 0;
    const date = Utils.qs('#p-date').value;
    const price = Number(Utils.qs('#p-price').value) || 10000;
    const costRaw = Utils.qs('#p-cost')?.value;
    const cost_price = costRaw !== undefined && costRaw !== '' ? Number(costRaw) : '';
    if (!name || qty < 1) {
      Utils.toast('Lengkapi nama dan jumlah', 'error');
      return;
    }

    let photo_url = '';
    let photo_file_id = '';
    if (photoData) {
      Utils.showSaving();
      const up = await Api.upload(photoData);
      if (up.ok) {
        photo_url = up.url;
        photo_file_id = up.fileId || '';
      } else {
        Utils.hideSaving();
        Utils.toast('Upload foto gagal, lanjut tanpa foto', 'error');
      }
    }

    const res = await Utils.backgroundSave(
      () => Api.submitProduct({
        name, description: desc, qty_planned: qty, sale_date: date,
        price, cost_price, photo_url, photo_file_id
      }),
      'Produk diajukan! Menunggu approval admin saat barang tiba.'
    );
    if (res && res.ok) {
      closeProductModal();
      loadProducts();
      loadStats();
    }
  });

  // Tabs
  Utils.qsa('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      Utils.qsa('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const name = tab.dataset.tab;
      Utils.qs('#tab-list').style.display = name === 'list' ? 'block' : 'none';
      Utils.qs('#tab-notif').style.display = name === 'notif' ? 'block' : 'none';
      const pf = Utils.qs('#tab-profile');
      if (pf) pf.style.display = name === 'profile' ? 'block' : 'none';
      if (name === 'notif') loadNotif();
      if (name === 'profile') fillProfile();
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
    const phone = Utils.qs('#pf-phone').value.trim();
    const password = Utils.qs('#pf-password').value;
    const password2 = Utils.qs('#pf-password2').value;
    if (password && password !== password2) { Utils.toast('Password tidak sama', 'error'); return; }
    if (password && password.length < 6) { Utils.toast('Password min 6 karakter', 'error'); return; }
    const data = { op: 'self', name, phone };
    if (password) data.password = password;
    const res = await Utils.backgroundSave(() => Api.crudUser(data), 'Profil disimpan');
    if (res && res.ok) {
      user.name = name;
      user.phone = phone;
      Utils.qs('#user-name').textContent = name;
    }
  });

  async function loadNotif() {
    const res = await Api.notifications();
    const el = Utils.qs('#notif-list');
    if (!res.ok || !res.notifications || !res.notifications.length) {
      el.innerHTML = '<div class="empty">Belum ada notifikasi</div>';
      return;
    }
    el.innerHTML = res.notifications.map(n => `
      <div class="card" style="margin-bottom:0.75rem;padding:0.9rem;">
        <div style="font-size:0.8rem;color:var(--muted);">${Utils.formatDate(n.created_at)} ${Utils.formatTime(n.created_at)}</div>
        <div>${esc(n.message)}</div>
      </div>`).join('');
  }

  Utils.qs('#btn-refresh')?.addEventListener('click', () => {
    Utils.toast('Memuat ulang...', 'info', 1200);
    loadProducts();
    loadStats();
  });

  Utils.qs('#btn-logout')?.addEventListener('click', () => {
    Api.setToken(null);
    location.href = 'login.html';
  });

  (async () => {
    if (await ensureAuth()) {
      loadStats();
      loadProducts();
    }
  })();
})();
