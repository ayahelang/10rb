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

  async function loadStats() {
    const res = await Api.stats();
    if (res.ok && res.stats) {
      Utils.qs('#st-sold').textContent = res.stats.totalSold || 0;
      Utils.qs('#st-profit').textContent = Utils.formatRp(res.stats.tokoProfit || 0);
      Utils.qs('#st-products').textContent = res.stats.products || 0;
    }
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
    if (!res.ok) { tbody.innerHTML = '<tr><td colspan="6">Gagal</td></tr>'; return; }
    const list = (res.products || []).filter(p => p.status === 'pending' || p.status === 'approved' || p.status === 'partial')
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    if (!list.length) { tbody.innerHTML = '<tr><td colspan="6" class="empty">Tidak ada data</td></tr>'; return; }
    tbody.innerHTML = list.map(p => {
      const can = p.status === 'pending';
      return `<tr>
        <td><strong>${esc(p.name)}</strong></td>
        <td>${esc(p.supplier_name)}</td>
        <td>${p.qty_planned || 0}</td>
        <td>${Utils.formatDate(p.sale_date)}</td>
        <td>${p.status === 'pending' ? '<span class="badge badge-warning">Menunggu</span>' : '<span class="badge badge-success">' + p.status + '</span>'}</td>
        <td>${can ? `<button type="button" class="btn btn-sm btn-primary" data-ap="${p.id}" data-qty="${p.qty_planned}">Approve</button>` : '-'}</td>
      </tr>`;
    }).join('');
    Utils.qsa('[data-ap]').forEach(btn => {
      btn.addEventListener('click', () => openApprove(btn.dataset.ap, btn.dataset.qty));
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
    tbody.innerHTML = list.map(u => {
      const active = !(u.active === 'false' || u.active === false);
      const roleLabel = { admin: 'Admin', sales: 'Sales', supplier: 'Penitip' }[u.role] || u.role;
      return `<tr>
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
      const img = p.photo_url || 'assets/placeholder.svg';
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
    tbody.innerHTML = list.map(o => {
      const phone = String(o.buyer_phone || '').replace(/^'/, '');
      const st = o.status || o.payment_status || '';
      const proof = o.payment_proof_url
        ? `<a href="${Utils.driveImgUrl(o.payment_proof_url || o.payment_proof_file_id, 'w800')}" target="_blank" rel="noopener">Lihat bukti</a>`
        : '-';
      return `<tr>
        <td>${Utils.formatDate(o.created_at)} ${Utils.formatTime(o.created_at)}</td>
        <td>${esc(o.buyer_name)}<br>${Utils.waLink(phone)}</td>
        <td>${esc(o.product_name)}</td>
        <td>${o.qty}</td>
        <td>${Utils.formatRp(o.payment_amount || 0)}<br><small>${esc(o.payment_method)}</small><br>${proof}</td>
        <td>${esc(st)}</td>
        <td style="white-space:nowrap;">
          ${st !== 'approved' ? `<button type="button" class="btn btn-sm btn-primary" data-po-ok="${o.id}">Approve</button>
          <button type="button" class="btn btn-sm btn-outline" data-po-no="${o.id}">Belum bayar</button>` : '✓'}
        </td>
      </tr>`;
    }).join('');
    Utils.qsa('[data-po-ok]').forEach(b => b.addEventListener('click', async () => {
      if (!confirm('Setujui pre-order & kurangi stok?')) return;
      const r = await Utils.backgroundSave(() => Api.approvePreOrder({ id: b.dataset.poOk, op: 'approve' }), 'Disetujui');
      if (r && r.ok) loadPreOrders();
    }));
    Utils.qsa('[data-po-no]').forEach(b => b.addEventListener('click', async () => {
      const r = await Utils.backgroundSave(() => Api.approvePreOrder({ id: b.dataset.poNo, op: 'unpaid' }), 'Ditandai belum bayar');
      if (r && r.ok) {
        if (r.wa_url) window.open(r.wa_url, '_blank');
        loadPreOrders();
      }
    }));
  }

  /* loadStoreForm replaced below */


  async function loadStoreForm() {
    const res = await Api.storeProfile();
    if (!res.ok) return;
    const p = (res.profiles || [])[0] || {};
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
  }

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

  (async () => {
    // Auth first → show shell immediately, then load data in background
    if (!(await ensureAuth())) return;
    const slot = Utils.qs('#autorefresh-slot');
    if (slot) AutoRefresh.mountSelect(slot);
    // progressive: stats + sale list without blocking UI
    loadStats().catch(() => {});
    loadAdminProducts().catch(() => {});
    loadProductsForSale().catch(() => {});
    AutoRefresh.start(() => {
      loadStats();
      loadProductsForSale();
      const active = Utils.qs('.tab.active')?.dataset.tab;
      if (active === 'approve') loadPending();
      if (active === 'products') loadAdminProducts();
      if (active === 'preorders') loadPreOrders();
      if (active === 'notif') loadNotif();
    });

  /* ========== MULTI KERANJANG ADMIN ========== */
  const carts = { 1: [], 2: [], 3: [] }; // {product, qty, pay}
  let currentJualProduct = null;
  let viewingCart = 1;

  function updateCartBadges() {
    for (let i = 1; i <= 3; i++) {
      const badge = Utils.qs(`.cart-count-badge[data-count="${i}"]`);
      if (badge) badge.textContent = carts[i].length;
    }
  }

  function openJual(id) {
    const p = adminProducts.find(x => x.id === id) || allProducts.find(x => x.id === id);
    if (!p) return;
    currentJualProduct = p;
    Utils.qs('#jual-img').src = p.photo_url || 'assets/placeholder.svg';
    Utils.qs('#jual-name').textContent = p.name || '';
    Utils.qs('#jual-price').textContent = Utils.formatRp(p.price || 10000);
    Utils.qs('#jual-desc').textContent = p.description || '(tidak ada deskripsi)';
    Utils.qs('#jual-sales').textContent = 'Diinput oleh: ' + (user?.name || user?.username || '-');
    Utils.qs('#jual-qty').value = 1;
    Utils.qs('#jual-cart').value = '1';
    Utils.qs('#jual-pay').value = 'Cash';
    Utils.qs('#modal-jual').classList.add('show');
  }
  window.closeJualModal = () => Utils.qs('#modal-jual').classList.remove('show');

  Utils.qs('#btn-add-to-cart')?.addEventListener('click', () => {
    if (!currentJualProduct) return;
    const qty = Math.max(1, Number(Utils.qs('#jual-qty').value) || 1);
    const cartNum = Number(Utils.qs('#jual-cart').value) || 1;
    const pay = Utils.qs('#jual-pay').value || 'Cash';
    const remain = currentJualProduct.remaining != null ? currentJualProduct.remaining : 999;
    const already = carts[cartNum].reduce((s, it) => s + (it.product.id === currentJualProduct.id ? it.qty : 0), 0);
    if (already + qty > remain) {
      Utils.toast('Stok tidak cukup. Sisa ' + remain, 'error');
      return;
    }
    carts[cartNum].push({ product: currentJualProduct, qty, pay });
    updateCartBadges();
    Utils.toast(currentJualProduct.name + ' masuk Keranjang ' + cartNum, 'success');
    closeJualModal();
  });

  function openCart(num) {
    viewingCart = num;
    Utils.qs('#cart-modal-title').textContent = 'Keranjang ' + num;
    renderCartItems();
    Utils.qs('#modal-cart').classList.add('show');
  }
  window.closeCartModal = () => Utils.qs('#modal-cart').classList.remove('show');

  function renderCartItems() {
    const items = carts[viewingCart];
    const box = Utils.qs('#cart-items');
    if (!items.length) {
      box.innerHTML = '<p class="hint" style="text-align:center;">Keranjang kosong</p>';
      return;
    }
    box.innerHTML = items.map((it, idx) => `
      <div class="cart-item-row" data-idx="${idx}" style="display:flex;gap:0.6rem;align-items:center;padding:0.5rem 0;border-bottom:1px solid #eee;">
        <img src="${it.product.photo_url || 'assets/placeholder.svg'}" style="width:48px;height:48px;object-fit:cover;border-radius:6px;" />
        <div style="flex:1;">
          <div style="font-weight:600;">${Utils.escapeHtml(it.product.name)}</div>
          <div class="hint">${Utils.formatRp(it.product.price || 10000)}</div>
          <div style="display:flex;gap:0.4rem;margin-top:0.3rem;align-items:center;flex-wrap:wrap;">
            <input type="number" min="1" value="${it.qty}" data-cqty="${idx}" class="form-control" style="width:4.2rem;padding:0.2rem 0.3rem;" />
            <select data-cpay="${idx}" class="form-control" style="width:auto;padding:0.2rem 0.3rem;">
              <option value="Cash" ${it.pay==='Cash'?'selected':''}>Cash</option>
              <option value="QRIS" ${it.pay==='QRIS'?'selected':''}>QRIS</option>
              <option value="Dana" ${it.pay==='Dana'?'selected':''}>Dana</option>
              <option value="Gopay" ${it.pay==='Gopay'?'selected':''}>Gopay</option>
            </select>
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-outline" data-cdel="${idx}" style="color:var(--danger);">Hapus</button>
      </div>
    `).join('');
    // bind qty/pay/delete
    Utils.qsa('[data-cqty]').forEach(inp => {
      inp.addEventListener('change', () => {
        const idx = Number(inp.dataset.cqty);
        carts[viewingCart][idx].qty = Math.max(1, Number(inp.value) || 1);
      });
    });
    Utils.qsa('[data-cpay]').forEach(sel => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.cpay);
        carts[viewingCart][idx].pay = sel.value;
      });
    });
    Utils.qsa('[data-cdel]').forEach(btn => {
      btn.addEventListener('click', () => {
        carts[viewingCart].splice(Number(btn.dataset.cdel), 1);
        updateCartBadges();
        renderCartItems();
      });
    });
  }

  Utils.qs('#btn-complete-sale')?.addEventListener('click', async () => {
    const items = carts[viewingCart];
    if (!items.length) return;
    if (!confirm('Selesaikan penjualan untuk Keranjang ' + viewingCart + '? Stok akan berkurang.')) return;
    let okCount = 0;
    for (const it of items) {
      const note = `pay:${it.pay}|cart:${viewingCart}`;
      const res = await Api.sale({ product_id: it.product.id, qty: it.qty, note });
      if (res && res.ok) okCount++;
      else Utils.toast(res?.error || 'Gagal catat ' + it.product.name, 'error');
    }
    if (okCount) {
      carts[viewingCart] = [];
      updateCartBadges();
      closeCartModal();
      Utils.toast(okCount + ' item terjual', 'success');
      loadAdminProducts();
      loadStats();
    }
  });

  // cart buttons in header
  Utils.qsa('.admin-cart-btn').forEach(btn => {
    btn.addEventListener('click', () => openCart(Number(btn.dataset.cart)));
  });

  /* ========== LAPORAN HARIAN ========== */
  async function showDailyReport() {
    const today = Utils.today();
    const res = await Api.call('mysales', { date: today });
    const box = Utils.qs('#report-content');
    if (!res.ok || !res.sales) {
      box.innerHTML = '<p>Gagal memuat laporan.</p>';
      Utils.qs('#modal-report').classList.add('show');
      return;
    }
    const sales = res.sales || [];
    let totalQty = 0, totalMoney = 0;
    const byPay = { Cash: 0, QRIS: 0, Dana: 0, Gopay: 0 };
    const bySalesCash = {};
    sales.forEach(s => {
      const qty = Number(s.qty) || 0;
      const price = Number(s.price) || 10000;
      const money = qty * price;
      totalQty += qty;
      totalMoney += money;
      let pay = 'Cash';
      const m = (s.note || '').match(/pay:([^|]+)/);
      if (m) pay = m[1];
      if (byPay[pay] == null) byPay[pay] = 0;
      byPay[pay] += money;
      if (pay === 'Cash') {
        const name = s.admin_name || 'Unknown';
        bySalesCash[name] = (bySalesCash[name] || 0) + money;
      }
    });
    let html = `<p><strong>Total produk terjual:</strong> ${totalQty}</p>
      <p><strong>Total uang masuk:</strong> ${Utils.formatRp(totalMoney)}</p>
      <hr style="margin:0.75rem 0;">
      <p><strong>Rincian pembayaran:</strong></p>
      <ul style="margin:0.25rem 0 0.75rem 1.2rem;">
        <li>Cash: ${Utils.formatRp(byPay.Cash || 0)}</li>
        <li>QRIS: ${Utils.formatRp(byPay.QRIS || 0)}</li>
        <li>Dana: ${Utils.formatRp(byPay.Dana || 0)}</li>
        <li>Gopay: ${Utils.formatRp(byPay.Gopay || 0)}</li>
      </ul>`;
    if (Object.keys(bySalesCash).length) {
      html += `<p><strong>Cash dipegang oleh:</strong></p><ul style="margin:0.25rem 0 0 1.2rem;">`;
      for (const [name, amt] of Object.entries(bySalesCash)) {
        html += `<li>${Utils.escapeHtml(name)}: ${Utils.formatRp(amt)}</li>`;
      }
      html += `</ul>`;
    }
    box.innerHTML = html || '<p>Belum ada penjualan hari ini.</p>';
    Utils.qs('#modal-report').classList.add('show');
  }
  window.closeReportModal = () => Utils.qs('#modal-report').classList.remove('show');
  Utils.qs('#btn-daily-report')?.addEventListener('click', showDailyReport);

  updateCartBadges();

  })();
})();
