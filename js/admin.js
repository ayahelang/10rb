/**
 * Admin panel
 */
(function () {
  let user = null;
  let allProducts = [];
  let suppliers = [];
  let approveTarget = null;

  async function ensureAuth() {
    if (!Api.token) {
      location.href = 'login.html';
      return false;
    }
    const res = await Api.me();
    if (!res.ok || !res.user || res.user.role !== 'admin') {
      Api.setToken(null);
      location.href = 'login.html';
      return false;
    }
    user = res.user;
    Utils.qs('#user-name').textContent = user.name || user.username;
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
    // get all approved of today-ish
    const res = await Api.products({ all: 'true' });
    if (!res.ok) return;
    allProducts = (res.products || []).filter(p =>
      p.status === 'approved' || p.status === 'partial'
    );
    // build supplier list
    const map = {};
    allProducts.forEach(p => {
      if (p.supplier_id && p.supplier_name) map[p.supplier_id] = p.supplier_name;
    });
    suppliers = Object.entries(map).map(([id, name]) => ({ id, name }));
    const selSup = Utils.qs('#sale-supplier');
    selSup.innerHTML = '<option value="">Semua penitip</option>' +
      suppliers.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    renderSaleProducts();
  }

  function renderSaleProducts() {
    const q = (Utils.qs('#sale-search').value || '').toLowerCase().trim();
    const sid = Utils.qs('#sale-supplier').value;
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
    sel.innerHTML = '<option value="">— pilih —</option>' +
      list.map(p => {
        const remain = p.remaining != null ? p.remaining : ((Number(p.qty_approved)||0)-(Number(p.qty_sold)||0));
        return `<option value="${p.id}">${esc(p.name)} · ${esc(p.supplier_name)} · sisa ${remain} · ${p.barcode || ''}</option>`;
      }).join('');
  }

  Utils.qs('#sale-search')?.addEventListener('input', Utils.debounce(renderSaleProducts, 200));
  Utils.qs('#sale-supplier')?.addEventListener('change', renderSaleProducts);

  // focus search for barcode scanner (most scanners type + enter)
  Utils.qs('#sale-search')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      renderSaleProducts();
      const sel = Utils.qs('#sale-product');
      if (sel.options.length === 2) { // only one product match
        sel.selectedIndex = 1;
        Utils.qs('#sale-qty').focus();
      }
    }
  });

  Utils.qs('#btn-sale')?.addEventListener('click', async () => {
    const pid = Utils.qs('#sale-product').value;
    const qty = Number(Utils.qs('#sale-qty').value) || 1;
    const note = Utils.qs('#sale-note').value.trim();
    if (!pid) {
      Utils.toast('Pilih produk dulu', 'error');
      return;
    }
    const res = await Utils.backgroundSave(
      () => Api.sale({ product_id: pid, qty, note }),
      'Penjualan tercatat!'
    );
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
    const res = await Api.products({ all: 'true' });
    const tbody = Utils.qs('#approve-tbody');
    if (!res.ok) {
      tbody.innerHTML = '<tr><td colspan="6">Gagal</td></tr>';
      return;
    }
    // show pending + recent approved for reference
    const list = (res.products || []).filter(p => p.status === 'pending' || p.status === 'approved' || p.status === 'partial')
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty">Tidak ada data</td></tr>';
      return;
    }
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
    if (res && res.ok) {
      closeApproveModal();
      loadPending();
      loadProductsForSale();
    }
  });

  // Users
  async function loadUsers() {
    const res = await Api.users();
    const tbody = Utils.qs('#users-tbody');
    if (!res.ok) {
      tbody.innerHTML = '<tr><td colspan="6">Gagal</td></tr>';
      return;
    }
    const list = res.users || [];
    tbody.innerHTML = list.map(u => `<tr>
      <td>${esc(u.username)}</td>
      <td>${esc(u.name)}</td>
      <td>${esc(u.phone)}</td>
      <td>${u.role}</td>
      <td>${u.active === 'false' || u.active === false ? '<span class="badge badge-danger">Nonaktif</span>' : '<span class="badge badge-success">Aktif</span>'}</td>
      <td>
        ${u.role !== 'admin' ? `<button type="button" class="btn btn-sm btn-outline" data-deact="${u.id}">Nonaktifkan</button>` : ''}
      </td>
    </tr>`).join('');
    Utils.qsa('[data-deact]').forEach(btn => {
      btn.addEventListener('click', async () => {
        if (!confirm('Nonaktifkan akun ini?')) return;
        const r = await Utils.backgroundSave(
          () => Api.crudUser({ op: 'deactivate', id: btn.dataset.deact }),
          'Akun dinonaktifkan'
        );
        if (r && r.ok) loadUsers();
      });
    });
  }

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

  // Tabs
  Utils.qsa('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      Utils.qsa('.tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const name = tab.dataset.tab;
      ['sales', 'approve', 'users', 'notif'].forEach(t => {
        const el = Utils.qs('#tab-' + t);
        if (el) el.style.display = t === name ? 'block' : 'none';
      });
      if (name === 'approve') loadPending();
      if (name === 'users') loadUsers();
      if (name === 'notif') loadNotif();
    });
  });

  Utils.qs('#btn-refresh')?.addEventListener('click', () => {
    Utils.toast('Memuat ulang...', 'info', 1200);
    loadStats();
    loadProductsForSale();
    const active = Utils.qs('.tab.active')?.dataset.tab;
    if (active === 'approve') loadPending();
    if (active === 'users') loadUsers();
    if (active === 'notif') loadNotif();
  });

  Utils.qs('#btn-logout')?.addEventListener('click', () => {
    Api.setToken(null);
    location.href = 'login.html';
  });

  (async () => {
    if (await ensureAuth()) {
      loadStats();
      loadProductsForSale();
    }
  })();
})();
