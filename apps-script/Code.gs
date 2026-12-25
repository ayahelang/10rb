/**
 * Toko Merona 10rb - Google Apps Script Backend
 * Deploy as Web App: Execute as Me, Who has access: Anyone
 * After deploy, copy the Web App URL into js/config.js (API_URL)
 * Secrets only live in Script Properties (never in frontend or GitHub)
 */

const PROPS = PropertiesService.getScriptProperties();
const SS_KEY = 'SPREADSHEET_ID';
const SECRET_KEY = 'AUTH_SECRET'; // set manually in Script Properties
const DRIVE_FOLDER_KEY = 'DRIVE_FOLDER_ID';

// ============== INIT & SHEET SETUP ==============
function getSpreadsheet() {
  let id = PROPS.getProperty(SS_KEY);
  if (!id) {
    const ss = SpreadsheetApp.create('TokoMerona_10rb_DB_' + new Date().toISOString().slice(0,10));
    id = ss.getId();
    PROPS.setProperty(SS_KEY, id);
    setupSheets(ss);
    // create Drive folder for photos
    const folder = DriveApp.createFolder('TokoMerona_10rb_Photos');
    PROPS.setProperty(DRIVE_FOLDER_KEY, folder.getId());
    // seed default admin (password must be changed via Properties or first login)
    seedDefaultAdmin(ss);
  }
  return SpreadsheetApp.openById(id);
}

function setupSheets(ss) {
  const sheets = {
    Users: [
      'id', 'username', 'name', 'phone', 'password_hash', 'role', 'active', 'created_at', 'updated_at'
    ],
    Products: [
      'id', 'supplier_id', 'name', 'description', 'qty_planned', 'qty_approved', 'qty_sold',
      'price', 'original_price', 'photo_url', 'sale_date', 'status', 'barcode',
      'created_at', 'updated_at'
    ],
    Sales: [
      'id', 'product_id', 'qty', 'sold_at', 'admin_id', 'note', 'created_at'
    ],
    PreOrders: [
      'id', 'product_id', 'buyer_name', 'buyer_phone', 'qty', 'payment_method',
      'payment_status', 'status', 'created_at', 'updated_at'
    ],
    Notifications: [
      'id', 'type', 'target_role', 'message', 'product_id', 'supplier_id', 'read', 'created_at'
    ],
    Config: ['key', 'value']
  };

  // remove default Sheet1 if empty
  const defaultSheet = ss.getSheets()[0];
  if (defaultSheet.getName() === 'Sheet1' && defaultSheet.getLastRow() <= 1) {
    // keep for now, rename later
  }

  Object.keys(sheets).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.appendRow(sheets[name]);
      sh.getRange(1, 1, 1, sheets[name].length).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });

  // set config defaults
  const conf = ss.getSheetByName('Config');
  if (conf.getLastRow() < 2) {
    conf.appendRow(['default_price', '10000']);
    conf.appendRow(['supplier_share', '9000']);
    conf.appendRow(['toko_share', '1000']);
    conf.appendRow(['app_name', 'Toko Merona 10rb']);
  }
}

function seedDefaultAdmin(ss) {
  const sh = ss.getSheetByName('Users');
  if (sh.getLastRow() > 1) return;
  const id = Utilities.getUuid();
  // default password: admin123  (hash with simple SHA-256)
  const hash = hashPassword('admin123');
  sh.appendRow([
    id, 'admin', 'Admin Toko', '', hash, 'admin', 'true',
    new Date().toISOString(), new Date().toISOString()
  ]);
}

function hashPassword(pw) {
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, pw + (PROPS.getProperty(SECRET_KEY) || 'merona10rb'));
  return raw.map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2)).join('');
}

// ============== AUTH ==============
function createToken(user) {
  const secret = PROPS.getProperty(SECRET_KEY) || 'merona10rb-default-change-me';
  const payload = {
    id: user.id,
    username: user.username,
    role: user.role,
    exp: Date.now() + 24 * 60 * 60 * 1000 // 24h
  };
  const data = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  const sig = Utilities.computeHmacSha256Signature(data, secret);
  const sigB64 = Utilities.base64EncodeWebSafe(sig);
  return data + '.' + sigB64;
}

function verifyToken(token) {
  if (!token) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const secret = PROPS.getProperty(SECRET_KEY) || 'merona10rb-default-change-me';
    const expected = Utilities.computeHmacSha256Signature(parts[0], secret);
    const expectedB64 = Utilities.base64EncodeWebSafe(expected);
    if (expectedB64 !== parts[1]) return null;
    const payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

// ============== HELPERS ==============
function sheetToObjects(sheet) {
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  const headers = data[0];
  return data.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => obj[h] = row[i]);
    return obj;
  });
}

function findRow(sheet, idCol, idVal) {
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][idCol]) === String(idVal)) return i + 1;
  }
  return -1;
}

function jsonResponse(obj, code) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function cors() {
  // Apps Script web apps handle CORS via doOptions if needed
}

// ============== MAIN ENTRY ==============
function doGet(e) {
  return handleRequest(e, 'GET');
}

function doPost(e) {
  return handleRequest(e, 'POST');
}

function doOptions(e) {
  return ContentService.createTextOutput('')
    .setMimeType(ContentService.MimeType.TEXT);
}

function handleRequest(e, method) {
  try {
    getSpreadsheet(); // ensure DB exists
    const action = (e.parameter && e.parameter.action) || (e.postData && JSON.parse(e.postData.contents || '{}').action) || '';
    let body = {};
    if (e.postData && e.postData.contents) {
      try { body = JSON.parse(e.postData.contents); } catch (_) {}
    }
    // merge parameter
    Object.keys(e.parameter || {}).forEach(k => body[k] = e.parameter[k]);

    const token = body.token || (e.parameter && e.parameter.token) || '';
    const user = verifyToken(token);

    switch (action) {
      case 'ping':
        return jsonResponse({ ok: true, time: new Date().toISOString() });
      case 'login':
        return handleLogin(body);
      case 'register':
        return handleRegister(body);
      case 'me':
        return handleMe(user);
      case 'products':
        return handleProducts(body, user);
      case 'myproducts':
        return handleMyProducts(user);
      case 'submitproduct':
        return handleSubmitProduct(body, user);
      case 'approveproduct':
        return handleApproveProduct(body, user);
      case 'sale':
        return handleSale(body, user);
      case 'pricedrop':
        return handlePriceDrop(body, user);
      case 'preorder':
        return handlePreOrder(body, user);
      case 'users':
        return handleUsers(body, user);
      case 'cruduser':
        return handleCrudUser(body, user);
      case 'stats':
        return handleStats(body, user);
      case 'upload':
        return handleUpload(body, user);
      case 'notifications':
        return handleNotifications(user);
      case 'init':
        return jsonResponse({ ok: true, message: 'DB ready', spreadsheetId: PROPS.getProperty(SS_KEY) });
      default:
        return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
    }
  } catch (err) {
    return jsonResponse({ ok: false, error: err.message || String(err) });
  }
}

// ============== HANDLERS ==============
function handleLogin(body) {
  const ss = getSpreadsheet();
  const users = sheetToObjects(ss.getSheetByName('Users'));
  const u = users.find(x => x.username === body.username && x.active !== 'false' && x.active !== false);
  if (!u) return jsonResponse({ ok: false, error: 'Username atau password salah' });
  const hash = hashPassword(body.password || '');
  if (hash !== u.password_hash) return jsonResponse({ ok: false, error: 'Username atau password salah' });
  const token = createToken(u);
  return jsonResponse({
    ok: true,
    token,
    user: { id: u.id, username: u.username, name: u.name, role: u.role, phone: u.phone }
  });
}

function handleRegister(body) {
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Users');
  const users = sheetToObjects(sh);
  if (users.find(x => x.username === body.username)) {
    return jsonResponse({ ok: false, error: 'Username sudah dipakai' });
  }
  if (!body.username || !body.password || !body.name) {
    return jsonResponse({ ok: false, error: 'Lengkapi data' });
  }
  const id = Utilities.getUuid();
  const hash = hashPassword(body.password);
  sh.appendRow([
    id, body.username, body.name, body.phone || '', hash, 'supplier', 'true',
    new Date().toISOString(), new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, message: 'Registrasi berhasil. Silakan login.' });
}

function handleMe(user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const users = sheetToObjects(ss.getSheetByName('Users'));
  const u = users.find(x => x.id === user.id);
  if (!u) return jsonResponse({ ok: false, error: 'User not found' });
  return jsonResponse({
    ok: true,
    user: { id: u.id, username: u.username, name: u.name, role: u.role, phone: u.phone }
  });
}

function handleProducts(body, user) {
  const ss = getSpreadsheet();
  let products = sheetToObjects(ss.getSheetByName('Products'));
  const isAdmin = user && user.role === 'admin';
  const wantAll = body.all === 'true' || body.all === true;

  products = products.filter(p => {
    if (body.supplier_id && p.supplier_id !== body.supplier_id) return false;
    if (body.date && p.sale_date !== body.date) return false;

    // Admin requesting all: include pending etc.
    if (isAdmin && wantAll) return true;

    // Public / catalog: only approved or partial
    if (p.status !== 'approved' && p.status !== 'partial') return false;
    const remaining = (Number(p.qty_approved) || 0) - (Number(p.qty_sold) || 0);
    return remaining > 0 || wantAll;
  });

  // attach supplier name
  const users = sheetToObjects(ss.getSheetByName('Users'));
  products = products.map(p => {
    const sup = users.find(u => u.id === p.supplier_id);
    return Object.assign({}, p, {
      supplier_name: sup ? sup.name : '',
      remaining: (Number(p.qty_approved) || 0) - (Number(p.qty_sold) || 0)
    });
  });
  return jsonResponse({ ok: true, products });
}

function handleMyProducts(user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  let products = sheetToObjects(ss.getSheetByName('Products'));
  products = products.filter(p => p.supplier_id === user.id);
  products = products.map(p => Object.assign({}, p, {
    remaining: (Number(p.qty_approved) || 0) - (Number(p.qty_sold) || 0),
    profit: ((Number(p.qty_sold) || 0) * (Number(p.price) - 1000)) // rough, supplier gets price-1000
  }));
  return jsonResponse({ ok: true, products });
}

function handleSubmitProduct(body, user) {
  if (!user || user.role !== 'supplier') return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Products');
  const id = Utilities.getUuid();
  const barcode = 'TM' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
  const price = Number(body.price) || 10000;
  sh.appendRow([
    id, user.id, body.name || '', body.description || '',
    Number(body.qty_planned) || 0, 0, 0,
    price, price, body.photo_url || '',
    body.sale_date || new Date().toISOString().slice(0, 10),
    'pending', barcode,
    new Date().toISOString(), new Date().toISOString()
  ]);
  // notify admin
  const nsh = ss.getSheetByName('Notifications');
  nsh.appendRow([
    Utilities.getUuid(), 'new_product', 'admin',
    'Produk baru dari ' + (user.name || user.username) + ': ' + body.name,
    id, user.id, 'false', new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, id, barcode, message: 'Produk diajukan, menunggu approval admin.' });
}

function handleApproveProduct(body, user) {
  if (!user || user.role !== 'admin') return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Products');
  const row = findRow(sh, 0, body.id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Produk tidak ditemukan' });
  const qty = Number(body.qty_approved);
  sh.getRange(row, 6).setValue(qty); // qty_approved
  sh.getRange(row, 12).setValue(body.status || 'approved'); // status
  sh.getRange(row, 15).setValue(new Date().toISOString());
  // notify supplier
  const data = sh.getRange(row, 1, 1, 15).getValues()[0];
  const nsh = ss.getSheetByName('Notifications');
  nsh.appendRow([
    Utilities.getUuid(), 'approved', 'supplier',
    'Produk ' + data[2] + ' telah di-approve sebanyak ' + qty,
    body.id, data[1], 'false', new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, message: 'Disetujui' });
}

function handleSale(body, user) {
  if (!user || user.role !== 'admin') return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const psh = ss.getSheetByName('Products');
  const row = findRow(psh, 0, body.product_id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Produk tidak ditemukan' });
  const data = psh.getRange(row, 1, 1, 15).getValues()[0];
  const approved = Number(data[5]) || 0;
  const sold = Number(data[6]) || 0;
  const qty = Number(body.qty) || 1;
  if (sold + qty > approved) return jsonResponse({ ok: false, error: 'Stok tidak cukup. Sisa: ' + (approved - sold) });
  psh.getRange(row, 7).setValue(sold + qty);
  psh.getRange(row, 15).setValue(new Date().toISOString());
  // log sale
  const ssh = ss.getSheetByName('Sales');
  ssh.appendRow([
    Utilities.getUuid(), body.product_id, qty, new Date().toISOString(),
    user.id, body.note || '', new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, remaining: approved - sold - qty, message: 'Penjualan tercatat' });
}

function handlePriceDrop(body, user) {
  if (!user || user.role !== 'supplier') return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Products');
  const row = findRow(sh, 0, body.id);
  if (row < 0) return jsonResponse({ ok: false, error: 'Produk tidak ditemukan' });
  const data = sh.getRange(row, 1, 1, 15).getValues()[0];
  if (data[1] !== user.id) return jsonResponse({ ok: false, error: 'Bukan produk Anda' });
  const newPrice = Number(body.price);
  if (newPrice < 1000) return jsonResponse({ ok: false, error: 'Harga minimal agar toko tetap dapat 1000' });
  sh.getRange(row, 8).setValue(newPrice); // price
  sh.getRange(row, 15).setValue(new Date().toISOString());
  // notify
  const nsh = ss.getSheetByName('Notifications');
  nsh.appendRow([
    Utilities.getUuid(), 'price_drop', 'admin',
    'Turun harga: ' + data[2] + ' → Rp' + newPrice,
    body.id, user.id, 'false', new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, message: 'Harga diturunkan. Admin akan memberi label di toko.' });
}

function handlePreOrder(body, user) {
  // public can preorder
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('PreOrders');
  const id = Utilities.getUuid();
  sh.appendRow([
    id, body.product_id, body.buyer_name || '', body.buyer_phone || '',
    Number(body.qty) || 1, body.payment_method || 'QRIS',
    'pending', 'pending', new Date().toISOString(), new Date().toISOString()
  ]);
  // notify admin
  const nsh = ss.getSheetByName('Notifications');
  nsh.appendRow([
    Utilities.getUuid(), 'preorder', 'admin',
    'Pre-order baru: ' + (body.buyer_name || '') + ' qty ' + body.qty,
    body.product_id, '', 'false', new Date().toISOString()
  ]);
  return jsonResponse({ ok: true, id, message: 'Pre-order tercatat. Lakukan pembayaran sesuai instruksi.' });
}

function handleUsers(body, user) {
  if (!user || user.role !== 'admin') return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const users = sheetToObjects(ss.getSheetByName('Users')).map(u => ({
    id: u.id, username: u.username, name: u.name, phone: u.phone, role: u.role, active: u.active, created_at: u.created_at
  }));
  return jsonResponse({ ok: true, users });
}

function handleCrudUser(body, user) {
  if (!user || user.role !== 'admin') return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const sh = ss.getSheetByName('Users');
  if (body.op === 'delete' || body.op === 'deactivate') {
    const row = findRow(sh, 0, body.id);
    if (row < 0) return jsonResponse({ ok: false, error: 'Not found' });
    sh.getRange(row, 7).setValue('false');
    return jsonResponse({ ok: true });
  }
  if (body.op === 'update') {
    const row = findRow(sh, 0, body.id);
    if (row < 0) return jsonResponse({ ok: false, error: 'Not found' });
    if (body.name) sh.getRange(row, 3).setValue(body.name);
    if (body.phone) sh.getRange(row, 4).setValue(body.phone);
    if (body.role) sh.getRange(row, 6).setValue(body.role);
    if (body.active !== undefined) sh.getRange(row, 7).setValue(String(body.active));
    if (body.password) sh.getRange(row, 5).setValue(hashPassword(body.password));
    sh.getRange(row, 9).setValue(new Date().toISOString());
    return jsonResponse({ ok: true });
  }
  return jsonResponse({ ok: false, error: 'Unknown op' });
}

function handleStats(body, user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  const products = sheetToObjects(ss.getSheetByName('Products'));
  const sales = sheetToObjects(ss.getSheetByName('Sales'));
  if (user.role === 'supplier') {
    const mine = products.filter(p => p.supplier_id === user.id);
    let totalSold = 0, totalProfit = 0, totalApproved = 0;
    mine.forEach(p => {
      const sold = Number(p.qty_sold) || 0;
      const price = Number(p.price) || 10000;
      totalSold += sold;
      totalProfit += sold * (price - 1000); // toko ambil 1000
      totalApproved += Number(p.qty_approved) || 0;
    });
    return jsonResponse({
      ok: true,
      stats: { totalSold, totalProfit, totalApproved, remaining: totalApproved - totalSold, products: mine.length }
    });
  }
  // admin
  let tokoProfit = 0, totalSold = 0;
  products.forEach(p => {
    const sold = Number(p.qty_sold) || 0;
    tokoProfit += sold * 1000;
    totalSold += sold;
  });
  return jsonResponse({ ok: true, stats: { tokoProfit, totalSold, products: products.length } });
}

function handleUpload(body, user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  // body.image is base64 dataURL
  if (!body.image) return jsonResponse({ ok: false, error: 'No image' });
  const folderId = PROPS.getProperty(DRIVE_FOLDER_KEY);
  if (!folderId) return jsonResponse({ ok: false, error: 'Folder not ready' });
  const folder = DriveApp.getFolderById(folderId);
  const matches = body.image.match(/^data:image\/(\w+);base64,(.+)$/);
  if (!matches) return jsonResponse({ ok: false, error: 'Invalid image' });
  const contentType = 'image/' + matches[1];
  const blob = Utilities.newBlob(Utilities.base64Decode(matches[2]), contentType, 'photo_' + Date.now() + '.' + matches[1]);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const url = 'https://drive.google.com/uc?export=view&id=' + file.getId();
  return jsonResponse({ ok: true, url, fileId: file.getId() });
}

function handleNotifications(user) {
  if (!user) return jsonResponse({ ok: false, error: 'Unauthorized' });
  const ss = getSpreadsheet();
  let notes = sheetToObjects(ss.getSheetByName('Notifications'));
  notes = notes.filter(n => n.target_role === user.role || n.target_role === 'all');
  notes.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  return jsonResponse({ ok: true, notifications: notes.slice(0, 50) });
}
