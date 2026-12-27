/**
 * Admin panel — full admin + sales role
 */
(function () {
  let user = null;
  let allProducts = [];
  let suppliers = [];
  let approveTarget = null;
  let photos = [];
  let selectedPhotos = new Set();
  let adminProducts = [];
  let filteredAProducts = [];
  let aSortKey = 'sale_date', aSortDir = 'desc';
  let aPhotoData = null;
  let storePhotos = []; // {url, fileId}
  let payQrisData = null;

  function isFullAdmin() { return user && user.role === 'admin'; }

  async function ensureAuth() {
    if (!Api.token) { location.href = 'login.html'; return false; }
    const res = await Api.me();
    if (!res.ok || !res.user || (res.user.role !== 'admin' && res.user.role !== 'sales')) {
      Api.setToken(null);
      location.href = 'login.html';
      return false;
    }
    user = res.user;
    Utils.qs('#user-name').textContent = (user.name || user.username) + (user.role === 'sales' ? ' (Sales)' : '');
    // hide full-admin tabs for sales
    if (!isFullAdmin()) {
      Utils.qsa('.tab-fulladmin').forEach(el => el.style.display = 'none');
    }
    Utils.enablePasswordToggles();
    return true;
  }


  function showAdminOverlay(title, html) {
    let ov = document.getElementById('admin-detail-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'admin-detail-overlay';
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:1rem;';
      ov.innerHTML = '<div style="background:#fff;border-radius:12px;padding:1.5rem 1.75rem;max-width:400px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,0.2);"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;"><strong id="aov-title" style="font-size:1.15rem;"></strong><button type="button" id="aov-close" style="background:none;border:none;font-size:1.4rem;cursor:pointer;line-height:1;">&times;</button></div><div id="aov-body"></div></div>';
      document.body.appendChild(ov);
      ov.addEventListener('click', function(e) { if (e.target === ov || e.target.id === 'aov-close') ov.style.display = 'none'; });
    }
    document.getElementById('aov-title').textContent = title;
    document.getElementById('aov-body').innerHTML = html;
    ov.style.display = 'flex';
  }
  async function loadStats() {
    const res = await Api.stats();
    if (res.ok && res.stats) {
      Utils.qs('#st-sold').textContent = res.stats.totalSold || 0;
      Utils.qs('#st-profit').textContent = Utils.formatRp(res.stats.tokoProfit || 0);
      Utils.qs('#st-products').textContent = res.stats.products || 0;
    }
    // Potensi profit + rincian produk
    try {
      const pr = await Api.products({ all: 'true' });
      if (pr.ok && pr.products) {
        let potential = 0;
        let approvedVar = 0, approvedQty = 0;
        let pendingVar = 0, pendingQty = 0;
        pr.products.forEach(p => {
          let qty = 0;
          if (p.status === 'approved' || p.status === 'partial') {
            qty = Number(p.qty_approved) || Number(p.qty_planned) || 0;
            approvedVar++;
            approvedQty += qty;
          } else if (p.status === 'pending') {
            qty = Number(p.qty_planned) || 0;
            pendingVar++;
            pendingQty += qty;
          }
          potential += qty * 1000;
        });
        const el = Utils.qs('#st-potential');
        if (el) el.textContent = Utils.formatRp(potential);
        // overlay on click
        const box = Utils.qs('#st-products-box');
        if (box && !box._bound) {
          box._bound = true;
          box.addEventListener('click', function() {
            const totalQty = approvedQty + pendingQty;
            const html =
              '<div style="font-size:1.1rem;line-height:1.6;">' +
              '<div style="margin-bottom:0.6rem;">Disetujui: <strong>' + approvedVar + '</strong> varian · ' + approvedQty + ' qty</div>' +
              '<div style="margin-bottom:0.6rem;">Menunggu: <strong>' + pendingVar + '</strong> varian · ' + pendingQty + ' qty</div>' +
              '<div style="margin-top:0.6rem;font-size:1.4rem;font-weight:800;color:var(--primary);">Total qty: ' + totalQty + '</div>' +
              '</div>';
            showAdminOverlay('Detail Produk', html);
          });
        }
        const main = Utils.qs('#st-products');
        if (main) main.textContent = (approvedVar + pendingVar);
      }
    } catch (_) {}
  }

  async function loadProductsForSale() {
    const dateEl = Utils.qs('#sale-date');
    if (dateEl && !dateEl.value) dateEl.value = Utils.today();
    const date = dateEl ? dateEl.value : Utils.today();
    // Ambil produk sesuai tanggal pasar + status siap jual
    const res = await Api.products({ all: 'true', date });
    if (!res.ok) return;
    // Hanya ready stok (sisa > 0) agar input penjualan fokus ke yang bisa dijual
    allProducts = (res.products || []).filter(p => {
      const st = p.status === 'approved' || p.status === 'partial';
      const remain = p.remaining != null ? Number(p.remaining) : ((Number(p.qty_approved)||0) - (Number(p.qty_sold)||0));
      return st && remain > 0;
    });
    const map = {};
    allProducts.forEach(p => {
      if (p.supplier_id && p.supplier_name) map[p.supplier_id] = p.supplier_name;
    });
    suppliers = Object.entries(map).map(([id, name]) => ({ id, name }));
    const selSup = Utils.qs('#sale-supplier');
    if (selSup) {
      const prev = selSup.value;
      selSup.innerHTML = '<option value="">Semua penitip</option>' +
        suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
      if (prev && suppliers.some(s => s.id === prev)) selSup.value = prev;
    }
    renderSaleProducts();
  }

  function renderSaleProducts() {
    const q = (Utils.qs('#sale-search').value || '').toLowerCase().trim();
    const sid = Utils.qs('#sale-supplier')?.value || '';
    let list = allProducts;
    if (sid) list = list.filter(p => p.supplier_id === sid);
    if (q) {
      list = list.filter(p =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.supplier_name || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q)
      );
    }
    const sel = Utils.qs('#sale-product');
    if (!sel) return;
    sel.innerHTML = '<option value="">— pilih —</option>' +
      list.map(p => {
        const remain = p.remaining != null ? p.remaining : ((Number(p.qty_approved)||0)-(Number(p.qty_sold)||0));
        return `<option value="${p.id}">${esc(p.name)} · ${esc(p.supplier_name)} · sisa ${remain} · ${p.barcode || ''}</option>`;
      }).join('');
    const countEl = Utils.qs('#sale-product-count');
    if (countEl) {
      countEl.textContent = list.length ? `(${list.length} ready)` : '(tidak ada ready stok)';
    }
  }

  // Set default tanggal hari ini
  if (Utils.qs('#sale-date') && !Utils.qs('#sale-date').value) {
    Utils.qs('#sale-date').value = Utils.today();
  }

  Utils.qs('#sale-search')?.addEventListener('input', Utils.debounce(renderSaleProducts, 200));
  Utils.qs('#sale-supplier')?.addEventListener('change', renderSaleProducts);
  Utils.qs('#sale-date')?.addEventListener('change', () => {
    loadProductsForSale();
  });
  Utils.qs('#sale-search')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      renderSaleProducts();
      const sel = Utils.qs('#sale-product');
      if (sel && sel.options.length === 2) { sel.selectedIndex = 1; Utils.qs('#sale-qty')?.focus(); }
    }
  });

  Utils.qs('#btn-sale')?.addEventListener('click', async () => {
    const pid = Utils.qs('#sale-product').value;
    const qty = Number(Utils.qs('#sale-qty').value) || 1;
    const note = Utils.qs('#sale-note').value.trim();
    if (!pid) { Utils.toast('Pilih produk dulu', 'error'); return; }
    const res = await Utils.backgroundSave(() => Api.sale({ product_id: pid, qty, note }), 'Penjualan tercatat!');
    if (res && res.ok) {
      Utils.qs('#sale-qty').value = 1;
      Utils.qs('#sale-note').value = '';
      loadProductsForSale();
      loadStats();
      Utils.qs('#sale-info').textContent = 'Sisa stok produk tadi: ' + (res.remaining ?? '-');
    }
  });

  // Approve
  async function loadPending() {
    if (!isFullAdmin()) return;
    const res = await Api.products({ all: 'true' });
    const tbody = Utils.qs('#approve-tbody');
    if (!res.ok) { tbody.innerHTML = '<tr><td colspan="7">Gagal</td></tr>'; return; }
    let list = (res.products || []).filter(p => p.status === 'pending');
    // sort
    if (window._apSort) {
      const k = window._apSort.key, d = window._apSort.dir === 'asc' ? 1 : -1;
      list.sort(function(a, b) {
        let va = a[k] || '', vb = b[k] || '';
        if (k === 'qty_planned') { va = Number(va)||0; vb = Number(vb)||0; }
        if (va < vb) return -1*d; if (va > vb) return 1*d; return 0;
      });
    } else {
      list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    }
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="7" class="empty">Tidak ada yang menunggu approval</td></tr>'; return; }
    tbody.innerHTML = list.map(p => {
      return `<tr>
        <td><input type="checkbox" class="ap-check" data-id="${p.id}" /></td>
        <td><strong>${esc(p.name)}</strong></td>
        <td>${esc(p.supplier_name)}</td>
        <td style="text-align:center;">${p.qty_planned || 0}</td>
        <td>${Utils.formatDate(p.sale_date)}</td>
        <td><span class="badge badge-warning">Menunggu</span></td>
        <td><button type="button" class="btn btn-sm btn-primary" data-ap="${p.id}" data-qty="${p.qty_planned}">Approve</button></td>
      </tr>`;
    }).join('');
    Utils.qsa('[data-ap]').forEach(btn => {
      btn.addEventListener('click', () => openApprove(btn.dataset.ap, btn.dataset.qty));
    });
    // selection
    function updateApSel() {
      const n = Utils.qsa('.ap-check:checked').length;
      const el = Utils.qs('#ap-selected-count'); if (el) el.textContent = n + ' dipilih';
      const btn = Utils.qs('#btn-ap-delete'); if (btn) btn.disabled = n === 0;
      const bulk = Utils.qs('#btn-ap-bulk'); if (bulk) bulk.disabled = n === 0;
    }
    Utils.qsa('.ap-check').forEach(cb => cb.addEventListener('change', updateApSel));
    const ca = Utils.qs('#ap-check-all');
    if (ca) { ca.checked = false; ca.onchange = function() { Utils.qsa('.ap-check').forEach(c => c.checked = this.checked); updateApSel(); }; }
    updateApSel();
  }

  // Approval bulk delete (only pending, does not affect List Produk)
  if (!window._apDelBound) {
    window._apDelBound = true;
    Utils.qs('#btn-ap-bulk')?.addEventListener('click', async function() {
      const checks = Utils.qsa('.ap-check:checked');
      if (!checks.length) return;
      if (!confirm('Approve ' + checks.length + ' produk dengan qty sesuai rencana penitip?')) return;
      let ok = 0;
      for (const cb of checks) {
        const row = cb.closest('tr');
        const qty = Number(row && row.querySelector('td:nth-child(4)') && row.querySelector('td:nth-child(4)').textContent) || 0;
        const r = await Api.approveProduct({ id: cb.dataset.id, qty_approved: qty, status: 'approved' });
        if (r && r.ok) ok++;
      }
      Utils.toast(ok + ' di-approve', 'success');
      loadPending();
      loadAdminProducts();
    });
    Utils.qs('#btn-ap-delete')?.addEventListener('click', async function() {
      const checks = Utils.qsa('.ap-check:checked');
      if (!checks.length) return;
      if (!confirm('Hapus ' + checks.length + ' pengajuan yang masih menunggu? Data di List Produk tidak terpengaruh.')) return;
      let ok = 0;
      for (const cb of checks) {
        const r = await Api.deleteProduct(cb.dataset.id);
        if (r && r.ok) ok++;
      }
      Utils.toast(ok + ' dihapus', 'success');
      loadPending();
    });
    Utils.qs('#btn-ap-select-all')?.addEventListener('click', function() {
      const all = Utils.qs('#ap-check-all');
      if (all) { all.checked = !all.checked; all.dispatchEvent(new Event('change')); }
    });
    // sort headers
    Utils.qsa('#approve-table th[data-sort]').forEach(th => {
      th.addEventListener('click', function() {
        const key = th.dataset.sort;
        if (!window._apSort || window._apSort.key !== key) window._apSort = { key, dir: 'asc' };
        else window._apSort.dir = window._apSort.dir === 'asc' ? 'desc' : 'asc';
        loadPending();
      });
    });
  }

  function openApprove(id, planned) {
    approveTarget = id;
    Utils.qs('#ap-info').textContent = 'Set jumlah yang benar-benar diterima di toko.';
    Utils.qs('#ap-qty').value = planned || 0;
    Utils.qs('#modal-approve').classList.add('show');
  }
  window.closeApproveModal = function () {
    Utils.qs('#modal-approve').classList.remove('show');
    approveTarget = null;
  };
  Utils.qs('#btn-ap-ok')?.addEventListener('click', async () => {
    if (!approveTarget) return;
    const qty = Number(Utils.qs('#ap-qty').value) || 0;
    const res = await Utils.backgroundSave(
      () => Api.approveProduct({ id: approveTarget, qty_approved: qty, status: 'approved' }),
      'Produk disetujui'
    );
    if (res && res.ok) { closeApproveModal(); loadPending(); loadProductsForSale(); }
  });

  // Users CRUD
  async function loadUsers() {
    if (!isFullAdmin()) return;
    const res = await Api.users();
    const tbody = Utils.qs('#users-tbody');
    if (!res.ok) { tbody.innerHTML = '<tr><td colspan="6">Gagal</td></tr>'; return; }
    const list = res.users || [];
    // sort
    if (window._userSort) {
      const k = window._userSort.key, d = window._userSort.dir === 'asc' ? 1 : -1;
      list.sort(function(a, b) {
        let va = (a[k] || '') + '', vb = (b[k] || '') + '';
        if (va < vb) return -1*d; if (va > vb) return 1*d; return 0;
      });
    }
    tbody.innerHTML = list.map(u => {
      const active = !(u.active === 'false' || u.active === false);
      const roleLabel = { admin: 'Admin', sales: 'Sales', supplier: 'Penitip' }[u.role] || u.role;
      return `<tr>
        <td><input type="checkbox" class="user-check" data-id="${u.id}" /></td>
        <td>${esc(u.username)}</td>
        <td>${esc(u.name)}</td>
        <td>${Utils.waLink(u.phone)}</td>
        <td>${roleLabel}</td>
        <td>${active ? '<span class="badge badge-success">Aktif</span>' : '<span class="badge badge-danger">Nonaktif</span>'}</td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn btn-sm btn-outline" data-edit='${JSON.stringify(u).replace(/'/g, "&#39;")}'>Edit</button>
          ${active
            ? `<button type="button" class="btn btn-sm btn-outline" data-deact="${u.id}">Nonaktif</button>`
            : `<button type="button" class="btn btn-sm btn-primary" data-act="${u.id}">Aktifkan</button>`}
        </td>
      </tr>`;
    }).join('');
    // selection
    function updateUserSel() {
      const n = Utils.qsa('.user-check:checked').length;
      const el = Utils.qs('#user-selected-count'); if (el) el.textContent = n + ' dipilih';
      const btn = Utils.qs('#btn-user-delete'); if (btn) btn.disabled = n === 0;
    }
    Utils.qsa('.user-check').forEach(cb => cb.addEventListener('change', updateUserSel));
    const uca = Utils.qs('#user-check-all');
    if (uca) { uca.checked = false; uca.onchange = function() { Utils.qsa('.user-check').forEach(c => c.checked = this.checked); updateUserSel(); }; }
    updateUserSel();
    Utils.qsa('[data-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        try { openUserModal(JSON.parse(btn.getAttribute('data-edit'))); } catch (_) {}
      });
    });
    Utils.qsa('[data-deact]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Nonaktifkan akun ini?')) return;
        const r = await Utils.backgroundSave(() => Api.crudUser({ op: 'deactivate', id: btn.dataset.deact }), 'Dinonaktifkan');
        if (r && r.ok) loadUsers();
      });
    });
    Utils.qsa('[data-act]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const r = await Utils.backgroundSave(() => Api.crudUser({ op: 'activate', id: btn.dataset.act }), 'Diaktifkan');
        if (r && r.ok) loadUsers();
      });
    });
  }

  function openUserModal(u) {
    Utils.qs('#user-modal-title').textContent = u ? 'Edit Akun' : 'Tambah Akun';
    Utils.qs('#u-id').value = u ? u.id : '';
    Utils.qs('#u-username').value = u ? u.username : '';
    Utils.qs('#u-username').disabled = !!u;
    Utils.qs('#u-name').value = u ? u.name : '';
    Utils.qs('#u-phone').value = u ? (u.phone || '') : '';
    Utils.qs('#u-role').value = u ? u.role : 'sales';
    Utils.qs('#u-password').value = '';
    Utils.qs('#u-pass-label').textContent = u ? 'Password baru (opsional)' : 'Password';
    Utils.qs('#u-pass-hint').textContent = u ? 'Kosongkan jika tidak ingin ganti' : 'Minimal 6 karakter';
    Utils.qs('#u-password').required = !u;
    Utils.qs('#modal-user').classList.add('show');
    setTimeout(() => Utils.enablePasswordToggles(Utils.qs('#modal-user')), 50);
  }
  window.closeUserModal = function () {
    Utils.qs('#modal-user').classList.remove('show');
  };

  Utils.qs('#btn-add-user')?.addEventListener('click', () => openUserModal(null));

  Utils.qs('#form-user')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = Utils.qs('#u-id').value;
    const data = {
      username: Utils.qs('#u-username').value.trim(),
      name: Utils.qs('#u-name').value.trim(),
      phone: Utils.qs('#u-phone').value.trim(),
      role: Utils.qs('#u-role').value,
      password: Utils.qs('#u-password').value
    };
    if (!id && !data.password) { Utils.toast('Password wajib untuk akun baru', 'error'); return; }
    if (data.password && data.password.length < 6) { Utils.toast('Password min 6 karakter', 'error'); return; }
    if (!data.password) delete data.password;
    let res;
    if (id) {
      data.op = 'update';
      data.id = id;
      res = await Utils.backgroundSave(() => Api.crudUser(data), 'Akun diperbarui');
    } else {
      data.op = 'create';
      res = await Utils.backgroundSave(() => Api.crudUser(data), 'Akun dibuat');
    }
    if (res && res.ok) { closeUserModal(); loadUsers(); }
  });

  // Photos
  async function loadPhotos() {
    if (!isFullAdmin()) return;
    const grid = Utils.qs('#photo-grid');
    grid.innerHTML = '<div class="empty">Memuat...</div>';
    const res = await Api.listPhotos();
    if (!res.ok) { grid.innerHTML = '<div class="empty">Gagal memuat</div>'; return; }
    photos = res.photos || [];
    selectedPhotos.clear();
    updateDeleteBtn();
    if (!photos.length) { grid.innerHTML = '<div class="empty">Belum ada foto di Drive</div>'; return; }
    grid.innerHTML = photos.map(ph => `
      <div class="photo-item ${ph.used ? '' : 'unused'} ${selectedPhotos.has(ph.fileId) ? 'selected' : ''}" data-fid="${ph.fileId}">
        <input type="checkbox" class="check" data-check="${ph.fileId}" ${selectedPhotos.has(ph.fileId) ? 'checked' : ''} />
        <img src="${ph.thumb || ph.url}" alt="" loading="lazy" onerror="this.style.opacity=0.3" />
        <div class="meta">
          <div>${Utils.formatSize(ph.size)}</div>
          <div>${ph.used ? esc(ph.product_name || 'Terpakai') : '<span class="badge badge-warning">Tidak terpakai</span>'}</div>
          <div style="color:var(--muted);">${ph.last_used ? Utils.formatDate(ph.last_used) : Utils.formatDate(ph.created)}</div>
        </div>
      </div>`).join('');
    Utils.qsa('[data-check]').forEach(cb => {
      cb.addEventListener('change', () => {
        if (cb.checked) selectedPhotos.add(cb.dataset.check);
        else selectedPhotos.delete(cb.dataset.check);
        updateDeleteBtn();
        const item = cb.closest('.photo-item');
        if (item) item.classList.toggle('selected', cb.checked);
      });
    });
  }

  function updateDeleteBtn() {
    const btn = Utils.qs('#btn-photos-delete');
    if (btn) {
      btn.disabled = selectedPhotos.size === 0;
      btn.textContent = selectedPhotos.size ? `Hapus (${selectedPhotos.size})` : 'Hapus yang dipilih';
    }
  }

  Utils.qs('#btn-photos-refresh')?.addEventListener('click', loadPhotos);
  Utils.qs('#btn-photos-unused')?.addEventListener('click', () => {
    photos.filter(p => !p.used).forEach(p => selectedPhotos.add(p.fileId));
    Utils.qsa('[data-check]').forEach(cb => {
      const ph = photos.find(x => x.fileId === cb.dataset.check);
      if (ph && !ph.used) {
        cb.checked = true;
        cb.closest('.photo-item')?.classList.add('selected');
      }
    });
    updateDeleteBtn();
  });
  Utils.qs('#btn-photos-delete')?.addEventListener('click', async () => {
    if (!selectedPhotos.size) return;
    if (!confirm('Hapus ' + selectedPhotos.size + ' file dari Google Drive?')) return;
    const res = await Utils.backgroundSave(
      () => Api.deletePhotos(Array.from(selectedPhotos)),
      'File dihapus'
    );
    if (res && res.ok) loadPhotos();
  });

  // Profile self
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
      Utils.qs('#user-name').textContent = name + (user.role === 'sales' ? ' (Sales)' : '');
    }
  });

  // Notif
  async function loadNotif() {
    const res = await Api.notifications();
    const el = Utils.qs('#notif-list');
    if (!res.ok || !res.notifications?.length) {
      el.innerHTML = '<div class="empty">Belum ada notifikasi</div>';
      return;
    }
    el.innerHTML = res.notifications.map(n => `
      <div class="card" style="margin-bottom:0.75rem;padding:0.9rem;">
        <div style="font-size:0.8rem;color:var(--muted);">${Utils.formatDate(n.created_at)} ${Utils.formatTime(n.created_at)} · ${n.type}</div>
        <div>${esc(n.message)}</div>
      </div>`).join('');
  }

  function esc(s) {
    const d = document.createElement('div');
    d.textContent = s || '';
    return d.innerHTML;
  }


  async function loadAdminProducts() {
    // sales juga boleh lihat list untuk jual
    if (!user) return;
    const res = await Api.products({ all: 'true' });
    if (!res.ok) {
      Utils.qs('#aprod-tbody').innerHTML = '<tr><td colspan="9">Gagal</td></tr>';
      return;
    }
    adminProducts = (res.products || []).map(p => Object.assign({}, p, {
      remaining: p.remaining != null ? p.remaining : ((Number(p.qty_approved)||0)-(Number(p.qty_sold)||0)),
      qty_approved: Number(p.qty_approved)||0,
      qty_sold: Number(p.qty_sold)||0,
      price: Number(p.price)||10000
    }));
    applyAProductFilter();
  }

  function applyAProductFilter() {
    const q = (Utils.qs('#aprod-search')?.value || '').toLowerCase().trim();
    const st = Utils.qs('#aprod-status')?.value || '';
    const dt = Utils.qs('#aprod-date')?.value || '';
    filteredAProducts = adminProducts.filter(p => {
      if (st && p.status !== st) return false;
      if (dt && p.sale_date !== dt) return false;
      if (q && !(
        (p.name||'').toLowerCase().includes(q) ||
        (p.supplier_name||'').toLowerCase().includes(q) ||
        (p.barcode||'').toLowerCase().includes(q)
      )) return false;
      return true;
    });
    filteredAProducts = Utils.sortBy(filteredAProducts, aSortKey, aSortDir);
    const tbody = Utils.qs('#aprod-tbody');
    if (!filteredAProducts.length) {
      tbody.innerHTML = '<tr><td colspan="9" class="empty">Tidak ada data</td></tr>';
      return;
    }
    tbody.innerHTML = filteredAProducts.map(p => {
      const img = Utils.driveImgUrl(p.photo_url, 'w200');
      const statusBadge = {
        pending: '<span class="badge badge-warning">Menunggu</span>',
        approved: '<span class="badge badge-success">Disetujui</span>',
        partial: '<span class="badge badge-info">Sebagian</span>'
      }[p.status] || p.status;
      return `<tr>
        <td><div class="product-cell">
          <img class="thumb" src="${img}" alt="" loading="lazy" onerror="this.onerror=null;this.src='assets/placeholder.svg'" style="width:48px;height:48px;object-fit:cover;border-radius:8px;background:#fce7f3;" />
          <div><strong>${esc(p.name)}</strong><br><small style="color:var(--muted)">${esc(p.barcode||'')}</small></div>
        </div></td>
        <td>${esc(p.supplier_name)}</td>
        <td>${Utils.formatDate(p.sale_date)}</td>
        <td>${p.qty_approved}</td>
        <td>${p.qty_sold}</td>
        <td><strong>${p.remaining}</strong></td>
        <td>${Utils.formatRp(p.price)}<br><small style="color:var(--muted)">Titip ${Utils.formatRp(1000)}</small></td>
        <td>${statusBadge}</td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn btn-sm btn-primary" data-jual="${p.id}">Jual</button>
          <button type="button" class="btn btn-sm btn-outline" data-aedit="${p.id}">Edit</button>
          <button type="button" class="btn btn-sm btn-outline" data-adel="${p.id}" style="color:var(--danger);">Hapus</button>
        </td>
      </tr>`;
    }).join('');
    Utils.qsa('[data-jual]').forEach(b => b.addEventListener('click', () => openJual(b.dataset.jual)));
    Utils.qsa('.product-cell .thumb').forEach(img => {
      img.style.cursor = 'pointer';
      img.addEventListener('click', () => {
        const tr = img.closest('tr');
        const jualBtn = tr?.querySelector('[data-jual]');
        if (jualBtn) openJual(jualBtn.dataset.jual);
      });
    });
    Utils.qsa('[data-aedit]').forEach(b => b.addEventListener('click', () => openAEdit(b.dataset.aedit)));
    Utils.qsa('[data-adel]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Hapus produk? Foto Drive ikut dihapus.')) return;
      const r = await Utils.backgroundSave(() => Api.deleteProduct(b.dataset.adel), 'Dihapus');
      if (r && r.ok) loadAdminProducts();
    }));
  }

  function openAEdit(id) {
    const p = adminProducts.find(x => x.id === id);
    if (!p) return;
    Utils.qs('#ap-id').value = p.id;
    Utils.qs('#ap-name').value = p.name || '';
    Utils.qs('#ap-desc').value = p.description || '';
    Utils.qs('#ap-price').value = p.price || 10000;
    Utils.qs('#ap-date').value = p.sale_date || '';
    aPhotoData = null;
    const prev = Utils.qs('#ap-preview');
    if (p.photo_url) { prev.src = p.photo_url; prev.style.display = 'block'; }
    else { prev.style.display = 'none'; }
    Utils.qs('#ap-photo').value = '';
    Utils.qs('#modal-aproduct').classList.add('show');
  }
  window.closeAProductModal = function () {
    Utils.qs('#modal-aproduct').classList.remove('show');
  };

  Utils.qs('#ap-photo')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      aPhotoData = await Utils.resizeImage(file);
      const prev = Utils.qs('#ap-preview');
      prev.src = aPhotoData; prev.style.display = 'block';
    } catch (err) { Utils.toast(err.message, 'error'); }
  });

  Utils.qs('#form-aproduct')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = Utils.qs('#ap-id').value;
    const payload = {
      id,
      name: Utils.qs('#ap-name').value.trim(),
      description: Utils.qs('#ap-desc').value.trim(),
      price: Number(Utils.qs('#ap-price').value) || 10000,
      sale_date: Utils.qs('#ap-date').value
    };
    if (aPhotoData) {
      Utils.showSaving();
      const up = await Api.upload(aPhotoData);
      if (up.ok) { payload.photo_url = up.url; payload.photo_file_id = up.fileId || ''; }
      else { Utils.hideSaving(); Utils.toast('Upload gagal', 'error'); return; }
    }
    const res = await Utils.backgroundSave(() => Api.updateProduct(payload), 'Produk diperbarui, penitip mendapat notifikasi');
    if (res && res.ok) { closeAProductModal(); loadAdminProducts(); }
  });

  Utils.qs('#aprod-search')?.addEventListener('input', Utils.debounce(applyAProductFilter, 200));
  Utils.qs('#aprod-status')?.addEventListener('change', applyAProductFilter);
  Utils.qs('#aprod-date')?.addEventListener('change', applyAProductFilter);
  setTimeout(() => {
    if (Utils.qs('#aprod-table')) {
      Utils.enableTableSort(Utils.qs('#aprod-table'), (key, dir) => {
        aSortKey = key; aSortDir = dir; applyAProductFilter();
      });
    }
  }, 100);


  async function loadPreOrders() {
    const res = await Api.preOrders();
    const tbody = Utils.qs('#preorder-tbody');
    if (!tbody) return;
    if (!res.ok) { tbody.innerHTML = '<tr><td colspan="7">Gagal</td></tr>'; return; }
    const list = res.orders || [];
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="7" class="empty">Belum ada pre-order</td></tr>'; return; }
    // Apply client sort if set
    if (window._poSort) {
      const k = window._poSort.key;
      const d = window._poSort.dir === 'asc' ? 1 : -1;
      list.sort(function(a, b) {
        let va = a[k] || '';
        let vb = b[k] || '';
        if (k === 'qty' || k === 'payment_amount') { va = Number(va)||0; vb = Number(vb)||0; }
        if (va < vb) return -1 * d;
        if (va > vb) return 1 * d;
        return 0;
      });
    }
    // Group by buyer + time window (~2 min) so multi-product cart appears together
    const groups = {};
    list.forEach(o => {
      const t = String(o.created_at || '').slice(0, 16); // YYYY-MM-DDTHH:MM
      const key = (o.buyer_name || '') + '|' + t;
      if (!groups[key]) groups[key] = [];
      groups[key].push(o);
    });
    const groupKeys = Object.keys(groups);
    tbody.innerHTML = groupKeys.map(key => {
      const orders = groups[key];
      const first = orders[0];
      const phone = String(first.buyer_phone || '').replace(/^'/, '');
      const st = first.status || first.payment_status || '';
      const proofUrl = first.payment_proof_url || (first.payment_proof_file_id ? Utils.driveImgUrl(first.payment_proof_file_id, 'w800') : '');
      const proofCell = proofUrl
        ? `<img src="${Utils.escapeHtml(proofUrl)}" style="width:48px;height:48px;object-fit:cover;border-radius:6px;cursor:pointer;" data-proof="${Utils.escapeHtml(proofUrl)}" title="Klik untuk perbesar" onerror="this.style.display='none'" />`
        : '-';
      const productsHtml = orders.map(o => {
        const prod = adminProducts.find(p => p.id === o.product_id);
        const img = Utils.driveImgUrl((prod && prod.photo_url) || '', 'w100');
        return `<div style="display:flex;align-items:center;gap:0.4rem;margin:0.2rem 0;">
          <img src="${img}" style="width:32px;height:32px;object-fit:cover;border-radius:4px;" onerror="this.src='assets/placeholder.svg'" />
          <span>${esc(o.product_name)} × ${o.qty}</span>
        </div>`;
      }).join('');
      const totalQty = orders.reduce((s, o) => s + (Number(o.qty)||0), 0);
      const totalAmt = orders.reduce((s, o) => s + (Number(o.payment_amount)||0), 0);
      const ids = orders.map(o => o.id).join(',');
      return `<tr>
        <td><input type="checkbox" class="po-check" data-ids="${ids}" /></td>
        <td>${Utils.formatDate(first.created_at)} ${Utils.formatTime(first.created_at)}</td>
        <td>${esc(first.buyer_name)}<br>${Utils.waLink(phone)}</td>
        <td>${productsHtml}</td>
        <td><strong>${totalQty}</strong></td>
        <td>${Utils.formatRp(totalAmt)}<br><small>${esc(first.payment_method)}</small></td>
        <td>${proofCell}</td>
        <td>${esc(st)}</td>
        <td style="white-space:nowrap;">
          ${st !== 'approved' ? `<button type="button" class="btn btn-sm btn-primary" data-po-ok="${ids}">Approve</button>
          <button type="button" class="btn btn-sm btn-outline" data-po-no="${ids}">Belum bayar</button>` : '✓'}
          ${st === 'approved' ? `<button type="button" class="btn btn-sm btn-outline" data-po-resend="${ids}" style="margin-left:0.25rem;" title="Kirim ulang struk ke WA pembeli">📱 Kirim struk</button>` : ''}
        </td>
      </tr>`;
    }).join('');
    Utils.qsa('[data-po-ok]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Setujui pre-order & kurangi stok?')) return;
      const ids = (b.dataset.poOk || '').split(',').filter(Boolean);
      let ok = 0;
      let lastWa = '';
      for (const id of ids) {
        const r = await Api.approvePreOrder({ id: id, op: 'approve' });
        if (r && r.ok) {
          ok++;
          if (r.wa_url) lastWa = r.wa_url;
        }
      }
      if (ok) {
        Utils.toast(ok + ' disetujui', 'success');
        loadPreOrders();
        if (lastWa && confirm('Buka WhatsApp untuk kirim struk pengambilan ke pembeli?')) {
          window.open(lastWa, '_blank');
        }
      }
    }));
    Utils.qsa('[data-po-no]').forEach(b => b.addEventListener('click', async () => {
      const ids = (b.dataset.poNo || '').split(',').filter(Boolean);
      let lastWa = '';
      for (const id of ids) {
        const r = await Api.approvePreOrder({ id: id, op: 'unpaid' });
        if (r && r.wa_url) lastWa = r.wa_url;
      }
      Utils.toast('Ditandai belum bayar', 'success');
      loadPreOrders();
      if (lastWa && confirm('Buka WhatsApp untuk kirim pemberitahuan penolakan ke pembeli?')) {
        window.open(lastWa, '_blank');
      }
    }));
    Utils.qsa('[data-po-resend]').forEach(b => b.addEventListener('click', async () => {
      const ids = (b.dataset.poResend || '').split(',').filter(Boolean);
      if (!ids.length) return;
      // Ambil data preorder untuk bangun pesan
      const res = await Api.call('preorders');
      if (!res.ok || !res.orders) { Utils.toast('Gagal ambil data', 'error'); return; }
      const orders = res.orders.filter(o => ids.includes(o.id));
      if (!orders.length) { Utils.toast('Data tidak ditemukan', 'error'); return; }
      const first = orders[0];
      const phone = String(first.buyer_phone || '').replace(/^'/, '');
      if (!phone) { Utils.toast('Nomor pembeli kosong', 'error'); return; }
      const buyerName = first.buyer_name || 'Pembeli';
      const productLines = orders.map(o => (o.product_name || 'produk') + ' × ' + (o.qty || 1)).join('\n');
      const msg = 'Halo ' + buyerName + ',\n\nPre-order Toko Merona 10rb Anda sudah kami setujui.\n\n' +
        productLines + '\n\nSilakan ambil barang di toko pada jam buka (06.00–12.00).\nTunjukkan pesan ini sebagai bukti pengambilan.\nTerima kasih.';
      const wa = 'https://wa.me/62' + phone.replace(/^0/, '').replace(/\D/g, '') + '?text=' + encodeURIComponent(msg);
      window.open(wa, '_blank');
    }));
    Utils.qsa('[data-proof]').forEach(b => b.addEventListener('click', () => {
      const url = b.dataset.proof;
      const img = Utils.qs('#proof-img');
      const link = Utils.qs('#proof-link');
      if (img) img.src = url;
      if (link) link.href = url;
      const modal = Utils.qs('#modal-proof');
      if (modal) modal.classList.add('show');
    }));

    // selection & bulk delete
    function updatePoSelected() {
      const checks = Utils.qsa('.po-check:checked');
      const count = checks.length;
      const el = Utils.qs('#po-selected-count');
      if (el) el.textContent = count + ' dipilih';
      const btn = Utils.qs('#btn-po-delete');
      if (btn) btn.disabled = count === 0;
    }
    Utils.qsa('.po-check').forEach(cb => cb.addEventListener('change', updatePoSelected));
    const checkAll = Utils.qs('#po-check-all');
    if (checkAll) {
      checkAll.checked = false;
      checkAll.addEventListener('change', function() {
        Utils.qsa('.po-check').forEach(cb => cb.checked = this.checked);
        updatePoSelected();
      });
    }
    updatePoSelected();

    // update pre-order badge
    const pendingCount = (res.orders || []).filter(o => (o.status || '') !== 'approved').length;
    const badge = Utils.qs('#po-badge');
    if (badge) {
      badge.textContent = pendingCount;
      badge.style.display = pendingCount > 0 ? 'inline-block' : 'none';
    }
  }

  // bulk delete handler (once)
  if (!window._poDeleteBound) {
    window._poDeleteBound = true;
    Utils.qs('#btn-po-delete')?.addEventListener('click', async function() {
      const checks = Utils.qsa('.po-check:checked');
      if (!checks.length) return;
      if (!confirm('Hapus ' + checks.length + ' pre-order terpilih? Data penjualan tidak akan terpengaruh.')) return;
      const ids = [];
      checks.forEach(cb => {
        (cb.dataset.ids || '').split(',').forEach(id => { if (id) ids.push(id); });
      });
      const r = await Api.call('deletepreorders', { ids: ids });
      if (r && r.ok) {
        Utils.toast(r.deleted + ' pre-order dihapus', 'success');
        loadPreOrders();
      } else {
        Utils.toast((r && r.error) || 'Gagal hapus', 'error');
      }
    });
    Utils.qs('#btn-po-select-all')?.addEventListener('click', function() {
      const all = Utils.qs('#po-check-all');
      if (all) { all.checked = !all.checked; all.dispatchEvent(new Event('change')); }
    });
  }

  // sortable headers
  let poSortKey = 'created_at';
  let poSortDir = 'desc';
  Utils.qsa('#preorder-table th[data-sort]').forEach(th => {
    th.addEventListener('click', function() {
      const key = th.dataset.sort;
      if (poSortKey === key) poSortDir = poSortDir === 'asc' ? 'desc' : 'asc';
      else { poSortKey = key; poSortDir = 'asc'; }
      // re-sort current list and re-render (simple client sort on next load)
      Utils.toast('Sort: ' + key + ' ' + poSortDir, 'info', 800);
      // store and reload
      window._poSort = { key: poSortKey, dir: poSortDir };
      loadPreOrders();
    });
  });
  window.closeProofModal = function() {
    const m = Utils.qs('#modal-proof');
    if (m) m.classList.remove('show');
  };

  /* loadStoreForm replaced below */


  async function loadStoreForm() {
    const res = await Api.storeProfile();
    if (!res.ok) return;
    const profiles = res.profiles || [];
    const box = Utils.qs('#store-list');
    if (box) {
      if (!profiles.length) {
        box.innerHTML = '<p class="hint">Belum ada profil toko.</p>';
      } else {
        box.innerHTML = profiles.map(p => {
          const active = p.active !== 'false' && p.active !== false;
          return '<div style="display:flex;align-items:center;gap:0.5rem;padding:0.4rem 0;border-bottom:1px solid #eee;">' +
            '<span style="flex:1;"><strong>' + Utils.escapeHtml(p.title || 'Toko') + '</strong> ' +
            (active ? '<span class="badge badge-success">Aktif</span>' : '<span class="badge badge-warning">Nonaktif</span>') +
            '<br><small class="hint">' + Utils.escapeHtml(p.address || '') + '</small></span>' +
            '<button type="button" class="btn btn-sm btn-outline" data-store-edit="' + p.id + '">Edit</button>' +
            (active ? '' : '<button type="button" class="btn btn-sm btn-primary" data-store-active="' + p.id + '">Aktifkan</button>') +
            '</div>';
        }).join('');
        Utils.qsa('[data-store-edit]').forEach(b => b.addEventListener('click', () => {
          const p = profiles.find(x => x.id === b.dataset.storeEdit);
          if (p) fillStoreForm(p);
        }));
        Utils.qsa('[data-store-active]').forEach(b => b.addEventListener('click', async () => {
          const r = await Api.call('crudstoreprofile', { op: 'setactive', id: b.dataset.storeActive });
          if (r && r.ok) { Utils.toast('Toko aktif diperbarui', 'success'); loadStoreForm(); }
        }));
      }
    }
    // load first active or first into form
    const activeOne = profiles.find(p => p.active !== 'false' && p.active !== false) || profiles[0] || {};
    fillStoreForm(activeOne);
  }

  function fillStoreForm(p) {
    const set = (id, v) => { const el = Utils.qs(id); if (el) el.value = v || ''; };
    set('#st-id', p.id || '');
    set('#st-title', p.title || '');
    set('#st-hours', p.open_hours || '06.00–12.00 WIB');
    set('#st-address', p.address || '');
    set('#st-maps', p.maps_url || '');
    set('#st-area', p.area_desc || '');
    set('#st-nearby', p.nearby || '');
    set('#st-traffic', p.traffic_note || '');
    storePhotos = [];
    try {
      if (p.photos_json) storePhotos = JSON.parse(p.photos_json) || [];
      else if (p.photo_url) storePhotos = [{ url: p.photo_url, fileId: p.photo_file_id || '' }];
    } catch (_) {}
    renderStorePhotos();
    const title = Utils.qs('#store-form-title');
    if (title) title.textContent = p.id ? 'Edit Profil Toko' : 'Profil Toko Baru';
  }

  Utils.qs('#btn-store-new')?.addEventListener('click', () => {
    fillStoreForm({});
    Utils.toast('Form dikosongkan untuk profil baru', 'info', 1500);
  });

  function renderStorePhotos() {
    const box = Utils.qs('#st-photos-preview');
    if (!box) return;
    if (!storePhotos.length) { box.innerHTML = '<span class="hint">Belum ada foto</span>'; return; }
    box.innerHTML = storePhotos.map((ph, i) => `
      <div class="photo-item">
        <img src="${Utils.driveImgUrl(ph.url || ph.fileId)}" alt="" />
        <div class="meta">
          <button type="button" class="btn btn-sm btn-outline" data-rm-photo="${i}">Hapus</button>
        </div>
      </div>`).join('');
    Utils.qsa('[data-rm-photo]').forEach(btn => {
      btn.addEventListener('click', () => {
        storePhotos.splice(Number(btn.dataset.rmPhoto), 1);
        renderStorePhotos();
      });
    });
  }

  Utils.qs('#st-photos')?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      try {
        const dataUrl = await Utils.resizeImage(file);
        Utils.showSaving(0, 'Mengunggah foto...');
        const up = await Api.upload(dataUrl);
        Utils.hideSaving();
        if (up.ok) {
          storePhotos.push({ url: up.url, fileId: up.fileId || '' });
          renderStorePhotos();
        } else Utils.toast(up.error || 'Upload gagal', 'error');
      } catch (err) {
        Utils.hideSaving();
        Utils.toast(err.message || 'Gagal', 'error');
      }
    }
    e.target.value = '';
  });

  // re-bind form-store (clone to drop old listeners if any)
  (function bindStoreForm() {
    const form = Utils.qs('#form-store');
    if (!form || form.dataset.bound) return;
    form.dataset.bound = '1';
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = Utils.qs('#st-id')?.value || '';
      const data = {
        op: id ? 'update' : 'create',
        id,
        title: Utils.qs('#st-title')?.value.trim() || '',
        open_hours: Utils.qs('#st-hours')?.value.trim() || '',
        address: Utils.qs('#st-address')?.value.trim() || '',
        maps_url: Utils.qs('#st-maps')?.value.trim() || '',
        area_desc: Utils.qs('#st-area')?.value.trim() || '',
        nearby: Utils.qs('#st-nearby')?.value.trim() || '',
        traffic_note: Utils.qs('#st-traffic')?.value.trim() || '',
        photos_json: JSON.stringify(storePhotos),
        photo_url: storePhotos[0] ? storePhotos[0].url : '',
        photo_file_id: storePhotos[0] ? storePhotos[0].fileId : ''
      };
      const res = await Utils.backgroundSave(() => Api.crudStoreProfile(data), 'Profil toko disimpan');
      if (res && res.ok && res.id && Utils.qs('#st-id')) Utils.qs('#st-id').value = res.id;
    });
  })();

  async function loadPaymentForm() {
    const res = await Api.paymentSettings();
    if (!res.ok || !res.payment) return;
    const pay = res.payment;
    const set = (id, v) => { const el = Utils.qs(id); if (el) el.value = v || ''; };
    set('#pay-qris-url', pay.qris_url);
    set('#pay-dana', pay.dana);
    set('#pay-gopay', pay.gopay);
    set('#pay-admin-wa', pay.admin_wa);
    const prev = Utils.qs('#pay-qris-preview');
    if (prev && pay.qris_url) {
      prev.src = Utils.driveImgUrl(pay.qris_url);
      prev.style.display = 'block';
    }
  }

  Utils.qs('#pay-qris-file')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      payQrisData = await Utils.resizeImage(file);
      const prev = Utils.qs('#pay-qris-preview');
      if (prev) { prev.src = payQrisData; prev.style.display = 'block'; }
    } catch (err) { Utils.toast(err.message, 'error'); }
  });

  (function bindPayForm() {
    const form = Utils.qs('#form-payment');
    if (!form || form.dataset.bound) return;
    form.dataset.bound = '1';
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      let qris_url = Utils.qs('#pay-qris-url')?.value.trim() || '';
      if (payQrisData) {
        Utils.showSaving(0, 'Upload QRIS...');
        const up = await Api.upload(payQrisData);
        Utils.hideSaving();
        if (up.ok) qris_url = up.url;
        else { Utils.toast('Upload QRIS gagal', 'error'); return; }
      }
      const data = {
        qris_url,
        dana: Utils.normalizePhoneInput(Utils.qs('#pay-dana')?.value || ''),
        gopay: Utils.normalizePhoneInput(Utils.qs('#pay-gopay')?.value || ''),
        admin_wa: Utils.normalizePhoneInput(Utils.qs('#pay-admin-wa')?.value || '')
      };
      const res = await Utils.backgroundSave(() => Api.setPaymentSettings(data), 'Pengaturan pembayaran disimpan');
      if (res && res.ok) {
        payQrisData = null;
        if (Utils.qs('#pay-qris-url')) Utils.qs('#pay-qris-url').value = qris_url;
      }
    });
  })();

  // Tabs
  Utils.qsa('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      Utils.qsa('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const name = tab.dataset.tab;
      ['sales', 'approve', 'products', 'preorders', 'settle', 'store', 'payment', 'users', 'photos', 'profile', 'notif'].forEach(t => {
        const el = Utils.qs('#tab-' + t);
        if (el) el.style.display = t === name ? 'block' : 'none';
      });
      if (name === 'approve') loadPending();
      if (name === 'products') loadAdminProducts();
      if (name === 'preorders') loadPreOrders();
      if (name === 'settle') loadAdminSettlements();
      if (name === 'store') loadStoreForm();
      if (name === 'payment') loadPaymentForm();
      if (name === 'users') loadUsers();
      if (name === 'photos') loadPhotos();
      if (name === 'profile') fillProfile();
      if (name === 'notif') loadNotif();
    });
  });

  Utils.qs('#btn-refresh')?.addEventListener('click', () => {
    Utils.toast('Memuat ulang...', 'info', 1200);
    loadStats();
    loadProductsForSale();
    const active = Utils.qs('.tab.active')?.dataset.tab;
    if (active === 'approve') loadPending();
    if (active === 'products') loadAdminProducts();
    if (active === 'preorders') loadPreOrders();
    if (active === 'settle') loadAdminSettlements();
    if (active === 'users') loadUsers();
    if (active === 'photos') loadPhotos();
    if (active === 'notif') loadNotif();
  });

  Utils.qs('#btn-logout')?.addEventListener('click', () => {
    Api.setToken(null);
    location.href = 'login.html';
  });


  /* ========== MULTI KERANJANG ADMIN ========== */
  const carts = { 1: [], 2: [], 3: [] };
  let currentJualProduct = null;
  let viewingCart = 1;

  function updateCartBadges() {
    for (let i = 1; i <= 3; i++) {
      const badge = Utils.qs('.cart-count-badge[data-count="' + i + '"]');
      if (badge) {
        const total = carts[i].reduce(function(s, it) { return s + (Number(it.qty) || 0); }, 0);
        badge.textContent = total;
      }
    }
  }

  function openJual(id) {
    const p = adminProducts.find(x => x.id === id) || allProducts.find(x => x.id === id);
    if (!p) { Utils.toast('Produk tidak ditemukan', 'error'); return; }
    currentJualProduct = p;
    const imgEl = Utils.qs('#jual-img');
    if (imgEl) imgEl.src = Utils.driveImgUrl(p.photo_url, 'w200');
    const nameEl = Utils.qs('#jual-name');
    if (nameEl) nameEl.textContent = p.name || '';
    const priceEl = Utils.qs('#jual-price');
    if (priceEl) priceEl.textContent = Utils.formatRp(p.price || 10000);
    const descEl = Utils.qs('#jual-desc');
    if (descEl) descEl.textContent = p.description || '(tidak ada deskripsi)';
    const salesEl = Utils.qs('#jual-sales');
    if (salesEl) salesEl.textContent = 'Diinput oleh: ' + ((user && (user.name || user.username)) || '-');
    const qtyEl = Utils.qs('#jual-qty');
    if (qtyEl) qtyEl.value = 1;
    const cartEl = Utils.qs('#jual-cart');
    if (cartEl) cartEl.value = '1';
    const payEl = Utils.qs('#jual-pay');
    if (payEl) payEl.value = 'Cash';
    const modal = Utils.qs('#modal-jual');
    if (modal) modal.classList.add('show');
  }
  window.closeJualModal = function() {
    const m = Utils.qs('#modal-jual');
    if (m) m.classList.remove('show');
  };

  const btnAdd = Utils.qs('#btn-add-to-cart');
  if (btnAdd) {
    btnAdd.addEventListener('click', function() {
      if (!currentJualProduct) return;
      const qty = Math.max(1, Number(Utils.qs('#jual-qty').value) || 1);
      const cartNum = Number(Utils.qs('#jual-cart').value) || 1;
      const pay = Utils.qs('#jual-pay').value || 'Cash';
      const remain = currentJualProduct.remaining != null ? Number(currentJualProduct.remaining) : 999;
      const already = carts[cartNum].reduce(function(s, it) {
        return s + (it.product.id === currentJualProduct.id ? it.qty : 0);
      }, 0);
      if (already + qty > remain) {
        Utils.toast('Stok tidak cukup. Sisa ' + remain, 'error');
        return;
      }
      carts[cartNum].push({ product: currentJualProduct, qty: qty, pay: pay });
    
  // Users bulk delete
  if (!window._userDelBound) {
    window._userDelBound = true;
    Utils.qs('#btn-user-delete')?.addEventListener('click', async function() {
      const checks = Utils.qsa('.user-check:checked');
      if (!checks.length) return;
      if (!confirm('Hapus ' + checks.length + ' akun terpilih?')) return;
      let ok = 0;
      for (const cb of checks) {
        const r = await Api.call('cruduser', { op: 'delete', id: cb.dataset.id });
        if (r && r.ok) ok++;
      }
      Utils.toast(ok + ' akun dihapus', 'success');
      loadUsers();
    });
    Utils.qsa('#users-table th[data-sort]').forEach(th => {
      th.addEventListener('click', function() {
        const key = th.dataset.sort;
        if (!window._userSort || window._userSort.key !== key) window._userSort = { key, dir: 'asc' };
        else window._userSort.dir = window._userSort.dir === 'asc' ? 'desc' : 'asc';
        loadUsers();
      });
    });
  }

  updateCartBadges();
      Utils.toast(currentJualProduct.name + ' masuk Keranjang ' + cartNum, 'success');
      window.closeJualModal();
    });
  }

  function openCart(num) {
    viewingCart = num;
    const title = Utils.qs('#cart-modal-title');
    if (title) title.textContent = 'Keranjang ' + num;
    renderCartItems();
    const modal = Utils.qs('#modal-cart');
    if (modal) modal.classList.add('show');
  }
  window.closeCartModal = function() {
    const m = Utils.qs('#modal-cart');
    if (m) m.classList.remove('show');
  };

  function renderCartItems() {
    const items = carts[viewingCart];
    const box = Utils.qs('#cart-items');
    if (!box) return;
    if (!items.length) {
      box.innerHTML = '<p class="hint" style="text-align:center;">Keranjang kosong</p>';
      return;
    }
    box.innerHTML = items.map(function(it, idx) {
      return '<div style="display:flex;gap:0.6rem;align-items:center;padding:0.5rem 0;border-bottom:1px solid #eee;">' +
        '<img src="' + Utils.driveImgUrl(it.product.photo_url, 'w200') + '" style="width:48px;height:48px;object-fit:cover;border-radius:6px;" />' +
        '<div style="flex:1;">' +
          '<div style="font-weight:600;">' + Utils.escapeHtml(it.product.name) + '</div>' +
          '<div class="hint">' + Utils.formatRp(it.product.price || 10000) + '</div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:0.4rem;">' +
          '<input type="number" min="1" value="' + it.qty + '" data-cqty="' + idx + '" class="form-control" style="width:3.5rem;padding:0.2rem 0.3rem;" />' +
          '<select data-cpay="' + idx + '" class="form-control" style="width:auto;padding:0.2rem 0.3rem;font-size:0.85rem;">' +
            '<option value="Cash"' + (it.pay==='Cash'?' selected':'') + '>Cash</option>' +
            '<option value="QRIS"' + (it.pay==='QRIS'?' selected':'') + '>QRIS</option>' +
            '<option value="Dana"' + (it.pay==='Dana'?' selected':'') + '>Dana</option>' +
            '<option value="Gopay"' + (it.pay==='Gopay'?' selected':'') + '>Gopay</option>' +
          '</select>' +
          '<button type="button" class="btn btn-sm btn-outline" data-cdel="' + idx + '" style="color:var(--danger);">Hapus</button>' +
        '</div>' +
      '</div>';
    }).join('');

    Utils.qsa('[data-cqty]').forEach(function(inp) {
      inp.addEventListener('change', function() {
        const idx = Number(inp.dataset.cqty);
        carts[viewingCart][idx].qty = Math.max(1, Number(inp.value) || 1);
      });
    });
    Utils.qsa('[data-cpay]').forEach(function(sel) {
      sel.addEventListener('change', function() {
        const idx = Number(sel.dataset.cpay);
        carts[viewingCart][idx].pay = sel.value;
      });
    });
    Utils.qsa('[data-cdel]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        carts[viewingCart].splice(Number(btn.dataset.cdel), 1);
        updateCartBadges();
        renderCartItems();
      });
    });
  }


  function showReceipt() {
    const buyer = (Utils.qs('#cart-buyer-name') && Utils.qs('#cart-buyer-name').value || '').trim();
    if (!buyer) { Utils.toast('Isi nama pembeli dulu', 'error'); return; }
    const items = carts[viewingCart];
    if (!items.length) { Utils.toast('Keranjang kosong', 'error'); return; }
    let rows = '';
    let total = 0;
    items.forEach(function(it) {
      const sub = (Number(it.product.price) || 10000) * (Number(it.qty) || 0);
      total += sub;
      rows += '<tr><td>' + Utils.escapeHtml(it.product.name) + '</td><td style="text-align:center;">' + it.qty + '</td><td style="text-align:right;">' + Utils.formatRp(sub) + '</td></tr>';
    });
    const html = '<div id="receipt-print" style="font-family:monospace;max-width:320px;margin:0 auto;padding:1rem;">' +
      '<div style="text-align:center;font-weight:700;font-size:1.1rem;">Toko Merona 10rb</div>' +
      '<div style="text-align:center;font-size:0.85rem;margin-bottom:0.5rem;">' + new Date().toLocaleString('id-ID') + '</div>' +
      '<div style="border-top:1px dashed #999;margin:0.5rem 0;"></div>' +
      '<div>Pembeli: <strong>' + Utils.escapeHtml(buyer) + '</strong></div>' +
      '<div style="border-top:1px dashed #999;margin:0.5rem 0;"></div>' +
      '<table style="width:100%;font-size:0.9rem;">' + rows + '</table>' +
      '<div style="border-top:1px dashed #999;margin:0.5rem 0;"></div>' +
      '<div style="display:flex;justify-content:space-between;font-weight:700;"><span>Total</span><span>' + Utils.formatRp(total) + '</span></div>' +
      '<div style="text-align:center;margin-top:1rem;font-size:0.8rem;">Terima kasih</div>' +
      '</div>';
    const box = Utils.qs('#receipt-content');
    if (box) box.innerHTML = html;
    const modal = Utils.qs('#modal-receipt');
    if (modal) modal.classList.add('show');
  }
  window.closeReceipt = function() {
    const m = Utils.qs('#modal-receipt');
    if (m) m.classList.remove('show');
  };
  window.printReceipt = function() {
    const content = Utils.qs('#receipt-print');
    if (!content) return;
    const w = window.open('', '_blank');
    w.document.write('<html><head><title>Struk</title></head><body>' + content.outerHTML + '</body></html>');
    w.document.close();
    w.print();
  };
  window.shareReceiptWA = function() {
    const buyer = (Utils.qs('#cart-buyer-name') && Utils.qs('#cart-buyer-name').value || '').trim();
    const items = carts[viewingCart];
    let text = 'Struk Toko Merona 10rb\nPembeli: ' + buyer + '\n';
    let total = 0;
    items.forEach(function(it) {
      const sub = (Number(it.product.price) || 10000) * (Number(it.qty) || 0);
      total += sub;
      text += it.product.name + ' x' + it.qty + ' = ' + Utils.formatRp(sub) + '\n';
    });
    text += 'Total: ' + Utils.formatRp(total);
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  };

  const btnPrint = Utils.qs('#btn-print-receipt');
  if (btnPrint) btnPrint.addEventListener('click', showReceipt);
  const buyerInput = Utils.qs('#cart-buyer-name');
  if (buyerInput) {
    buyerInput.addEventListener('input', function() {
      const btn = Utils.qs('#btn-print-receipt');
      if (btn) btn.style.display = this.value.trim() ? 'inline-block' : 'none';
    });
  }

  const btnComplete = Utils.qs('#btn-complete-sale');
  if (btnComplete) {
    btnComplete.addEventListener('click', async function() {
      const items = carts[viewingCart];
      if (!items.length) return;
      if (!confirm('Selesaikan penjualan untuk Keranjang ' + viewingCart + '? Stok akan berkurang.')) return;
      let okCount = 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const buyer = (Utils.qs('#cart-buyer-name') && Utils.qs('#cart-buyer-name').value || '').trim();
        const note = 'pay:' + it.pay + '|cart:' + viewingCart + (buyer ? '|buyer:' + buyer : '');
        const res = await Api.sale({ product_id: it.product.id, qty: it.qty, note: note });
        if (res && res.ok) okCount++;
        else Utils.toast((res && res.error) || ('Gagal catat ' + it.product.name), 'error');
      }
      if (okCount) {
        carts[viewingCart] = [];
        updateCartBadges();
        window.closeCartModal();
        Utils.toast(okCount + ' item terjual', 'success');
        loadAdminProducts();
        loadStats();
      }
    });
  }

  Utils.qsa('.admin-cart-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      openCart(Number(btn.dataset.cart));
    });
  });

  /* ========== LAPORAN HARIAN ========== */
  function initReportDate() {
    const dateInput = Utils.qs('#report-date');
    if (dateInput && !dateInput.value) dateInput.value = Utils.today();
  }
  async function showDailyReport() {
    initReportDate();
    const dateInput = Utils.qs('#report-date');
    const date = (dateInput && dateInput.value) ? dateInput.value : Utils.today();
    const res = await Api.call('mysales', { date: date });
    const box = Utils.qs('#report-content');
    if (!box) return;
    if (!res.ok || !res.sales) {
      box.innerHTML = '<p style="color:var(--danger);">Gagal memuat laporan.</p>';
      Utils.qs('#modal-report').classList.add('show');
      return;
    }
    const sales = res.sales || [];
    let totalQty = 0, totalMoney = 0, totalSupplier = 0;
    const byPay = { Cash: 0, QRIS: 0, Dana: 0, Gopay: 0 };
    const bySalesCash = {};
    const bySupplier = {};

    sales.forEach(function(s) {
      const qty = Number(s.qty) || 0;
      const price = Number(s.price) || 10000;
      const money = qty * price;
      const supReceive = Number(s.supplier_receive) || (qty * Math.max(0, price - 1000));
      totalQty += qty;
      totalMoney += money;
      totalSupplier += supReceive;

      let pay = 'Cash';
      const m = (s.note || '').match(/pay:([^|]+)/);
      if (m) pay = m[1];
      if (byPay[pay] == null) byPay[pay] = 0;
      byPay[pay] += money;

      if (pay === 'Cash') {
        const name = s.admin_name || 'Unknown';
        bySalesCash[name] = (bySalesCash[name] || 0) + money;
      }

      // lookup supplier from adminProducts
      const prod = adminProducts.find(function(p) { return p.id === s.product_id; });
      const supName = (prod && prod.supplier_name) || 'Penitip';
      if (!bySupplier[supName]) bySupplier[supName] = { receive: 0, qty: 0 };
      bySupplier[supName].receive += supReceive;
      bySupplier[supName].qty += qty;
    });

    const profit = totalMoney - totalSupplier;

    // Cash detail (collapsible)
    let cashRows = '';
    const cashNames = Object.keys(bySalesCash);
    if (cashNames.length) {
      cashRows = cashNames.map(function(name) {
        return '<tr><td>' + Utils.escapeHtml(name) + '</td><td style="text-align:right;font-weight:600;">' + Utils.formatRp(bySalesCash[name]) + '</td></tr>';
      }).join('');
    }

    // Supplier detail (collapsible)
    let supRows = '';
    const supNames = Object.keys(bySupplier);
    if (supNames.length) {
      supRows = supNames.map(function(name) {
        const d = bySupplier[name];
        return '<tr><td>' + Utils.escapeHtml(name) + '</td><td style="text-align:center;">' + d.qty + '</td><td style="text-align:right;font-weight:600;">' + Utils.formatRp(d.receive) + '</td></tr>';
      }).join('');
    }

    box.innerHTML =
      '<div class="report-header">' +
        '<div class="report-label">Total Uang Masuk</div>' +
        '<div class="report-big">' + Utils.formatRp(totalMoney) + '</div>' +
        '<div class="report-sub">' + totalQty + ' produk terjual</div>' +
      '</div>' +

      '<div class="report-section">' +
        '<h4>Rincian Pembayaran</h4>' +
        '<table class="report-table">' +
          '<tr class="report-clickable" id="cash-toggle"><td>💵 Cash</td><td style="text-align:right;">' + Utils.formatRp(byPay.Cash || 0) + ' <span class="chevron">▸</span></td></tr>' +
          '<tr id="cash-detail" class="report-detail" style="display:none;"><td colspan="2" style="padding:0 0 0.5rem 1rem;"><table class="report-table" style="background:#fff5f5;">' + cashRows + '</table></td></tr>' +
          '<tr><td>📱 QRIS</td><td style="text-align:right;">' + Utils.formatRp(byPay.QRIS || 0) + '</td></tr>' +
          '<tr><td>💙 Dana</td><td style="text-align:right;">' + Utils.formatRp(byPay.Dana || 0) + '</td></tr>' +
          '<tr><td>💚 Gopay</td><td style="text-align:right;">' + Utils.formatRp(byPay.Gopay || 0) + '</td></tr>' +
        '</table>' +
      '</div>' +

      '<div class="report-section">' +
        '<h4>Untuk Penitip</h4>' +
        '<table class="report-table">' +
          '<tr class="report-clickable" id="sup-toggle"><td>Total disetor ke penitip</td><td style="text-align:right;font-weight:700;">' + Utils.formatRp(totalSupplier) + ' <span class="chevron">▸</span></td></tr>' +
          '<tr id="sup-detail" class="report-detail" style="display:none;"><td colspan="2" style="padding:0 0 0.5rem 1rem;">' +
            '<table class="report-table" style="background:#fef2f2;">' +
              '<tr style="font-size:0.8rem;color:var(--muted);"><td>Penitip</td><td style="text-align:center;">Qty laku</td><td style="text-align:right;">Diterima</td></tr>' +
              supRows +
            '</table>' +
          '</td></tr>' +
        '</table>' +
      '</div>' +

      '<div class="report-profit">' +
        '<div class="report-profit-label">Keuntungan Konsinyasi Toko</div>' +
        '<div class="report-profit-value">' + Utils.formatRp(profit) + '</div>' +
      '</div>' +

      (sales.length === 0 ? '<p class="hint" style="text-align:center;margin-top:1rem;">Belum ada penjualan pada tanggal ini.</p>' : '');

    // bind collapsibles
    const cashToggle = Utils.qs('#cash-toggle');
    const cashDetail = Utils.qs('#cash-detail');
    if (cashToggle && cashDetail) {
      cashToggle.addEventListener('click', function() {
        const open = cashDetail.style.display !== 'none';
        cashDetail.style.display = open ? 'none' : 'table-row';
        const chev = cashToggle.querySelector('.chevron');
        if (chev) chev.textContent = open ? '▸' : '▾';
      });
    }
    const supToggle = Utils.qs('#sup-toggle');
    const supDetail = Utils.qs('#sup-detail');
    if (supToggle && supDetail) {
      supToggle.addEventListener('click', function() {
        const open = supDetail.style.display !== 'none';
        supDetail.style.display = open ? 'none' : 'table-row';
        const chev = supToggle.querySelector('.chevron');
        if (chev) chev.textContent = open ? '▸' : '▾';
      });
    }

    const modal = Utils.qs('#modal-report');
    if (modal) modal.classList.add('show');
  }
  window.closeReportModal = function() {
    const m = Utils.qs('#modal-report');
    if (m) m.classList.remove('show');
  };
  const btnReport = Utils.qs('#btn-daily-report');
  if (btnReport) btnReport.addEventListener('click', showDailyReport);
  const btnReportLoad = Utils.qs('#btn-report-load');
  if (btnReportLoad) btnReportLoad.addEventListener('click', showDailyReport);

  updateCartBadges();

  (async () => {
    if (!(await ensureAuth())) return;
    const slot = Utils.qs('#autorefresh-slot');
    if (slot) AutoRefresh.mountSelect(slot);
    loadStats().catch(function(){});
    loadAdminProducts().catch(function(){});
    loadProductsForSale().catch(function(){});
    loadPreOrders().catch(function(){});
    AutoRefresh.start(function() {
      loadStats();
      loadProductsForSale();
      const active = Utils.qs('.tab.active') && Utils.qs('.tab.active').dataset.tab;
      if (active === 'approve') loadPending();
      if (active === 'products') loadAdminProducts();
      if (active === 'preorders') loadPreOrders();
      if (active === 'notif') loadNotif();
    });
  })();
})();
